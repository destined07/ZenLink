from __future__ import annotations

import asyncio
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from .config import BUILD_DIR, RUNTIME_DIR, TRACE_DIR
from .models import ReceiverOptions, ReceiverSummary
from .process_manager import ProcessManager, utcnow
from .security import safe_child_path


@dataclass
class ReceiverJob:
    id: str
    options: ReceiverOptions
    output_dir: Path
    status: str = "starting"
    created_at: datetime = field(default_factory=utcnow)
    started_at: datetime | None = None
    ended_at: datetime | None = None
    bound_port: int | None = None
    filename: str | None = None
    error: str = ""
    result: dict[str, Any] | None = None
    stop_requested: bool = False
    events: deque[dict[str, Any]] = field(default_factory=lambda: deque(maxlen=2000))
    subscribers: list[asyncio.Queue[dict[str, Any]]] = field(default_factory=list)
    process_id: str = ""

    def publish(self, event: dict[str, Any]) -> None:
        event = dict(event)
        event.setdefault("ts", utcnow().isoformat())
        event.setdefault("receiver_id", self.id)
        self.events.append(event)
        for queue in list(self.subscribers):
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                pass

    def subscribe(self) -> tuple[list[dict[str, Any]], asyncio.Queue[dict[str, Any]]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=500)
        self.subscribers.append(queue)
        return list(self.events), queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        if queue in self.subscribers:
            self.subscribers.remove(queue)

    def latest_progress(self) -> dict[str, Any]:
        for event in reversed(self.events):
            if event.get("event") == "progress":
                return event
        return {}

    def received_files(self) -> list[Path]:
        if not self.output_dir.is_dir():
            return []
        completed = []
        for path in self.output_dir.iterdir():
            if not path.is_file() or path.is_symlink():
                continue
            if path.name.endswith(".part") or ".part.meta" in path.name:
                continue
            completed.append(path)
        return sorted(completed, key=lambda path: path.stat().st_mtime, reverse=True)

    def engine_verified(self) -> bool | None:
        if isinstance(self.result, dict):
            if self.result.get("status") == "ok":
                return True
            if self.result.get("status") == "error":
                return False
        return None

    def summary(self) -> ReceiverSummary:
        progress = self.latest_progress()
        files = self.received_files()
        if self.filename is None and files:
            self.filename = files[0].name
        return ReceiverSummary(
            id=self.id,
            status=self.status,
            protocol=self.options.protocol,
            requested_port=self.options.port,
            bound_port=self.bound_port,
            output_dir=str(self.output_dir.relative_to(RUNTIME_DIR)),
            filename=self.filename,
            file_size=int(progress.get("file_size", 0) or 0),
            progress_percent=float(progress.get("progress_percent", 0) or 0),
            bytes_transferred=int(progress.get("bytes", 0) or 0)
            + int(progress.get("bytes_resumed", 0) or 0),
            engine_verified=self.engine_verified(),
            created_at=self.created_at,
            started_at=self.started_at,
            ended_at=self.ended_at,
            error=self.error,
            event_count=len(self.events),
            result=self.result,
        )


class ReceiverManager:
    def __init__(self, process_manager: ProcessManager) -> None:
        self.process_manager = process_manager
        self.jobs: dict[str, ReceiverJob] = {}

    async def create(self, options: ReceiverOptions) -> ReceiverJob:
        receiver_id = uuid.uuid4().hex[:12]
        output_dir = RUNTIME_DIR / "receivers" / receiver_id
        output_dir.mkdir(parents=True, exist_ok=False)
        job = ReceiverJob(
            id=receiver_id,
            options=options,
            output_dir=output_dir,
            process_id=f"{receiver_id}-receiver",
        )
        self.jobs[receiver_id] = job
        asyncio.create_task(self._run(job))
        return job

    def get(self, job_id: str) -> ReceiverJob | None:
        return self.jobs.get(job_id)

    async def cancel(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if job is None or job.status in {"stopped", "failed", "completed"}:
            return False
        job.stop_requested = True
        job.status = "stopped"
        job.ended_at = utcnow()
        job.publish({"event": "cancelled", "message": "receiver stopped by request"})
        await self.process_manager.terminate(job.process_id)
        return True

    async def cancel_all(self) -> None:
        for job_id in list(self.jobs):
            if self.jobs[job_id].status not in {"stopped", "failed", "completed"}:
                await self.cancel(job_id)

    async def _run(self, job: ReceiverJob) -> None:
        if job.stop_requested:
            job.status = "stopped"
            job.ended_at = utcnow()
            return
        job.started_at = utcnow()
        job.status = "starting"
        job.publish(
            {
                "event": "receiver_started",
                "requested_port": job.options.port,
                "options": job.options.model_dump(),
            }
        )

        async def callback(event: dict[str, Any]) -> None:
            job.publish(event)
            if job.stop_requested:
                return
            if event.get("event") == "listening" and event.get("bound_port"):
                job.bound_port = int(event["bound_port"])
                job.status = "listening"
            if event.get("event") == "progress" and event.get("phase") == "transfer":
                job.status = "receiving"
            if event.get("event") == "result":
                job.result = event
                if event.get("status") == "ok":
                    job.status = "completed"
                    if not job.stop_requested:
                        job.publish(
                            {
                                "event": "receiver_complete",
                                "message": "receiver reported a verified file",
                            }
                        )
                else:
                    job.status = "failed"
                    job.error = str(event.get("error", "receiver failed"))

        command = [
            str(BUILD_DIR / "zenlink-recv"),
            "--port", str(job.options.port),
            "--bind", "127.0.0.1",
            "--output", str(job.output_dir),
            "--mtu", "1200",
            "--flow-window", str(job.options.flow_window),
            "--idle-timeout-ms", str(job.options.idle_timeout_ms),
            "--progress-ndjson",
            "--stats-interval-ms", str(job.options.stats_interval_ms),
        ]
        if job.options.overwrite:
            command.append("--overwrite")
        if job.options.trace:
            command += ["--trace", str(TRACE_DIR / f"{job.id}-receiver.jsonl")]
        try:
            await self.process_manager.start(
                job.process_id, "receiver", "zenlink", command, callback=callback
            )
            while True:
                await asyncio.sleep(0.25)
                process = self.process_manager.processes.get(job.process_id)
                if process is None or process.returncode is not None:
                    break
                if job.stop_requested:
                    break
        except Exception as exc:
            job.status = "failed"
            job.error = str(exc)
            job.publish({"event": "error", "message": job.error})
        finally:
            process = self.process_manager.processes.get(job.process_id)
            if process is not None:
                if job.stop_requested and process.returncode is None:
                    await self.process_manager.terminate(job.process_id)
                await asyncio.gather(*process.tasks, return_exceptions=True)
                if job.result is None and process.result is not None:
                    job.result = process.result
            returncode = process.returncode if process is not None else None
            if job.stop_requested:
                job.status = "stopped"
            elif job.status not in {"completed", "failed"}:
                if returncode is not None and returncode != 0:
                    job.status = "failed"
                    job.error = job.error or "receiver exited unexpectedly"
                elif returncode == 0 and job.result is None:
                    job.status = "failed"
                    job.error = job.error or "receiver exited without a result"
                elif returncode == 0:
                    job.status = "completed"
                else:
                    job.status = "stopped"
            job.ended_at = utcnow()

    def artifact_path(self, job_id: str, name: str | None = None) -> Path:
        job = self.jobs.get(job_id)
        if job is None:
            raise LookupError("receiver not found")
        files = job.received_files()
        if name is not None:
            path = safe_child_path(job.output_dir, name)
            if not path.is_file():
                raise LookupError("received file not found")
            return path
        if not files:
            raise LookupError("received file not available")
        return safe_child_path(job.output_dir, files[0].name)

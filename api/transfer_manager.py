from __future__ import annotations

import asyncio
import hashlib
import shutil
import socket
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from .config import (
    BUILD_DIR,
    MAX_CONCURRENT_TRANSFERS,
    OUTPUT_DIR,
    RUNTIME_DIR,
    STATS_INTERVAL_MS,
    TRACE_DIR,
    UPLOAD_DIR,
)
from .models import TransferOptions, TransferSummary
from .process_manager import ProcessManager, utcnow
from .security import safe_child_path, safe_filename


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def unused_port(kind: str) -> int:
    sock = socket.socket(
        socket.AF_INET, socket.SOCK_DGRAM if kind == "udp" else socket.SOCK_STREAM
    )
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return int(port)


def latest_progress(events: deque[dict[str, Any]], stage: str | None = None) -> dict[str, Any]:
    for event in reversed(events):
        if event.get("event") == "progress" and (stage is None or event.get("stage") == stage):
            return event
    return {}


@dataclass
class TransferJob:
    id: str
    protocol: str
    filename: str
    file_size: int
    input_path: Path
    sender_path: Path
    output_dir: Path
    options: TransferOptions
    status: str = "queued"
    created_at: datetime = field(default_factory=utcnow)
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str = ""
    result: dict[str, Any] | None = None
    cancel_requested: bool = False
    events: deque[dict[str, Any]] = field(
        default_factory=lambda: deque(maxlen=2000)
    )
    subscribers: list[asyncio.Queue[dict[str, Any]]] = field(default_factory=list)
    process_ids: list[str] = field(default_factory=list)
    receive_port: int | None = None

    def publish(self, event: dict[str, Any]) -> None:
        event = dict(event)
        event.setdefault("ts", utcnow().isoformat())
        event.setdefault("job_id", self.id)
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

    def verification(self) -> str:
        if not self.options.managed_receiver:
            return "unavailable"
        if self.status == "cancelled":
            return "unavailable"
        if isinstance(self.result, dict):
            value = self.result.get("verified")
            if value is True:
                return "verified"
            if value is False:
                return "failed"
        if self.status == "failed":
            return "failed"
        return "pending"

    def summary(self) -> TransferSummary:
        progress = latest_progress(self.events, "sender")
        return TransferSummary(
            id=self.id,
            status=self.status,
            protocol=self.protocol,
            filename=self.filename,
            file_size=self.file_size,
            created_at=self.created_at,
            started_at=self.started_at,
            ended_at=self.ended_at,
            error=self.error,
            event_count=len(self.events),
            direction="send",
            destination_host=self.options.destination_host,
            destination_port=self.receive_port or self.options.destination_port,
            managed_receiver=self.options.managed_receiver,
            progress_percent=float(progress.get("progress_percent", 0) or 0),
            bytes_transferred=int(progress.get("bytes", 0) or 0)
            + int(progress.get("bytes_resumed", 0) or 0),
            throughput_mbps=float(progress.get("throughput_mbps", 0) or 0),
            verification=self.verification(),
            result=self.result,
        )


class TransferManager:
    def __init__(self, process_manager: ProcessManager) -> None:
        self.process_manager = process_manager
        self.jobs: dict[str, TransferJob] = {}
        self.semaphore = asyncio.Semaphore(MAX_CONCURRENT_TRANSFERS)

    async def create(
        self, input_path: Path, filename: str, file_size: int,
        options: TransferOptions,
    ) -> TransferJob:
        safe_name = safe_filename(filename)
        job_id = uuid.uuid4().hex[:12]
        output_dir = OUTPUT_DIR / job_id
        output_dir.mkdir(parents=True, exist_ok=False)
        staging_dir = RUNTIME_DIR / "staging" / job_id
        staging_dir.mkdir(parents=True, exist_ok=False)
        sender_path = staging_dir / safe_name
        sender_path.symlink_to(input_path.resolve())
        job = TransferJob(
            id=job_id,
            protocol=options.protocol,
            filename=safe_name,
            file_size=file_size,
            input_path=input_path,
            sender_path=sender_path,
            output_dir=output_dir,
            options=options,
        )
        self.jobs[job_id] = job
        await self.semaphore.acquire()
        asyncio.create_task(self._run_with_release(job))
        return job

    def get(self, job_id: str) -> TransferJob | None:
        return self.jobs.get(job_id)

    async def cancel(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if job is None or job.status in {"succeeded", "failed", "cancelled"}:
            return False
        job.cancel_requested = True
        job.status = "cancelled"
        if job.ended_at is None:
            job.ended_at = utcnow()
        job.publish({"event": "cancelled", "message": "cancellation requested"})
        for process_id in job.process_ids:
            await self.process_manager.terminate(process_id)
        return True

    async def cancel_all(self) -> None:
        for job_id in list(self.jobs):
            if self.jobs[job_id].status not in {"succeeded", "failed", "cancelled"}:
                await self.cancel(job_id)

    async def _run_with_release(self, job: TransferJob) -> None:
        try:
            await self._run(job)
        except Exception as exc:  # surfaced through the job, never unhandled
            if job.cancel_requested:
                job.status = "cancelled"
                job.error = job.error or "cancelled by request"
            else:
                job.status = "failed"
                job.error = str(exc)
                job.publish({"event": "error", "message": job.error})
        finally:
            if job.ended_at is None:
                job.ended_at = utcnow()
            shutil.rmtree(RUNTIME_DIR / "staging" / job.id, ignore_errors=True)
            self.semaphore.release()

    async def _run(self, job: TransferJob) -> None:
        if job.cancel_requested:
            job.status = "cancelled"
            job.error = job.error or "cancelled by request"
            return
        job.started_at = utcnow()
        job.status = "running"
        job.publish(
            {
                "event": "job_started",
                "protocol": job.protocol,
                "file_size": job.file_size,
                "options": job.options.model_dump(),
            }
        )

        if job.protocol == "zenlink":
            await self._run_zenlink(job)
        else:
            await self._run_tcp(job)

        if job.cancel_requested:
            job.status = "cancelled"
            job.error = job.error or "cancelled by request"
            return

        if not job.options.managed_receiver:
            processes = job.result if isinstance(job.result, dict) else {}
            sender = processes.get("sender") or {}
            ok = sender.get("status") == "ok" and job.error == ""
            source_hash = sha256_file(job.input_path)
            job.result = {
                "protocol": job.protocol,
                "processes": {"sender": sender, "receiver": processes.get("receiver")},
                "source_sha256": source_hash,
                "received_sha256": None,
                "verified": None,
                "verification": "unavailable",
                "destination": f"{job.options.destination_host}:{job.options.destination_port}",
                "note": "The receiving device is outside the API runtime, so its file cannot be inspected here.",
            }
            job.status = "succeeded" if ok else "failed"
            if not ok:
                job.error = job.error or str(sender.get("error", "sender failed"))
            job.publish(
                {
                    "event": "job_result",
                    "status": job.status,
                    "verified": None,
                    "verification": "unavailable",
                    "error": job.error,
                }
            )
            return

        source_hash = sha256_file(job.input_path)
        received_path = safe_child_path(job.output_dir, job.filename)
        received_hash = sha256_file(received_path) if received_path.is_file() else ""
        verified = bool(received_hash) and received_hash == source_hash
        processes = job.result if isinstance(job.result, dict) else {}
        job.result = {
            "protocol": job.protocol,
            "source_sha256": source_hash,
            "received_sha256": received_hash or None,
            "verified": verified,
            "verification": "verified" if verified else "failed",
            "output_path": str(received_path.relative_to(job.output_dir.parent.parent)),
            "destination": f"{job.options.destination_host}:{job.receive_port or job.options.destination_port}",
            **({"processes": processes} if processes else {}),
        }
        ok = bool(verified) and job.error == ""
        job.status = "succeeded" if ok else "failed"
        if not ok:
            job.error = job.error or "received file failed verification"
        job.publish(
            {
                "event": "job_result",
                "status": job.status,
                "verified": verified,
                "verification": job.result["verification"],
                "error": job.error,
            }
        )

    def _trace_path(self, job: TransferJob, role: str) -> Path | None:
        if not job.options.trace:
            return None
        return TRACE_DIR / f"{job.id}-{role}.jsonl"

    async def _callback(self, job: TransferJob, stage: str, event: dict[str, Any]) -> None:
        job.publish({**event, "stage": stage})
        if event.get("event") == "result" and event.get("status") == "error":
            job.error = str(event.get("error", "transfer failed"))

    async def _run_zenlink(self, job: TransferJob) -> None:
        recv_id = f"{job.id}-receiver"
        send_id = f"{job.id}-sender"
        listening = asyncio.Event()
        result: dict[str, Any] = {}

        if job.options.managed_receiver:
            async def recv_callback(event: dict[str, Any]) -> None:
                await self._callback(job, "receiver", event)
                if event.get("event") == "listening" and event.get("bound_port"):
                    job.receive_port = int(event["bound_port"])
                    listening.set()

            port = job.options.destination_port or 0
            recv_cmd = [
                str(BUILD_DIR / "zenlink-recv"),
                "--port", str(port),
                "--bind", "127.0.0.1",
                "--output", str(job.output_dir),
                "--mtu", str(job.options.mtu),
                "--flow-window", str(job.options.flow_window),
                "--idle-timeout-ms", str(job.options.timeout_ms),
                "--progress-ndjson",
                "--stats-interval-ms", str(job.options.stats_interval_ms),
            ]
            if job.options.overwrite:
                recv_cmd.append("--overwrite")
            trace = self._trace_path(job, "receiver")
            if trace:
                recv_cmd += ["--trace", str(trace)]
            receiver = await self.process_manager.start(
                recv_id, "receiver", "zenlink", recv_cmd, callback=recv_callback
            )
            job.process_ids.append(recv_id)
            try:
                await asyncio.wait_for(listening.wait(), timeout=10)
            except asyncio.TimeoutError as exc:
                raise RuntimeError("receiver did not report a bound port") from exc
            if job.receive_port is None:
                raise RuntimeError("receiver did not report a bound port")
            host, send_port = "127.0.0.1", job.receive_port
        else:
            host = job.options.destination_host
            send_port = job.options.destination_port
            if send_port is None:
                raise RuntimeError("destination port is required")
            job.receive_port = send_port

        sender_cmd = [
            str(BUILD_DIR / "zenlink-send"),
            "--host", host,
            "--port", str(send_port),
            "--file", str(job.sender_path),
            "--chunk-size", str(job.options.chunk_size),
            "--mtu", str(job.options.mtu),
            "--timeout-ms", str(job.options.timeout_ms),
            "--progress-ndjson",
            "--stats-interval-ms", str(job.options.stats_interval_ms),
        ]
        trace = self._trace_path(job, "sender")
        if trace:
            sender_cmd += ["--trace", str(trace)]

        async def send_callback(event: dict[str, Any]) -> None:
            await self._callback(job, "sender", event)

        sender = await self.process_manager.start(
            send_id, "sender", "zenlink", sender_cmd, callback=send_callback
        )
        job.process_ids.append(send_id)
        sender_result = await sender.wait()
        result["sender"] = sender_result
        if isinstance(sender_result, dict) and sender_result.get("status") == "ok":
            pass
        elif not job.error:
            job.error = str((sender_result or {}).get("error", "sender failed"))

        if job.options.managed_receiver:
            try:
                receiver_result = await asyncio.wait_for(receiver.wait(), timeout=10)
            except asyncio.TimeoutError:
                receiver_result = None
                if not job.error:
                    job.error = "receiver did not report a final result"
            result["receiver"] = receiver_result
        job.result = result

    async def _run_tcp(self, job: TransferJob) -> None:
        result: dict[str, Any] = {}
        if job.options.managed_receiver:
            port = job.options.destination_port or unused_port("tcp")
            recv_cmd = [
                str(BUILD_DIR / "zenlink-tcp-recv"),
                "--port", str(port),
                "--bind", "127.0.0.1",
                "--output", str(job.output_dir),
                "--max-file-size", str(job.file_size),
                "--json",
                "--quiet",
            ]

            async def recv_callback(event: dict[str, Any]) -> None:
                await self._callback(job, "receiver", event)

            receiver = await self.process_manager.start(
                f"{job.id}-receiver", "receiver", "tcp", recv_cmd, callback=recv_callback
            )
            job.process_ids.append(f"{job.id}-receiver")
            await asyncio.sleep(0.25)
            host, send_port = "127.0.0.1", port
        else:
            host = job.options.destination_host
            send_port = job.options.destination_port
            if send_port is None:
                raise RuntimeError("destination port is required")
        job.receive_port = int(send_port)

        async def send_callback(event: dict[str, Any]) -> None:
            await self._callback(job, "sender", event)

        send_cmd = [
            str(BUILD_DIR / "zenlink-tcp-send"),
            "--host", host,
            "--port", str(send_port),
            "--file", str(job.sender_path),
            "--json",
            "--quiet",
        ]
        sender = await self.process_manager.start(
            f"{job.id}-sender", "sender", "tcp", send_cmd, callback=send_callback
        )
        job.process_ids.append(f"{job.id}-sender")
        sender_result = await sender.wait()
        result["sender"] = sender_result
        if (sender_result or {}).get("status") != "ok" and not job.error:
            job.error = str((sender_result or {}).get("error", "sender failed"))
        if job.options.managed_receiver:
            try:
                receiver_result = await asyncio.wait_for(receiver.wait(), timeout=10)
            except asyncio.TimeoutError:
                receiver_result = None
                if not job.error:
                    job.error = "receiver did not report a final result"
            result["receiver"] = receiver_result
            if (receiver_result or {}).get("status") != "ok" and not job.error:
                job.error = str((receiver_result or {}).get("error", "receiver failed"))
        job.result = result

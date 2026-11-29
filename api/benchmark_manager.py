from __future__ import annotations

import asyncio
import csv
import uuid
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

from .config import (
    BENCHMARK_DIR,
    BENCHMARK_SCRIPT,
    BUILD_DIR,
    PYTHON,
    REPO_ROOT,
)
from .models import BenchmarkOptions, JobSummary
from .process_manager import ProcessManager, utcnow
from .security import safe_child_path


@dataclass
class BenchmarkJob:
    id: str
    options: BenchmarkOptions
    status: str = "queued"
    created_at: datetime = field(default_factory=utcnow)
    started_at: datetime | None = None
    ended_at: datetime | None = None
    error: str = ""
    command: list[str] = field(default_factory=list)
    result: dict[str, Any] | None = None
    events: deque[dict[str, Any]] = field(default_factory=lambda: deque(maxlen=2000))
    subscribers: list[asyncio.Queue[dict[str, Any]]] = field(default_factory=list)
    cancel_requested: bool = False
    process_id: str = ""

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

    def summary(self) -> JobSummary:
        return JobSummary(
            id=self.id,
            status=self.status,
            kind="benchmark",
            created_at=self.created_at,
            started_at=self.started_at,
            ended_at=self.ended_at,
            error=self.error,
            event_count=len(self.events),
            result=self.result,
        )


def summarize_rows(rows: list[dict[str, str]]) -> list[dict[str, Any]]:
    groups: dict[tuple[str, str], list[dict[str, str]]] = {}
    for row in rows:
        groups.setdefault((row.get("protocol", ""), row.get("scenario", "")), []).append(row)
    summary = []
    for (protocol, scenario), group in sorted(groups.items()):
        verified = sum(1 for row in group if row.get("verified") == "yes")

        def mean(field: str) -> float | None:
            values = [float(row[field]) for row in group if row.get(field)]
            return round(sum(values) / len(values), 3) if values else None

        summary.append(
            {
                "protocol": protocol,
                "scenario": scenario,
                "runs": len(group),
                "verified": verified,
                "sender_mbps": mean("sender_mbps"),
                "receiver_mbps": mean("receiver_mbps"),
                "retransmissions": mean("retransmissions"),
                "loss_events": mean("loss_events"),
                "timeouts": mean("timeouts"),
                "rtt_ms": mean("rtt_ms"),
                "proxy_dropped": mean("proxy_dropped"),
                "errors": [row.get("error", "") for row in group if row.get("error")],
            }
        )
    return summary


class BenchmarkManager:
    def __init__(self, process_manager: ProcessManager) -> None:
        self.process_manager = process_manager
        self.jobs: dict[str, BenchmarkJob] = {}
        self.semaphore = asyncio.Semaphore(1)

    async def create(self, options: BenchmarkOptions) -> BenchmarkJob:
        job_id = uuid.uuid4().hex[:12]
        job = BenchmarkJob(id=job_id, options=options)
        job.command = [
            str(PYTHON),
            str(BENCHMARK_SCRIPT),
            "--build-dir", str(BUILD_DIR),
            "--size", str(options.size_bytes),
            "--runs", str(options.runs),
            "--chunk-size", str(options.chunk_size_bytes),
            "--mtu", str(options.mtu_bytes),
            "--seed", str(options.seed),
            "--timeout", str(options.timeout_seconds),
            "--scenarios", options.scenarios,
            "--protocols", options.protocols,
            "--results", str(BENCHMARK_DIR / f"{job_id}.csv"),
        ]
        self.jobs[job_id] = job
        await self.semaphore.acquire()
        asyncio.create_task(self._run_with_release(job))
        return job

    def get(self, job_id: str) -> BenchmarkJob | None:
        return self.jobs.get(job_id)

    async def cancel(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if job is None or job.status in {"succeeded", "failed", "cancelled"}:
            return False
        job.cancel_requested = True
        job.status = "cancelled"
        job.publish({"event": "cancelled", "message": "cancellation requested"})
        if job.process_id:
            await self.process_manager.terminate(job.process_id)
        return True

    async def cancel_all(self) -> None:
        for job_id in list(self.jobs):
            if self.jobs[job_id].status not in {"succeeded", "failed", "cancelled"}:
                await self.cancel(job_id)

    async def _run_with_release(self, job: BenchmarkJob) -> None:
        try:
            await self._run(job)
        except Exception as exc:
            job.status = "failed"
            job.error = str(exc)
            job.publish({"event": "error", "message": job.error})
        finally:
            job.ended_at = utcnow()
            self.semaphore.release()

    async def _run(self, job: BenchmarkJob) -> None:
        job.started_at = utcnow()
        job.status = "running"
        job.publish(
            {
                "event": "benchmark_started",
                "command": job.command,
                "note": "Runs use the requested parameters; api/runtime results never overwrite canonical results/benchmark.csv.",
            }
        )

        async def callback(event: dict[str, Any]) -> None:
            job.publish(event)

        process = await self.process_manager.start(
            f"benchmark-{job.id}", "benchmark", "benchmark", job.command,
            cwd=REPO_ROOT, callback=callback,
        )
        job.process_id = f"benchmark-{job.id}"
        await process.wait()
        if job.cancel_requested:
            job.status = "cancelled"
            return

        csv_path = safe_child_path(BENCHMARK_DIR, f"{job.id}.csv")
        rows: list[dict[str, str]] = []
        if csv_path.is_file():
            with csv_path.open(newline="", encoding="utf-8") as handle:
                rows = list(csv.DictReader(handle))
        job.result = {
            "command": " ".join(job.command),
            "csv_path": (
                str(csv_path.relative_to(REPO_ROOT))
                if csv_path.is_relative_to(REPO_ROOT)
                else str(csv_path)
            ),
            "rows": rows,
            "summary": summarize_rows(rows),
            "returncode": process.returncode,
        }
        job.status = "succeeded" if process.returncode == 0 else "failed"
        if process.returncode != 0:
            job.error = f"benchmark exited with code {process.returncode}"
        job.publish(
            {
                "event": "benchmark_result",
                "status": job.status,
                "rows": len(rows),
                "error": job.error,
            }
        )

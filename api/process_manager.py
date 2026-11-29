from __future__ import annotations

import asyncio
import json
import signal
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable

from .config import EVENT_HISTORY_LIMIT

EventCallback = Callable[[dict[str, Any]], Awaitable[None]] | None


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class ManagedProcess:
    id: str
    role: str
    protocol: str
    command: list[str]
    process: asyncio.subprocess.Process
    events: deque[dict[str, Any]] = field(
        default_factory=lambda: deque(maxlen=EVENT_HISTORY_LIMIT)
    )
    subscribers: list[asyncio.Queue[dict[str, Any]]] = field(default_factory=list)
    status: str = "running"
    returncode: int | None = None
    error: str = ""
    started_at: datetime = field(default_factory=utcnow)
    ended_at: datetime | None = None
    result: dict[str, Any] | None = None
    tasks: list[asyncio.Task[None]] = field(default_factory=list)
    callback: EventCallback = None

    def publish(self, event: dict[str, Any]) -> None:
        event = dict(event)
        event.setdefault("ts", utcnow().isoformat())
        event.setdefault("process_id", self.id)
        event.setdefault("role", self.role)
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

    async def wait(self) -> dict[str, Any] | None:
        for task in self.tasks:
            await task
        return self.result

    async def terminate(self) -> None:
        if self.process.returncode is not None:
            return
        try:
            self.process.send_signal(signal.SIGTERM)
        except ProcessLookupError:
            return
        try:
            await asyncio.wait_for(self.process.wait(), timeout=5)
        except asyncio.TimeoutError:
            # Last resort after a cooperative SIGTERM. Hard kills cannot flush
            # C++ traces or resume checkpoints; callers report this explicitly.
            self.process.kill()
            await self.process.wait()


class ProcessManager:
    def __init__(self) -> None:
        self.processes: dict[str, ManagedProcess] = {}

    async def start(
        self,
        process_id: str,
        role: str,
        protocol: str,
        command: list[str],
        cwd: Path | None = None,
        callback: EventCallback = None,
    ) -> ManagedProcess:
        process = await asyncio.create_subprocess_exec(
            *command,
            cwd=str(cwd) if cwd else None,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        handle = ManagedProcess(
            id=process_id,
            role=role,
            protocol=protocol,
            command=command,
            process=process,
            callback=callback,
        )
        self.processes[process_id] = handle
        handle.tasks = [
            asyncio.create_task(self._read_stream(handle, process.stdout, "stdout")),
            asyncio.create_task(self._read_stream(handle, process.stderr, "stderr")),
            asyncio.create_task(self._wait_process(handle)),
        ]
        return handle

    async def _read_stream(
        self,
        handle: ManagedProcess,
        stream: asyncio.StreamReader | None,
        source: str,
    ) -> None:
        if stream is None:
            return
        while True:
            raw = await stream.readline()
            if not raw:
                break
            line = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            if not line:
                continue
            event = self._parse_line(line, source)
            event["source"] = source
            handle.publish(event)
            if event.get("event") == "result":
                handle.result = event
            if handle.callback:
                await handle.callback(event)

    @staticmethod
    def _parse_line(line: str, source: str) -> dict[str, Any]:
        if line.lstrip().startswith("{"):
            try:
                parsed = json.loads(line)
                if isinstance(parsed, dict):
                    # TCP binaries emit a final JSON object without an event
                    # field. Treat it as the terminal result so callers can
                    # consume both transports through one stream contract.
                    parsed.setdefault("event", "result")
                    return parsed
            except json.JSONDecodeError:
                pass
        return {
            "event": "log",
            "level": "info" if source == "stderr" else "stdout",
            "line": line,
        }

    async def _wait_process(self, handle: ManagedProcess) -> None:
        returncode = await handle.process.wait()
        handle.returncode = returncode
        handle.ended_at = utcnow()
        handle.status = "succeeded" if returncode == 0 else "failed"
        handle.publish(
            {
                "event": "process_exit",
                "returncode": returncode,
                "status": handle.status,
            }
        )
        if handle.callback:
            await handle.callback({"event": "process_exit", "returncode": returncode})

    async def terminate(self, process_id: str) -> None:
        handle = self.processes.get(process_id)
        if handle:
            await handle.terminate()

    async def shutdown(self) -> None:
        for handle in list(self.processes.values()):
            await handle.terminate()

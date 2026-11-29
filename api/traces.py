from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .config import TRACE_DIR, TRACE_HISTORY_LIMIT
from .security import safe_child_path


def list_traces() -> list[dict[str, Any]]:
    traces = []
    for path in sorted(TRACE_DIR.glob("*.jsonl")):
        if path.is_symlink() or not path.is_file():
            continue
        stat = path.stat()
        traces.append(
            {
                "name": path.name,
                "size_bytes": stat.st_size,
                "modified_at": stat.st_mtime,
            }
        )
    return traces


def read_trace(name: str, limit: int | None = None) -> dict[str, Any]:
    path = safe_child_path(TRACE_DIR, name)
    if path.suffix != ".jsonl":
        raise ValueError("only .jsonl traces can be read")
    count = min(max(int(limit or TRACE_HISTORY_LIMIT), 1), TRACE_HISTORY_LIMIT)
    with path.open("rb") as handle:
        handle.seek(0, 2)
        end = handle.tell()
        block = max(8192, count * 512)
        handle.seek(max(0, end - block))
        tail = handle.read().decode("utf-8", errors="replace").splitlines()
    lines = tail[-count:]
    events = []
    for line in lines:
        try:
            parsed = json.loads(line)
            if isinstance(parsed, dict):
                events.append(parsed)
        except json.JSONDecodeError:
            continue
    return {"name": name, "events": events, "truncated": len(tail) > len(events)}

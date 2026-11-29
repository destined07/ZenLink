from __future__ import annotations

import os
import secrets
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BUILD_DIR = Path(os.environ.get("ZENLINK_BUILD_DIR", REPO_ROOT / "build")).resolve()
RUNTIME_DIR = Path(
    os.environ.get("ZENLINK_RUNTIME_DIR", REPO_ROOT / "api" / "runtime")
).resolve()
UPLOAD_DIR = RUNTIME_DIR / "uploads"
OUTPUT_DIR = RUNTIME_DIR / "received"
TRACE_DIR = RUNTIME_DIR / "traces"
BENCHMARK_DIR = RUNTIME_DIR / "benchmarks"
WEB_DIST = REPO_ROOT / "web" / "dist"
BENCHMARK_DATA = REPO_ROOT / "frontend" / "data" / "benchmarks.json"
BENCHMARK_SCRIPT = REPO_ROOT / "scripts" / "benchmark.py"
PYTHON = Path(os.environ.get("ZENLINK_PYTHON", sys.executable)).resolve()

MAX_UPLOAD_BYTES = int(os.environ.get("ZENLINK_MAX_UPLOAD_BYTES", 64 * 1024 * 1024))
MAX_CONCURRENT_TRANSFERS = int(os.environ.get("ZENLINK_MAX_CONCURRENT_TRANSFERS", 4))
STATS_INTERVAL_MS = int(os.environ.get("ZENLINK_STATS_INTERVAL_MS", 250))
TRACE_HISTORY_LIMIT = int(os.environ.get("ZENLINK_TRACE_HISTORY_LIMIT", 500))
EVENT_HISTORY_LIMIT = int(os.environ.get("ZENLINK_EVENT_HISTORY_LIMIT", 2000))

# A fresh token is generated per process launch unless the operator supplies
# one. It is printed at startup and injected into the locally served frontend.
API_TOKEN = os.environ.get("ZENLINK_API_TOKEN") or secrets.token_urlsafe(32)
HOST = os.environ.get("ZENLINK_HOST", "127.0.0.1")
# Render and similar platforms provide PORT; ZENLINK_PORT still wins when set.
PORT = int(os.environ.get("ZENLINK_PORT") or os.environ.get("PORT") or 8000)

# Public deployment is strictly opt-in. Without ZENLINK_ALLOW_PUBLIC=1 the API
# keeps its local-only Host/Origin rules and refuses non-loopback bind addresses.
PUBLIC_DEPLOYMENT = os.environ.get("ZENLINK_ALLOW_PUBLIC", "").lower() in {
    "1",
    "true",
    "yes",
}
PUBLIC_HOSTS = frozenset(
    host.strip().lower()
    for host in os.environ.get("ZENLINK_PUBLIC_HOSTS", "").split(",")
    if host.strip()
)
PUBLIC_ORIGINS = frozenset(
    origin.strip().rstrip("/").lower()
    for origin in os.environ.get("ZENLINK_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
)
# Render exposes the assigned hostname to every service. Trust it whenever
# public access was opted into, so a missed dashboard env edit cannot lock the
# service out with a 403.
RENDER_HOSTNAME = os.environ.get("RENDER_EXTERNAL_HOSTNAME", "").strip().lower()
if PUBLIC_DEPLOYMENT and RENDER_HOSTNAME:
    PUBLIC_HOSTS = PUBLIC_HOSTS | {RENDER_HOSTNAME}
    PUBLIC_ORIGINS = PUBLIC_ORIGINS | {f"https://{RENDER_HOSTNAME}"}


def ensure_runtime_dirs() -> None:
    for path in (UPLOAD_DIR, OUTPUT_DIR, TRACE_DIR, BENCHMARK_DIR):
        path.mkdir(parents=True, exist_ok=True)

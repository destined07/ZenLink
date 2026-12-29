from __future__ import annotations

import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from .benchmark_manager import BenchmarkManager
from .config import (
    API_TOKEN,
    BENCHMARK_DATA,
    HOST,
    MAX_UPLOAD_BYTES,
    PUBLIC_DEPLOYMENT,
    WEB_DIST,
    ensure_runtime_dirs,
)
from .models import BenchmarkOptions, ReceiverOptions, TransferOptions
from .process_manager import ProcessManager
from .protocol_data import PROTOCOL
from .receiver_manager import ReceiverManager
from .security import (
    forbidden,
    is_allowed_host,
    is_allowed_origin,
    request_token,
    safe_child_path,
    safe_filename,
    token_matches,
)
from .traces import list_traces, read_trace
from .transfer_manager import TransferManager

processes = ProcessManager()
transfers = TransferManager(processes)
receivers = ReceiverManager(processes)
benchmarks = BenchmarkManager(processes)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    ensure_runtime_dirs()
    print(f"ZenLink API token: {API_TOKEN}", flush=True)
    yield
    await benchmarks.cancel_all()
    await transfers.cancel_all()
    await receivers.cancel_all()
    await processes.shutdown()


app = FastAPI(title="ZenLink", version="1.0.0", lifespan=lifespan)


# The hosted storefront probes this single endpoint cross-origin to decide
# whether the local node is running. It carries no secrets, so it is the only
# route with a permissive CORS policy; everything else keeps the strict
# local-origin rule below.
_HEALTH_PATHS = {"/api/health"}


def _health_cors_headers(request: Request) -> dict[str, str]:
    headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "600",
        "Access-Control-Allow-Private-Network": "true",
    }
    if request.headers.get("access-control-request-private-network") == "true":
        headers["Access-Control-Allow-Private-Network"] = "true"
    return headers


@app.middleware("http")
async def local_only(request: Request, call_next):
    host = request.headers.get("host")
    origin = request.headers.get("origin")
    path = request.url.path
    if not is_allowed_host(host):
        if PUBLIC_DEPLOYMENT:
            print(f"Rejected Host header: {host!r}", flush=True)
        return forbidden("Host must be localhost or 127.0.0.1")
    if path in _HEALTH_PATHS:
        if request.method == "OPTIONS":
            return JSONResponse({}, status_code=204, headers=_health_cors_headers(request))
        response = await call_next(request)
        response.headers.update(_health_cors_headers(request))
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        return response
    if not is_allowed_origin(origin):
        if PUBLIC_DEPLOYMENT:
            print(f"Rejected Origin header: {origin!r}", flush=True)
        return forbidden("Origin must be local")
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


def authorize(request: Request) -> None:
    if not token_matches(request_token(request)):
        raise HTTPException(status_code=401, detail="invalid or missing token")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "protocol": "zenlink",
        "token_required": True,
    }


@app.get("/api/protocol")
async def protocol(request: Request) -> dict[str, Any]:
    authorize(request)
    return PROTOCOL


@app.post("/api/uploads")
async def upload(
    request: Request,
    file: UploadFile = File(...),
    token: str | None = Form(default=None),
) -> dict[str, Any]:
    authorize(request)
    if token:
        authorize_token_string(token)
    from .config import UPLOAD_DIR

    try:
        display_name = safe_filename(file.filename or "")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    upload_id = f"{uuid.uuid4().hex[:12]}-{display_name}"
    destination = safe_child_path(UPLOAD_DIR, upload_id)
    size = 0
    try:
        with destination.open("xb") as handle:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="upload exceeds limit")
                handle.write(chunk)
    except HTTPException:
        destination.unlink(missing_ok=True)
        raise
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail="upload name already exists") from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "id": upload_id,
        "filename": display_name,
        "size_bytes": size,
        "path": f"/api/uploads/{upload_id}",
    }


def authorize_token_string(supplied: str | None) -> None:
    if not token_matches(supplied):
        raise HTTPException(status_code=401, detail="invalid or missing token")


@app.get("/api/uploads/{name}")
async def download_upload(request: Request, name: str) -> FileResponse:
    authorize(request)
    from .config import UPLOAD_DIR

    try:
        path = safe_child_path(UPLOAD_DIR, name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="upload not found")
    return FileResponse(path, filename=name, media_type="application/octet-stream")


@app.post("/api/transfers")
async def create_transfer(
    request: Request,
    upload_id: str = Form(...),
    options_json: str = Form(default="{}"),
    filename: str | None = Form(default=None),
) -> dict[str, Any]:
    authorize(request)
    from .config import UPLOAD_DIR

    try:
        options = TransferOptions.model_validate_json(options_json)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        source = safe_child_path(UPLOAD_DIR, upload_id)
        display_name = safe_filename(filename) if filename else upload_id
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not source.is_file():
        raise HTTPException(status_code=404, detail="upload not found")
    job = await transfers.create(source, display_name, source.stat().st_size, options)
    return job.summary().model_dump(mode="json")


@app.get("/api/transfers")
async def list_transfers(request: Request) -> list[dict[str, Any]]:
    authorize(request)
    return [job.summary().model_dump(mode="json") for job in transfers.jobs.values()]


@app.get("/api/transfers/{job_id}")
async def get_transfer(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    job = transfers.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="transfer not found")
    return job.summary().model_dump(mode="json")


@app.delete("/api/transfers/{job_id}")
async def cancel_transfer(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    if not await transfers.cancel(job_id):
        raise HTTPException(status_code=404, detail="transfer not found or already stopped")
    return {"id": job_id, "status": "cancelled"}


@app.get("/api/transfers/{job_id}/download")
async def download_transfer(request: Request, job_id: str) -> FileResponse:
    authorize(request)
    job = transfers.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="transfer not found")
    try:
        path = safe_child_path(job.output_dir, job.filename)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="received file not available")
    return FileResponse(path, filename=job.filename, media_type="application/octet-stream")


def sse_event(event: dict[str, Any]) -> str:
    return "data: " + json.dumps(event, separators=(",", ":"), ensure_ascii=False) + "\n\n"


async def event_stream(request: Request, subscribe, unsubscribe):
    history, queue = subscribe()
    try:
        for event in history:
            if await request.is_disconnected():
                return
            yield sse_event(event)
        yield sse_event({"event": "connected", "message": "SSE stream ready"})
        while True:
            if await request.is_disconnected():
                return
            try:
                event = await asyncio.wait_for(queue.get(), timeout=15)
            except asyncio.TimeoutError:
                yield ": keepalive\n\n"
                continue
            yield sse_event(event)
    finally:
        unsubscribe(queue)


@app.get("/api/transfers/{job_id}/events")
async def transfer_events(request: Request, job_id: str) -> StreamingResponse:
    authorize(request)
    job = transfers.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="transfer not found")
    return StreamingResponse(
        event_stream(request, job.subscribe, job.unsubscribe),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/receivers")
async def create_receiver(request: Request, options: ReceiverOptions) -> dict[str, Any]:
    authorize(request)
    job = await receivers.create(options)
    return job.summary().model_dump(mode="json")


@app.get("/api/receivers")
async def list_receivers(request: Request) -> list[dict[str, Any]]:
    authorize(request)
    return [job.summary().model_dump(mode="json") for job in receivers.jobs.values()]


@app.get("/api/receivers/{job_id}")
async def get_receiver(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    job = receivers.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="receiver not found")
    return job.summary().model_dump(mode="json")


@app.delete("/api/receivers/{job_id}")
async def stop_receiver(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    if not await receivers.cancel(job_id):
        raise HTTPException(status_code=404, detail="receiver not found or already stopped")
    return {"id": job_id, "status": "stopped"}


@app.get("/api/receivers/{job_id}/events")
async def receiver_events(request: Request, job_id: str) -> StreamingResponse:
    authorize(request)
    job = receivers.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="receiver not found")
    return StreamingResponse(
        event_stream(request, job.subscribe, job.unsubscribe),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/receivers/{job_id}/download")
async def download_received_file(request: Request, job_id: str, name: str | None = None) -> FileResponse:
    authorize(request)
    try:
        path = receivers.artifact_path(job_id, name)
    except LookupError as exc:
        status = 404 if "not found" in str(exc) or "not available" in str(exc) else 400
        raise HTTPException(status_code=status, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FileResponse(path, filename=path.name, media_type="application/octet-stream")


@app.get("/api/traces")
async def traces(request: Request) -> list[dict[str, Any]]:
    authorize(request)
    return list_traces()


@app.get("/api/traces/{name}")
async def trace(request: Request, name: str, limit: int | None = None) -> dict[str, Any]:
    authorize(request)
    try:
        return read_trace(name, limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/benchmarks/data")
async def benchmark_data(request: Request) -> dict[str, Any]:
    authorize(request)
    if not BENCHMARK_DATA.is_file():
        raise HTTPException(status_code=404, detail="benchmark data not found")
    return JSONResponse(
        content=json.loads(BENCHMARK_DATA.read_text(encoding="utf-8")),
        media_type="application/json",
    )


@app.post("/api/benchmarks")
async def create_benchmark(request: Request, options: BenchmarkOptions) -> dict[str, Any]:
    authorize(request)
    job = await benchmarks.create(options)
    return job.summary().model_dump(mode="json")


@app.get("/api/benchmarks")
async def list_benchmarks(request: Request) -> list[dict[str, Any]]:
    authorize(request)
    return [job.summary().model_dump(mode="json") for job in benchmarks.jobs.values()]


@app.get("/api/benchmarks/{job_id}")
async def get_benchmark(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    job = benchmarks.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="benchmark not found")
    return job.summary().model_dump(mode="json")


@app.delete("/api/benchmarks/{job_id}")
async def cancel_benchmark(request: Request, job_id: str) -> dict[str, Any]:
    authorize(request)
    if not await benchmarks.cancel(job_id):
        raise HTTPException(status_code=404, detail="benchmark not found or already stopped")
    return {"id": job_id, "status": "cancelled"}


@app.get("/api/benchmarks/{job_id}/events")
async def benchmark_events(request: Request, job_id: str) -> StreamingResponse:
    authorize(request)
    job = benchmarks.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="benchmark not found")
    return StreamingResponse(
        event_stream(request, job.subscribe, job.unsubscribe),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/config")
async def client_config(request: Request) -> dict[str, Any]:
    authorize(request)
    from .config import BUILD_DIR, PORT, STATS_INTERVAL_MS

    engine_binaries = ("zenlink-send", "zenlink-recv", "zenlink-tcp-send", "zenlink-tcp-recv")
    return {
        "api_token": API_TOKEN,
        "max_upload_bytes": MAX_UPLOAD_BYTES,
        "default_stats_interval_ms": STATS_INTERVAL_MS,
        "bind": HOST,
        "port": PORT,
        "engine_available": all((BUILD_DIR / binary).is_file() for binary in engine_binaries),
        "defaults": TransferOptions().model_dump(),
        "receiver_defaults": ReceiverOptions().model_dump(),
    }


REPO_ROOT = Path(__file__).resolve().parent.parent


@app.get("/install.sh")
async def install_script() -> FileResponse:
    """Serve the one-command installer from the same origin as the storefront."""
    script = REPO_ROOT / "install.sh"
    if not script.is_file():
        raise HTTPException(status_code=404, detail="installer not found")
    return FileResponse(script, media_type="text/x-shellscript", filename="install.sh")


if WEB_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=WEB_DIST / "assets"), name="assets")


@app.get("/{path:path}", response_class=HTMLResponse)
async def frontend(path: str, request: Request):
    if path.startswith("api/"):
        raise HTTPException(status_code=404, detail="not found")
    root = WEB_DIST.resolve()
    index = root / "index.html"
    if path:
        candidate = (root / path).resolve()
        if candidate.is_relative_to(root) and candidate.is_file():
            if candidate == index:
                html = index.read_text(encoding="utf-8").replace(
                    '"__ZENLINK_API_TOKEN__"', json.dumps(API_TOKEN)
                )
                return HTMLResponse(html)
            return FileResponse(candidate)
    if index.is_file():
        html = index.read_text(encoding="utf-8").replace(
            '"__ZENLINK_API_TOKEN__"', json.dumps(API_TOKEN)
        )
        return HTMLResponse(html)
    return HTMLResponse(
        "<h1>ZenLink API</h1><p>The React frontend has not been built yet. "
        "Build it with <code>npm run build</code> in <code>web/</code>.</p>"
    )

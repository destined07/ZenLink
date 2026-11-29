from __future__ import annotations

import secrets
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import Request
from fastapi.responses import JSONResponse

from .config import API_TOKEN, PUBLIC_DEPLOYMENT, PUBLIC_HOSTS, PUBLIC_ORIGINS

_ALLOWED_HOSTNAMES = {"localhost", "127.0.0.1", "::1", "[::1]"}
_FORBIDDEN_NAME_CHARS = set('/\\<>:"|?*\x00')


def _hostname(host_header: str) -> str:
    host = host_header.strip()
    if host.startswith("[") and "]" in host:  # IPv6 with optional port
        return host[: host.index("]") + 1]
    if host.count(":") == 1:
        return host.split(":", 1)[0]
    return host


def is_allowed_host(host_header: str | None) -> bool:
    if not host_header:
        return False
    allowed = _ALLOWED_HOSTNAMES | (PUBLIC_HOSTS if PUBLIC_DEPLOYMENT else frozenset())
    return _hostname(host_header).lower() in allowed


def is_allowed_origin(origin: str | None) -> bool:
    if not origin:
        return True
    try:
        parts = urlsplit(origin)
    except ValueError:
        return False
    if parts.scheme not in {"http", "https"}:
        return False
    if PUBLIC_DEPLOYMENT and origin.rstrip("/").lower() in PUBLIC_ORIGINS:
        return True
    return is_allowed_host(parts.netloc)


def token_matches(supplied: str | None) -> bool:
    return bool(supplied) and secrets.compare_digest(str(supplied), API_TOKEN)


def request_token(request: Request) -> str | None:
    return request.headers.get("x-zenlink-token") or request.query_params.get("token")


def forbidden(message: str) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=403)


def safe_filename(name: str) -> str:
    """Return a basename with no path separators, control characters, or traversal."""
    if ".." in name:
        raise ValueError("unsafe filename")
    cleaned = Path(name).name.strip()
    if not cleaned or cleaned in {".", ".."}:
        raise ValueError("unsafe filename")
    if any(char in _FORBIDDEN_NAME_CHARS or ord(char) < 32 for char in cleaned):
        raise ValueError("unsafe filename")
    return cleaned


def safe_child_path(root: Path, name: str) -> Path:
    """Resolve a direct child and reject symlinks or traversal outside root."""
    cleaned = safe_filename(name)
    root_resolved = root.resolve()
    raw = root_resolved / cleaned
    if raw.is_symlink():
        raise ValueError("symlinks are not allowed")
    candidate = raw.resolve()
    if candidate.parent != root_resolved:
        raise ValueError("path escapes allowed directory")
    return candidate


def ensure_no_symlink(path: Path) -> Path:
    resolved = path.resolve()
    if path.is_symlink():
        raise ValueError("symlinks are not allowed")
    return resolved

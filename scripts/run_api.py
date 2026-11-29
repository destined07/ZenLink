#!/usr/bin/env python3
"""Start the ZenLink API with strict local-only defaults."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from api.config import API_TOKEN, HOST, PORT, PUBLIC_DEPLOYMENT  # noqa: E402

if __name__ == "__main__":
    import uvicorn

    host = os.environ.get("ZENLINK_HOST", HOST)
    if host not in {"127.0.0.1", "localhost", "::1"}:
        if not PUBLIC_DEPLOYMENT or host != "0.0.0.0":
            raise SystemExit("refusing to bind to a non-loopback address: " + host)
    print(
        f"ZenLink API: http://{host}:{PORT}  token={API_TOKEN}",
        flush=True,
    )
    uvicorn.run("api.app:app", host=host, port=PORT, log_level="info")

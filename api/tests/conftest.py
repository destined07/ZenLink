from __future__ import annotations

import os
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUNTIME = Path(tempfile.mkdtemp(prefix="zenlink-api-test-"))
os.environ["ZENLINK_RUNTIME_DIR"] = str(RUNTIME)
os.environ["ZENLINK_BUILD_DIR"] = str(ROOT / "build")
os.environ["ZENLINK_API_TOKEN"] = "test-token"

# Import only after the environment above is configured.
from fastapi.testclient import TestClient  # noqa: E402

from api.app import app  # noqa: E402


def client() -> TestClient:
    return TestClient(app, base_url="http://localhost")

from __future__ import annotations

import json
import socket
import time

from conftest import client

from api.config import API_TOKEN, RUNTIME_DIR, WEB_DIST
from api.security import safe_child_path


def wait_status(c, path: str, terminal: set[str], timeout: float = 30.0) -> dict:
    deadline = time.time() + timeout
    last = {}
    while time.time() < deadline:
        response = c.get(path, params={"token": API_TOKEN})
        assert response.status_code == 200, response.text
        last = response.json()
        if last["status"] in terminal:
            return last
        time.sleep(0.1)
    raise AssertionError("job did not reach " + str(terminal) + ": " + str(last))


def upload_bytes(c, filename: str, payload: bytes) -> str:
    response = c.post(
        "/api/uploads",
        params={"token": API_TOKEN},
        files={"file": (filename, payload)},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["filename"] == filename
    assert body["size_bytes"] == len(payload)
    assert body["id"] != filename, "uploads should use unique managed IDs"
    return body["id"]


def free_udp_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def test_local_host_origin_token_and_path_rules(tmp_path):
    with client() as c:
        assert c.get("/api/health").status_code == 200
        bad_host = c.get("/api/health", headers={"host": "example.com"})
        assert bad_host.status_code == 403
        bad_origin = c.get(
            "/api/health", headers={"origin": "https://example.com"}
        )
        assert bad_origin.status_code == 403
        assert c.get("/api/protocol").status_code == 401
        assert c.get("/api/protocol", params={"token": API_TOKEN}).status_code == 200
        assert c.get("/api/uploads/..%2Fsecret", params={"token": API_TOKEN}).status_code in {400, 404}
        assert c.get("/api/benchmarks/missing", params={"token": API_TOKEN}).status_code == 404

        page = c.get("/")
        assert page.status_code == 200
        assert API_TOKEN in page.text

        hero = WEB_DIST / "ZenLink_Hero.png"
        if hero.is_file():
            image = c.get("/ZenLink_Hero.png")
            assert image.status_code == 200
            assert image.headers["content-type"].startswith("image/")
            assert image.content[:8] == b"\x89PNG\r\n\x1a\n"
            frame = c.get("/frames/ezgif-frame-001.png")
            assert frame.status_code == 200
            assert frame.headers["content-type"].startswith("image/")

    try:
        safe_child_path(tmp_path, "../escape")
        raise AssertionError("traversal should be rejected")
    except ValueError:
        pass
    link = tmp_path / "link"
    link.symlink_to(tmp_path / "target")
    try:
        safe_child_path(tmp_path, "link")
        raise AssertionError("symlink should be rejected")
    except ValueError:
        pass


def test_config_exposes_real_defaults_and_summary_fields():
    with client() as c:
        response = c.get("/api/config", params={"token": API_TOKEN})
        assert response.status_code == 200, response.text
        config = response.json()
        assert config["bind"] == "127.0.0.1"
        assert config["defaults"]["protocol"] == "zenlink"
        assert config["defaults"]["chunk_size"] == 65536
        assert config["defaults"]["mtu"] == 1200
        assert config["receiver_defaults"]["port"] == 19000
        assert config["engine_available"] is True

        upload_id = upload_bytes(c, "summary-check.bin", b"summary" * 32)
        invalid = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": upload_id,
                "options_json": json.dumps(
                    {"managed_receiver": True, "destination_host": "example.com"}
                ),
            },
        )
        assert invalid.status_code == 422, invalid.text
        missing_port = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": upload_id,
                "options_json": json.dumps(
                    {"managed_receiver": False, "destination_host": "example.com"}
                ),
            },
        )
        assert missing_port.status_code == 422, missing_port.text


def test_zenlink_upload_transfer_events_download_and_trace():
    with client() as c:
        payload = b"ZenLink API end-to-end payload\n" * 100
        upload_id = upload_bytes(c, "api-payload.bin", payload)

        created = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": upload_id,
                "filename": "api-payload.bin",
                "options_json": json.dumps(
                    {"protocol": "zenlink", "stats_interval_ms": 20}
                ),
            },
        )
        assert created.status_code == 200, created.text
        initial = created.json()
        job_id = initial["id"]
        assert initial["direction"] == "send"
        assert initial["managed_receiver"] is True
        assert initial["verification"] == "pending"

        done = wait_status(c, f"/api/transfers/{job_id}", {"succeeded", "failed"})
        assert done["status"] == "succeeded", done
        result = done["result"]
        assert result["verified"] is True
        assert result["source_sha256"] == result["received_sha256"]
        assert result["processes"]["sender"]["status"] == "ok"
        assert result["processes"]["receiver"]["status"] == "ok"
        assert done["verification"] == "verified"

        download = c.get(
            f"/api/transfers/{job_id}/download", params={"token": API_TOKEN}
        )
        assert download.status_code == 200
        assert download.content == payload

        body = ""
        with c.stream(
            "GET", f"/api/transfers/{job_id}/events", params={"token": API_TOKEN}
        ) as stream:
            assert stream.status_code == 200
            for line in stream.iter_lines():
                body += line
                if '"event":"job_result"' in line:
                    break
        assert '"event":"job_started"' in body
        assert '"event":"job_result"' in body

        traces = c.get("/api/traces", params={"token": API_TOKEN}).json()
        assert any("sender.jsonl" in item["name"] for item in traces)
        assert any("receiver.jsonl" in item["name"] for item in traces)
        sender_trace = next(item["name"] for item in traces if "sender.jsonl" in item["name"])
        parsed = c.get(
            "/api/traces/" + sender_trace, params={"token": API_TOKEN, "limit": 20}
        ).json()
        assert parsed["events"]
        assert not (RUNTIME_DIR / "staging" / job_id).exists(), "job staging link should be removed"


def test_tcp_transfer_and_cancellation():
    with client() as c:
        payload = b"TCP API payload\n" * 100
        tcp_upload_id = upload_bytes(c, "tcp-payload.bin", payload)
        created = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": tcp_upload_id,
                "filename": "tcp-payload.bin",
                "options_json": json.dumps({"protocol": "tcp"}),
            },
        )
        assert created.status_code == 200, created.text
        job_id = created.json()["id"]
        done = wait_status(c, f"/api/transfers/{job_id}", {"succeeded", "failed"})
        assert done["status"] == "succeeded", done
        assert done["result"]["verified"] is True

        big = b"x" * (2 * 1024 * 1024)
        cancel_upload_id = upload_bytes(c, "cancel-me.bin", big)
        created = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": cancel_upload_id,
                "filename": "cancel-me.bin",
                "options_json": json.dumps(
                    {"protocol": "zenlink", "flow_window": 65536}
                ),
            },
        )
        assert created.status_code == 200, created.text
        job_id = created.json()["id"]
        cancelled = c.delete(
            f"/api/transfers/{job_id}", params={"token": API_TOKEN}
        )
        assert cancelled.status_code == 200, cancelled.text
        final = wait_status(c, f"/api/transfers/{job_id}", {"cancelled"})
        assert final["status"] == "cancelled"
        assert final["ended_at"] is not None
        assert final["verification"] == "unavailable"


def test_remote_send_verification_is_unavailable_when_cancelled():
    with client() as c:
        upload_id = upload_bytes(c, "remote-cancel.bin", b"remote payload" * 64)
        created = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": upload_id,
                "filename": "remote-cancel.bin",
                "options_json": json.dumps(
                    {
                        "managed_receiver": False,
                        "destination_host": "127.0.0.1",
                        "destination_port": free_udp_port(),
                    }
                ),
            },
        )
        assert created.status_code == 200, created.text
        assert created.json()["verification"] == "unavailable"
        job_id = created.json()["id"]
        cancelled = c.delete(
            f"/api/transfers/{job_id}", params={"token": API_TOKEN}
        )
        assert cancelled.status_code == 200, cancelled.text
        final = wait_status(c, f"/api/transfers/{job_id}", {"cancelled", "failed"})
        assert final["status"] == "cancelled", final
        assert final["verification"] == "unavailable"
        download = c.get(
            f"/api/transfers/{job_id}/download", params={"token": API_TOKEN}
        )
        assert download.status_code == 404


def test_receiver_stream_remote_send_and_download():
    with client() as c:
        payload = b"Receiver-managed payload\n" * 80
        port = free_udp_port()
        created = c.post(
            "/api/receivers",
            params={"token": API_TOKEN},
            json={"port": port, "stats_interval_ms": 20},
        )
        assert created.status_code == 200, created.text
        receiver_id = created.json()["id"]
        listening = wait_status(
            c, f"/api/receivers/{receiver_id}", {"listening", "failed"}, 10
        )
        assert listening["status"] == "listening", listening
        assert listening["bound_port"] == port

        body = ""
        with c.stream(
            "GET", f"/api/receivers/{receiver_id}/events", params={"token": API_TOKEN}
        ) as stream:
            assert stream.status_code == 200
            for line in stream.iter_lines():
                body += line
                if '"event":"connected"' in line:
                    break
        assert '"event":"receiver_started"' in body
        assert '"event":"listening"' in body

        upload_id = upload_bytes(c, "receiver-payload.bin", payload)
        transfer = c.post(
            "/api/transfers",
            params={"token": API_TOKEN},
            data={
                "upload_id": upload_id,
                "filename": "receiver-payload.bin",
                "options_json": json.dumps(
                    {
                        "protocol": "zenlink",
                        "managed_receiver": False,
                        "destination_host": "127.0.0.1",
                        "destination_port": port,
                        "stats_interval_ms": 20,
                    }
                ),
            },
        )
        assert transfer.status_code == 200, transfer.text
        transfer_id = transfer.json()["id"]
        done = wait_status(
            c, f"/api/transfers/{transfer_id}", {"succeeded", "failed"}, 30
        )
        assert done["status"] == "succeeded", done
        assert done["verification"] == "unavailable"
        assert done["result"]["verified"] is None
        assert done["result"]["received_sha256"] is None
        assert done["result"]["source_sha256"]
        assert done["result"]["processes"]["sender"]["status"] == "ok"
        sender_only_download = c.get(
            f"/api/transfers/{transfer_id}/download", params={"token": API_TOKEN}
        )
        assert sender_only_download.status_code == 404

        completed = wait_status(
            c, f"/api/receivers/{receiver_id}", {"completed", "failed"}, 30
        )
        assert completed["status"] == "completed", completed
        assert completed["engine_verified"] is True

        download = c.get(
            f"/api/receivers/{receiver_id}/download", params={"token": API_TOKEN}
        )
        assert download.status_code == 200, download.text
        assert download.content == payload
        assert download.headers["content-disposition"].endswith('"receiver-payload.bin"')


def test_receiver_can_be_stopped():
    with client() as c:
        port = free_udp_port()
        created = c.post(
            "/api/receivers",
            params={"token": API_TOKEN},
            json={"port": port},
        )
        assert created.status_code == 200, created.text
        receiver_id = created.json()["id"]
        listening = wait_status(
            c, f"/api/receivers/{receiver_id}", {"listening", "failed"}, 10
        )
        assert listening["status"] == "listening", listening
        stopped = c.delete(
            f"/api/receivers/{receiver_id}", params={"token": API_TOKEN}
        )
        assert stopped.status_code == 200, stopped.text
        final = wait_status(c, f"/api/receivers/{receiver_id}", {"stopped"}, 10)
        assert final["status"] == "stopped"
        assert final["ended_at"] is not None
        again = c.delete(
            f"/api/receivers/{receiver_id}", params={"token": API_TOKEN}
        )
        assert again.status_code == 404


def test_small_benchmark_is_real_and_does_not_touch_canonical_csv():
    with client() as c:
        created = c.post(
            "/api/benchmarks",
            params={"token": API_TOKEN},
            json={
                "size_bytes": 1024,
                "runs": 1,
                "timeout_seconds": 30,
                "scenarios": "loopback",
                "protocols": "zenlink",
            },
        )
        assert created.status_code == 200, created.text
        job_id = created.json()["id"]
        done = wait_status(c, f"/api/benchmarks/{job_id}", {"succeeded", "failed"}, 90)
        assert done["status"] == "succeeded", done
        result = done["result"]
        assert result["rows"]
        assert result["csv_path"].endswith(f"benchmarks/{job_id}.csv")
        assert result["rows"][0]["verified"] == "yes"

#!/usr/bin/env python3
"""End-to-end CLI smoke test: real processes, real UDP, real files."""

import hashlib
import json
import os
import select
import signal
import socket
import subprocess
import sys
import tempfile
import time

FAILURES = []


def check(condition, message):
    if not condition:
        FAILURES.append(message)
        print("FAIL: " + message)


def free_udp_port():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def run_transfer(sender, receiver, source, output):
    port = free_udp_port()
    recv_proc = subprocess.Popen(
        [receiver, "--port", str(port), "--output", output, "--quiet", "--json"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    time.sleep(0.3)
    send_proc = subprocess.run(
        [sender, "--host", "127.0.0.1", "--port", str(port),
         "--file", source, "--quiet", "--json"],
        capture_output=True,
        text=True,
        timeout=60,
    )
    recv_out, recv_err = recv_proc.communicate(timeout=60)
    return send_proc, recv_out, recv_err, recv_proc.returncode


def parse_json(text, label):
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines:
        raise ValueError("no JSON output from " + label)
    return json.loads(lines[-1])


def wait_for_event(proc, event, role, seen, timeout=10.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        ready, _, _ = select.select([proc.stdout], [], [], 0.2)
        if proc.poll() is not None and not ready:
            break
        if not ready:
            continue
        line = proc.stdout.readline()
        if not line:
            break
        seen.append(line)
        try:
            obj = json.loads(line)
        except ValueError:
            continue
        if obj.get("event") == event and obj.get("role") == role:
            return obj
    return None


def ndjson_events(lines):
    events = []
    for line in lines:
        try:
            events.append(json.loads(line))
        except ValueError:
            pass
    return events


def check_ndjson_success(sender, receiver, root):
    source = os.path.join(root, "ndjson_payload.bin")
    output = os.path.join(root, "ndjson_out")
    os.makedirs(output)
    with open(source, "wb") as handle:
        handle.write(os.urandom(250000))

    port = free_udp_port()
    recv_proc = subprocess.Popen(
        [receiver, "--port", str(port), "--output", output,
         "--progress-ndjson", "--stats-interval-ms", "20"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.2)
    send_proc = subprocess.Popen(
        [sender, "--host", "127.0.0.1", "--port", str(port),
         "--file", source, "--json", "--quiet", "--progress-ndjson",
         "--stats-interval-ms", "20"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    seen = []
    try:
        result = wait_for_event(recv_proc, "result", "receiver", seen)
        send_out, send_err = send_proc.communicate(timeout=60)
        recv_out, recv_err = recv_proc.communicate(timeout=60)
    except Exception:
        send_proc.kill()
        send_proc.communicate()
        recv_proc.kill()
        recv_proc.communicate()
        raise

    check(send_proc.returncode == 0, "NDJSON sender exit code")
    sender_lines = [line for line in send_out.splitlines() if line.strip()]
    check(len(sender_lines) == 1,
          "--json with --progress-ndjson must keep stdout to one final line")
    if sender_lines:
        try:
            check(json.loads(sender_lines[0]).get("status") == "ok",
                  "NDJSON sender final JSON status")
        except ValueError as exc:
            check(False, "invalid sender final JSON: " + str(exc))
    ndjson_in_stderr = ndjson_events(send_err.splitlines())
    check(any(e.get("event") == "progress" for e in ndjson_in_stderr),
          "sender NDJSON progress should move to stderr with --json")

    events = ndjson_events(seen + recv_out.splitlines())
    check(any(e.get("event") == "progress" for e in events),
          "receiver emitted no NDJSON progress events")
    check(any(e.get("event") == "chunkmap" for e in events),
          "receiver emitted no NDJSON chunkmap events")
    check(result is not None and result.get("status") == "ok",
          "receiver NDJSON result should be ok")
    progress = [e for e in events if e.get("event") == "progress"]
    if progress:
        last = progress[-1]
        check(isinstance(last.get("bytes"), (int, float)),
              "progress bytes must be a JSON number")
        check(isinstance(last.get("progress_percent"), (int, float)),
              "progress_percent must be a JSON number")
        check(last.get("role") == "receiver", "progress role must be receiver")
    chunkmaps = [e for e in events if e.get("event") == "chunkmap"]
    if chunkmaps:
        check(isinstance(chunkmaps[-1].get("complete"), list),
              "chunkmap complete must be a bounded range list")


def check_signal_cancel(sender, receiver, root, signum):
    port = free_udp_port()
    output = os.path.join(root, "cancel_out_%d" % int(signum))
    os.makedirs(output)
    source = os.path.join(root, "cancel_payload_%d.bin" % int(signum))
    with open(source, "wb") as handle:
        handle.truncate(32 * 1024 * 1024)
    recv_proc = subprocess.Popen(
        [receiver, "--port", str(port), "--output", output,
         "--quiet", "--json", "--flow-window", "65536"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.25)
    send_proc = subprocess.Popen(
        [sender, "--host", "127.0.0.1", "--port", str(port),
         "--file", source, "--progress-ndjson", "--stats-interval-ms", "20"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    seen = []
    try:
        progress = wait_for_event(send_proc, "progress", "sender", seen)
        if progress is None:
            check(False, "sender emitted no progress before cancellation")
        send_proc.send_signal(signum)
        rest, _ = send_proc.communicate(timeout=10)
    except Exception:
        send_proc.kill()
        send_proc.communicate()
        raise
    finally:
        recv_proc.terminate()
        recv_proc.communicate(timeout=10)

    check(send_proc.returncode == 1,
          "cancelled sender should exit 1 for signal %d" % int(signum))
    events = ndjson_events(seen + rest.splitlines())
    result = [e for e in events if e.get("event") == "result"]
    check(bool(result), "cancelled sender should emit a result event")
    if result:
        check(result[-1].get("status") == "error",
              "cancelled sender result status should be error")
        check("cancelled" in result[-1].get("error", ""),
              "cancelled sender result should explain cancellation")
    check(not os.path.exists(os.path.join(output, "cancel_payload_%d.bin" % int(signum))),
          "cancelled transfer should not produce a final file")


def main():
    if len(sys.argv) != 3:
        print("usage: test_cli.py SENDER RECEIVER")
        return 2
    sender, receiver = sys.argv[1], sys.argv[2]

    for binary in (sender, receiver):
        result = subprocess.run([binary, "--help"], capture_output=True, text=True)
        check(result.returncode == 0, binary + " --help should exit 0")
        check("--progress-ndjson" in result.stderr,
              binary + " help should list --progress-ndjson")
        check("--stats-interval-ms" in result.stderr,
              binary + " help should list --stats-interval-ms")
        invalid = subprocess.run([binary, "--stats-interval-ms", "-1"],
                                 capture_output=True, text=True)
        check(invalid.returncode == 2,
              binary + " should reject negative --stats-interval-ms")

    result = subprocess.run([sender], capture_output=True, text=True)
    check(result.returncode == 2, "missing arguments should exit 2")

    # A leading minus sign used to be accepted by strtoull and become a huge
    # unsigned port/count. Every CLI must reject it as an argument error.
    for binary in (sender, receiver):
        result = subprocess.run([binary, "--port", "-1"],
                                capture_output=True, text=True)
        check(result.returncode == 2,
              binary + " --port -1 should exit 2")

    with tempfile.TemporaryDirectory(prefix="zenlink_cli_") as root:
        source = os.path.join(root, "payload.bin")
        output = os.path.join(root, "out")
        os.makedirs(output)
        with open(source, "wb") as handle:
            handle.write(os.urandom(250000))

        send_proc, recv_out, recv_err, recv_rc = run_transfer(
            sender, receiver, source, output)
        check(send_proc.returncode == 0, "sender exit code: " + str(send_proc.returncode))
        if send_proc.returncode != 0:
            print("sender stderr:", send_proc.stderr)
        check(recv_rc == 0, "receiver exit code: " + str(recv_rc))
        if recv_rc != 0:
            print("receiver stderr:", recv_err)

        try:
            send_json = parse_json(send_proc.stdout, "sender")
            check(send_json.get("status") == "ok", "sender status is not ok")
            check(send_json.get("file_size") == 250000, "sender file size mismatch")
        except ValueError as exc:
            check(False, str(exc))

        try:
            recv_json = parse_json(recv_out, "receiver")
            check(recv_json.get("status") == "ok", "receiver status is not ok")
            check(recv_json.get("packets_received", 0) > 0,
                  "receiver reported no packets")
        except ValueError as exc:
            check(False, str(exc))

        received = os.path.join(output, "payload.bin")
        check(os.path.exists(received), "received file is missing")
        if os.path.exists(received):
            check(sha256_file(source) == sha256_file(received),
                  "received file hash mismatch")
            check(not os.path.exists(received + ".part"), ".part was not removed")
            check(not os.path.exists(received + ".part.meta"),
                  ".part.meta was not removed")

        # A second receiver must refuse to overwrite the existing destination.
        send_proc2, _, _, _ = run_transfer(sender, receiver, source, output)
        check(send_proc2.returncode != 0,
              "second transfer should fail without --overwrite")
        check("already exists" in send_proc2.stderr.lower(),
              "second transfer error should mention the existing file")

        check_ndjson_success(sender, receiver, root)
        check_signal_cancel(sender, receiver, root, signal.SIGINT)
        check_signal_cancel(sender, receiver, root, signal.SIGTERM)

    if FAILURES:
        print("\n%d CLI check(s) failed" % len(FAILURES))
        return 1
    print("all CLI checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())

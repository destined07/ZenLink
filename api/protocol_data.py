from __future__ import annotations

from typing import Any

# Educational reference material derived from docs/protocol-specification.md.
# These are protocol facts, not measured results.

PROTOCOL: dict[str, Any] = {
    "version": 1,
    "magic": "ZLNK (0x5A4C4E4B)",
    "byte_order": "unsigned big-endian integers; explicit serialization only",
    "packet": {
        "layout": [
            {"offset": 0, "size": 40, "name": "fixed header"},
            {"offset": 40, "size": "0..16 x 12", "name": "ACK ranges"},
            {"offset": None, "size": "variable", "name": "payload"},
            {"offset": None, "size": 4, "name": "CRC32 trailer"},
        ],
        "header_fields": [
            {"offset": 0, "size": 4, "name": "magic", "value": "0x5A4C4E4B"},
            {"offset": 4, "size": 1, "name": "version", "value": "1"},
            {"offset": 5, "size": 1, "name": "type", "value": "1..9"},
            {"offset": 6, "size": 2, "name": "flags", "value": "RESUME | RETRANSMIT"},
            {"offset": 8, "size": 8, "name": "session_id", "value": "seeded 64-bit"},
            {"offset": 16, "size": 8, "name": "packet_number", "value": "per sender"},
            {"offset": 24, "size": 8, "name": "ack_largest", "value": "largest ACKed packet"},
            {"offset": 32, "size": 4, "name": "ack_delay_us", "value": "capped at 1 s"},
            {"offset": 36, "size": 1, "name": "range_count", "value": "at most 16"},
            {"offset": 37, "size": 1, "name": "reserved", "value": "must be zero"},
            {"offset": 38, "size": 2, "name": "payload_length", "value": "0..65535"},
        ],
        "packet_types": [
            {"value": 1, "name": "Hello", "payload": "FileMetadata"},
            {"value": 2, "name": "HelloAck", "payload": "flow_window, max_datagram, flags"},
            {"value": 3, "name": "Data", "payload": "chunk index, offset, file bytes"},
            {"value": 4, "name": "Ack", "payload": "flow_window"},
            {"value": 5, "name": "Fin", "payload": "empty"},
            {"value": 6, "name": "FinAck", "payload": "status, message"},
            {"value": 7, "name": "Bitmap", "payload": "start_chunk, chunk_count, bitmap"},
            {"value": 8, "name": "Ready", "payload": "empty"},
            {"value": 9, "name": "Error", "payload": "code, message"},
        ],
        "integrity": (
            "CRC32 detects per-datagram corruption; SHA-256 over the whole file "
            "is the end-to-end integrity check reported in FIN_ACK."
        ),
    },
    "state_machine": [
        {"from": "listen", "to": "handshake", "trigger": "valid HELLO with FileMetadata"},
        {"from": "handshake", "to": "resume", "trigger": "RESUME flag and durable Bitmap"},
        {"from": "resume", "to": "transfer", "trigger": "READY"},
        {"from": "handshake", "to": "transfer", "trigger": "READY"},
        {"from": "transfer", "to": "fin", "trigger": "all chunks acknowledged"},
        {"from": "fin", "to": "complete", "trigger": "FIN_ACK status Ok and SHA-256 match"},
        {"from": "any", "to": "error", "trigger": "validation failure, timeout, or stop"},
    ],
    "mechanisms": [
        {
            "name": "Selective ACK",
            "summary": "Descending, non-overlapping ranges; up to 16 serialized per packet.",
            "detail": "Receiver keeps up to 64 internal ranges and sends the highest 16.",
        },
        {
            "name": "Loss detection",
            "summary": "Packet threshold 3 and time threshold 9/8 x max(SRTT, latest RTT).",
            "detail": "RTO uses Karn's algorithm and exponential backoff, capped at 60 s.",
        },
        {
            "name": "Congestion control",
            "summary": "Simplified NewReno AIMD starting at 10 packets.",
            "detail": "Safety cap 1 GiB; this is a teaching implementation, not production tuning.",
        },
        {
            "name": "Flow control",
            "summary": "Receiver advertises capacity minus accepted-but-not-durable bytes.",
            "detail": "Default window 4 MiB; independent of congestion window.",
        },
        {
            "name": "Resume",
            "summary": "Durable chunk bitmap stored in .filename.part.meta.",
            "detail": "Sidecar validates magic, version, checksum, bitmap and transfer ID.",
        },
    ],
    "defaults": {
        "mtu_bytes": 1200,
        "min_mtu_bytes": 256,
        "max_mtu_bytes": 9000,
        "chunk_size_bytes": 65536,
        "max_segments_per_chunk": 64,
        "flow_window_bytes": 4194304,
        "ack_delay_ms": 25,
        "packet_loss_threshold": 3,
        "initial_cwnd_packets": 10,
        "initial_rto_us": 1000000,
        "session_idle_timeout_ms": 30000,
        "handshake_interval_ms": 500,
        "handshake_attempts": 5,
        "completion_grace_ms": 2000,
    },
    "limitations": [
        "No encryption or authentication.",
        "POSIX-only implementation; Windows is not implemented or tested.",
        "Connected-socket peer filtering limits BUSY detection from a different source on some platforms.",
        "macOS lacks unprivileged TCP packet impairment; benchmark rows are skipped, not zero.",
        "SIGKILL cannot flush traces or resume checkpoints; cooperative SIGINT/SIGTERM is supported.",
    ],
}

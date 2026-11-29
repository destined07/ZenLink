# ZenLink protocol specification (version 1)

This document describes the wire format and state machine implemented by
`include/zenlink/protocol` and `src/transport`. All integers are unsigned and
encoded **big-endian**. No C++ struct is copied directly onto the wire;
`utils/bytes.hpp` performs explicit append/consume operations.

## Packet envelope

Every datagram has this layout:

```
[ fixed header: 40 bytes ][ 0..16 ACK ranges ][ payload ][ CRC32: 4 bytes ]
```

The CRC32 is computed over every preceding byte and appended last. It is a
fast corruption check only; it is **not** cryptographic. SHA-256 over the
whole file remains the end-to-end integrity check.

### Fixed header

| Offset | Size | Field | Meaning |
| ---: | ---: | --- | --- |
| 0 | 4 | magic | `0x5A4C4E4B` (`ZLNK`) |
| 4 | 1 | version | `1`; unknown versions are rejected |
| 5 | 1 | type | packet type (1..9) |
| 6 | 2 | flags | bitmask (see below) |
| 8 | 8 | session_id | seeded 64-bit session identifier |
| 16 | 8 | packet_number | monotonic per sender; control packets consume numbers |
| 24 | 8 | ack_largest | largest packet number acknowledged by this packet |
| 32 | 4 | ack_delay_us | delay since the oldest newly acknowledged packet (capped at 1 s) |
| 36 | 1 | range_count | number of ACK ranges, at most 16 |
| 37 | 1 | reserved | must be zero |
| 38 | 2 | payload_length | 0..65535 |

The parser rejects bad magic, bad version, invalid type, invalid sizes,
reserved bits, malformed ranges, and CRC mismatches.

### ACK ranges

Each range is 12 bytes:

| Offset | Size | Field |
| ---: | ---: | --- |
| 0 | 8 | `start` packet number |
| 8 | 4 | `span = end - start` (inclusive end encoded as a delta) |

Ranges must be strictly descending and non-overlapping; `span < 2^20` and
`start + span` must not overflow. The receiver keeps at most 64 received
packet-number ranges internally and serializes the highest 16.

### Flags

| Bit | Name | Used by |
| ---: | --- | --- |
| `0x0001` | `RESUME` | receiver HELLO_ACK when durable chunks exist |
| `0x0002` | `RETRANSMIT` | sender DATA for a retransmitted segment |

### Packet types

| Value | Name | Payload |
| ---: | --- | --- |
| 1 | `Hello` | serialized `FileMetadata` |
| 2 | `HelloAck` | `u32 flow_window`, `u16 max_datagram`, `u16 flags` |
| 3 | `Data` | `u64 chunk_index`, `u64 offset`, raw bytes |
| 4 | `Ack` | `u32 flow_window` |
| 5 | `Fin` | empty |
| 6 | `FinAck` | `u16 status`, `string_u16 message` |
| 7 | `Bitmap` | `u64 start_chunk`, `u32 chunk_count`, bitmap bytes |
| 8 | `Ready` | empty |
| 9 | `Error` | `u16 code`, `string_u16 message` |

`string_u16` is a two-byte big-endian length followed by exactly that many
bytes. Error codes are `1 Busy`, `2 BadMetadata`, `3 FileExists`,
`4 MetadataMismatch`, `5 FileTooLarge`, `6 Internal`, `7 BadSession`.
FIN statuses are `0 Ok`, `1 HashMismatch`, `2 Incomplete`.

### DATA body

The DATA body has a 16-byte header: `u64 chunk_index` and `u64 offset` within
that chunk. All remaining bytes are file data. Effective payload size is
`mtu - 60` bytes (40-byte header + 16-byte DATA header + 4-byte CRC32), i.e.
1140 bytes at the default 1200-byte MTU.

### BITMAP body

The bitmap body starts at `start_chunk`, contains `chunk_count` bits
(`chunk_count > 0`), LSB-first within each byte, and its length must be exactly
`12 + ceil(chunk_count / 8)`. A set bit means the entire chunk is already
durable at the receiver.

## File metadata

`FileMetadata` is serialized as:

| Field | Size | Meaning |
| --- | ---: | --- |
| filename | `2 + N` | sanitized single filename component, 1..255 bytes |
| file_size | 8 | <= 2^62 |
| chunk_size | 4 | logical chunk size |
| total_chunks | 8 | `ceil(file_size / chunk_size)` |
| max_datagram | 2 | sender's preferred MTU |
| file_sha256 | 32 | SHA-256 of the entire file |
| transfer_id | 32 | resume identity |

`transfer_id = SHA-256(string_u16(filename) || u64(file_size) || u32(chunk_size)
|| file_sha256)`. It deliberately excludes `max_datagram` so a resume still
works if the MTU changes between attempts.

Resume sidecar files are named `.filename.part.meta` and contain:

```
magic "ZLMETA01" (8)
u16 version = 1
serialized FileMetadata
u64 bitmap_byte_count
bitmap bytes
32-byte SHA-256 over all preceding bytes
```

Loading validates magic, version, checksum, bitmap size, out-of-range bits,
sanitized filename, chunk count, and transfer ID.

## Handshake

```
sender                           receiver
  HELLO(metadata)          --->
                           <---   HELLO_ACK(flow_window, min MTU, RESUME?)
                           <---   BITMAP... (one or more, if RESUME)
                           <---   READY
  DATA/ACK ...             <--->
  FIN                      --->
                           <---   FIN_ACK(status, message)
```

Details:

- The sender retries HELLO at 500 ms intervals, 5 attempts by default.
- The effective MTU is `min(sender_mtu, receiver_mtu)`, both clamped to
  [256, 9000]. The chunk size must yield at most 64 segments at the effective
  MTU.
- Repeated HELLO with the same session ID retransmits the handshake; a
  different session ID while a session is active receives `Busy`.
- The receiver connects its UDP socket to the sender for the fast path. A
  connected socket filters other source endpoints; consequently the BUSY test
  covers a new session from the active peer. This is an honest platform
  limitation, not a protocol-level guarantee.
- Any validation failure returns `Error` with a specific code and message.
- After data transfer the sender sends FIN and retries it like HELLO. The
  receiver fsyncs, verifies SHA-256, atomically renames `.part` to the final
  filename, fsyncs the directory where supported, removes the sidecar, and
  replies `FinAck(Ok)`. A hash mismatch keeps `.part` and sidecar for resume.

## Numbering and retransmission

Packet numbers and chunk indices are separate:

- Every packet from a side consumes a monotonic 64-bit packet number.
- A file is divided into fixed-size chunks, and each chunk into at most 64
  segments. The unit of retransmission is `(chunk_index, offset)`.
- A retransmission is sent in a new packet with the `RETRANSMIT` flag and the
  original chunk/offset. ACKs refer to packet numbers; the sender maps an ACK
  back to the segment it carried.

## Receiver admission and ACK scheduling

The receiver acknowledges:

- immediately on out-of-order data,
- after every 2 newly received packets,
- when the oldest pending packet has waited `ack_delay_ms` (25 ms default),
- periodically every 200 ms,
- and on completion of the final chunk.

Duplicate packets trigger an ACK at most every 5 ms. ACK delay reported in
the header is subtracted from sender RTT samples.

## Congestion, loss, and timing defaults

| Constant | Default |
| --- | ---: |
| MTU | 1200 bytes |
| Chunk size | 65536 bytes |
| Initial cwnd | 10 packets |
| Initial RTO | 1 s |
| RTO range | 200 ms .. 60 s |
| ACK delay | 25 ms |
| Packet loss threshold | 3 packets |
| Flow-control window | 4 MiB |
| Session idle timeout | 30 s |
| Handshake attempts | 5 at 500 ms |
| Segment retransmission limit | 10 |
| Progress timeout | 30 s |
| Completion grace | 2 s |
| Maximum file size | 8 GiB |
| Maximum chunks | 100,000,000 |

Time-threshold loss uses
`loss_delay = max(srtt + min(4*rttvar, 60 s), max(9/8*srtt, 1 ms))`.
RTO follows Jacobson/Karels with exponential backoff on timeout; RTT samples
from retransmitted packets are ignored (Karn's algorithm).

# Design decisions

This document explains why ZenLink is shaped the way it is. It focuses on
trade-offs visible in the code and measurements; it is not a claim that these
choices are optimal.

## Build on UDP with a small custom reliability layer

TCP/QUIC libraries were excluded by the project constraints. A custom UDP
protocol makes sequencing, ACKs, loss detection, and congestion control
explicit and testable. The cost is that TCP has years of kernel and NIC
offload optimization: on loopback the baseline is roughly four times faster
than ZenLink in the measured runs.

## Explicit serialization and network byte order

All integers are written and parsed field by field as big-endian. No packed
struct is cast onto the wire, avoiding padding, alignment, and endianness
ambiguities. The 40-byte header, 12-byte ACK ranges, and 16-byte DATA header
are documented in `protocol-specification.md` and covered by unit tests.

## Separate packet numbers from chunk/segment indices

ACKs refer to the packet that carried bytes; file recovery refers to a
`(chunk, offset)` pair. A retransmission always gets a new packet number but
keeps the original chunk and offset. This avoids ambiguous ACKs after
retransmission and keeps Karn's algorithm straightforward.

## CRC32 plus end-to-end SHA-256

CRC32 on every datagram catches corruption before data enters the receive
buffer at very low cost. It is not cryptographic and is never treated as
proof of correctness. The final `.part` file is rehashed and compared with the
SHA-256 from HELLO before rename; a mismatch leaves the partial file for a
resume attempt.

## 1200-byte default datagram and at most 64 segments per chunk

1200 bytes is a conservative IPv4/IPv6 datagram size that avoids common path
MTU fragmentation. The DATA body is `mtu - 60` bytes, so every packet fits a
40-byte header, 16-byte DATA header, and 4-byte CRC32. Limiting a chunk to 64
segments lets a single 64-bit bitmap mark every segment and keeps the
selective-ACK state compact.

## NewReno-style AIMD, deliberately simplified

The controller implements slow start, additive increase, one reduction per
recovery period, and capped ssthresh/cwnd. Fast-recovery inflation is omitted
because it complicates reasoning without changing the core AIMD lesson.
Recovery exits when a packet sent at or after the loss point is acknowledged.

A known consequence appears in the mixed benchmark: delayed datagrams satisfy
the packet-count loss threshold, so cwnd is reduced repeatedly and throughput
falls to about 1.1 Mbit/s. Requiring a time-threshold confirmation as well
was tried and caused a long stall on the same path, so the original
packet-threshold behavior was kept. This is an honest limitation to address
in future work (e.g. RACK-style reordering detection), not a hidden knob.

## Receiver flow control is separate from congestion control

The receiver advertises capacity minus accepted-but-not-durable bytes. The
sender uses `min(cwnd, flow_window)`. Checkpoints reduce buffered bytes after
fsync, so a slow disk reduces the window without masquerading as network
congestion.

## Durable resume identity

The transfer ID hashes filename, size, chunk size, and file SHA-256, but not
MTU. A sender that changes MTU between attempts can still resume. The sidecar
is checksummed and atomically renamed so a crash during checkpointing leaves
either the previous valid bitmap or the new one, never a torn one.

## Connected UDP fast path and the BUSY limitation

After accepting a HELLO the receiver connects its UDP socket to the sender.
This improves throughput and gives kernel-level filtering. It also means a
second sender with a different source endpoint is filtered out before the
application can send BUSY. A short disconnect/reconnect admission window was
prototyped, but it stalled a lossy transfer; it was removed. BUSY is therefore
tested for a new session from the active peer, and the limitation is
documented in the architecture and progress notes.

## Userspace impairment on macOS, netem on Linux

macOS has no unprivileged equivalent of Linux `tc netem`. The local benchmark
runner sends real datagrams through a seeded Python relay that drops, delays,
duplicates, and optionally reorders them. Linux users can apply kernel-level
impairment with `scripts/netem.sh`; that script is shipped untested locally
because this workspace is macOS without root.

## TCP baseline scope

The TCP binaries exist only for comparison. They use the same payload and
report duration, throughput, and CPU in the same units. They are not a
general-purpose transfer protocol and do not implement ZenLink features such
as resume bitmaps or packet-level traces.

## No security claims

There is no encryption, authentication, or replay protection. The protocol
assumes a cooperative endpoint on a trusted network. CRC32 is corruption
detection; SHA-256 is transfer verification. Adding cryptography would be a
separate protocol version, not a patch to version 1.

# ZenLink architecture

## Component map

```
                    zenlink-send                     zenlink-recv
                    ────────────                     ────────────
 CLI args  -> SenderOptions                 CLI args -> ReceiverOptions
 FileReader (stream + SHA-256)              UdpSocket (connected fast path)
 FileMetadata + resume bitmap               FileMetadata validation
 SenderSession                              ReceiverSession
   handshake/state                            handshake/admission
   segmentation plan                          received-PN ranges
   retransmit queue                           per-chunk segment buffers
   LossDetector + RttEstimator                ReceiveWindow (flow control)
   NewReno congestion                         FileWriter + ResumeStore
   UdpSocket                                  Packet parser/serializer
        \__________________ UDP ___________________/
                         packet.cpp
                  explicit big-endian wire format
```

Shared code lives under `include/zenlink` and `src/`:

- `protocol/`: constants, packet serialization/validation, file metadata.
- `utils/`: byte order helpers, CRC32, clock, logger, JSON escaping.
- `crypto/`: libsodium SHA-256 wrapper and random bytes.
- `transfer/`: streaming file reader/writer, safe paths, resume store.
- `reliability/`: RTT estimator, loss detector, receive window.
- `congestion/`: NewReno AIMD controller.
- `transport/`: UDP socket wrapper and sender/receiver sessions.

`tcp_baseline` and the `zenlink-tcp-*` binaries share the same payload file and
print compatible timing/CPU fields, but are otherwise independent.

## Sender data flow

1. `open_and_hash()` opens the file as a regular file and computes SHA-256
   while recording its size. The size is checked again before transfer.
2. `connect_socket()` creates a non-blocking UDP socket and connects it to the
   receiver. Connected UDP gives a fast path and kernel peer filtering.
3. `handshake()` sends HELLO with metadata, waits for HELLO_ACK, applies the
   negotiated MTU/flow window, ingests any BITMAP, and waits for READY.
4. `init_plan()` divides the file into chunks and each chunk into at most 64
   segments. Durable bitmap chunks are marked complete immediately.
5. `transfer_data()` loops with a bounded poll timeout:
   - drain ACKs, mark segments/chunks complete, take RTT samples, update cwnd;
   - run time-threshold and RTO checks;
   - queue lost segments for retransmission;
   - send up to 64 new/retransmitted segments, limited by
     `min(cwnd, flow_window)` and the retransmission cap.
6. `wait_for_fin_ack()` sends FIN until acknowledged or handshake attempts are
   exhausted.

Every DATA packet gets a fresh packet number. The retransmission queue stores
`(chunk_index, segment)` so a lost datagram never changes the file location it
refers to.

## Receiver data flow

1. `prepare()` binds and exposes the ephemeral port for tests.
2. The listening loop accepts a HELLO, validates metadata, destination,
   sizes, MTU, and existing `.part` compatibility, then connects the socket
   to that peer.
3. It emits HELLO_ACK with the receiver MTU and a RESUME flag, sends BITMAP
   packets if durable chunks exist, and finishes with READY.
4. Incoming DATA packets are parsed, deduplicated by packet number, and their
   bytes are staged in a per-chunk buffer. When a chunk's 64-bit segment mask
   is complete, one `pwrite()` at the chunk offset makes it durable in
   `.part`.
5. ACK ranges are built from received packet numbers (highest 16 coalesced
   runs) and sent according to the ACK schedule.
6. Checkpointing runs every 2 s or 16 MiB of completed chunks: fsync the data
   file, atomically replace the sidecar, and reset the buffered-byte accounting
   used for flow control.
7. On FIN, the receiver fsyncs, rehashes `.part`, verifies SHA-256, atomically
   renames to the final filename, fsyncs the directory where supported,
   removes the sidecar, and replies FIN_ACK.

## Reliability model

- **Packet numbers vs file offsets:** ACKs and loss detection operate on
  packet numbers. Retransmission state operates on `(chunk, offset)`. This
  separation keeps ACK semantics simple while allowing retransmits to carry
  the original file location.
- **Selective ACK:** out-of-order reception is reported as ranges, so the
  sender only retransmits missing segments.
- **Loss:** three newer acknowledged packets declare a packet lost; a
  separate time threshold using SRTT and RTTVAR catches sparse losses. RTO on
  the oldest outstanding packet is the final fallback.
- **RTT/Karn:** only non-retransmitted packets that acknowledge new bytes give
  RTT samples; ACK delay is subtracted from the sample.
- **Congestion:** NewReno starts at 10 packets, slow-starts below ssthresh,
  then increases additively; loss sets `ssthresh = max(cwnd/2, 2*MSS)` and
  enters one recovery period.
- **Flow control:** the receiver advertises capacity minus buffered bytes.
  The sender caps in-flight bytes by the smaller of cwnd and that window.

## File safety

- Filenames are reduced to one sanitized component before use.
- `.part` is preallocated with `ftruncate` to avoid growth during the hot
  receive loop.
- The metadata sidecar is written to a temporary file, fsynced, and atomically
  renamed; a trailing SHA-256 detects torn or edited sidecars.
- A hash mismatch at FIN leaves both `.part` and its sidecar intact so a later
  transfer can resume.
- `--overwrite` is explicit; without it, an existing final or partial target
  is refused.

## Platform notes

- `UdpSocket` connects UDP to reduce per-datagram routing work. On macOS,
  `connect(AF_UNSPEC)` is unsupported, so `disconnectx()` is used when a
  connection must be dissolved.
- A connected socket filters datagrams from other endpoints. This improves
  performance but means a BUSY reply cannot be delivered to a second sender
  on a different source port in the current implementation.
- macOS has no unprivileged `tc netem`/`dnctl`; local impairment therefore
  uses a userspace UDP relay. Linux users can apply real kernel packet
  impairment with `scripts/netem.sh`.

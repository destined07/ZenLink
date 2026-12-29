/** Facts and copy taken from the ZenLink codebase, README and committed artifacts. */
export const COPY = {
  tagline: "Your files keep moving. Even when your network doesn't.",
  taglineA: "Your files keep moving.",
  taglineB: "Even when your network doesn't.",
  sub: "Reliable file transfer with recovery, resume and verified integrity.",
  repo: "github.com/destined07/ZenLink",
};

export const NUMBERS = {
  jobId: "3c350a069b26",
  file: "field-recordings-2026.bin",
  fileSize: "6.0 MiB",
  duration: "2.4 s",
  packets: 5568,
  packetsAcked: 5568,
  retransmissions: 0,
  lossEvents: 0,
  timeouts: 0,
  rtt: "1 ms",
  endpoint: "127.0.0.1:64,399",
  rows: 15,
  verifiedRows: 15,
  failures: 0,
  payload: "50.0 MiB",
  runs: 3,
  chunk: "64 KiB",
  mtu: "1200 B",
  seed: "20261129",
  csvHash: "c7b38212…ff0f6",
  events: 40,
};

export const FEATURES = [
  { title: "Selective ACK", body: "Only the missing chunks go again.", icon: "ack" },
  { title: "New Reno", body: "Congestion control with real loss detection.", icon: "wave" },
  { title: "Resumable .part", body: "A dropped connection isn't a restart.", icon: "resume" },
  { title: "SHA-256", body: "Delivered means the hashes match.", icon: "shield" },
  { title: "Bounded maps", body: "Chunk state that never runs away.", icon: "grid" },
  { title: "NDJSON traces", body: "Every event the engine wrote down.", icon: "trace" },
] as const;

export const ECOSYSTEM = [
  { label: "C++17 UDP engine", note: "framed packets · CRC" },
  { label: "FastAPI control plane", note: "loopback only" },
  { label: "React + TypeScript", note: "live telemetry UI" },
  { label: "NDJSON traces", note: "bounded on disk" },
  { label: "Benchmark lab", note: "fixed configuration" },
  { label: "SHA-256 verifier", note: "byte-for-byte" },
];

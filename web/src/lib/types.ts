export type Json = Record<string, unknown>;

export interface TransferSummary {
  id: string;
  status: string;
  protocol: "zenlink" | "tcp";
  filename: string;
  file_size: number;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  error: string;
  event_count: number;
  direction: "send";
  destination_host: string;
  destination_port: number | null;
  managed_receiver: boolean;
  progress_percent: number;
  bytes_transferred: number;
  throughput_mbps: number;
  verification: "pending" | "verified" | "failed" | "unavailable";
  result: Json | null;
}

export interface ReceiverSummary {
  id: string;
  status: string;
  protocol: "zenlink";
  requested_port: number;
  bound_port: number | null;
  output_dir: string;
  filename: string | null;
  file_size: number;
  progress_percent: number;
  bytes_transferred: number;
  engine_verified: boolean | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  error: string;
  event_count: number;
  result: Json | null;
}

export interface JobSummary {
  id: string;
  status: string;
  kind: string;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  error: string;
  event_count: number;
  result: Json | null;
}

export interface TransferOptions {
  protocol: "zenlink" | "tcp";
  chunk_size: number;
  mtu: number;
  flow_window: number;
  timeout_ms: number;
  stats_interval_ms: number;
  overwrite: boolean;
  trace: boolean;
  destination_host: string;
  destination_port: number | null;
  managed_receiver: boolean;
}

export interface ReceiverOptions {
  port: number;
  protocol: "zenlink";
  flow_window: number;
  idle_timeout_ms: number;
  stats_interval_ms: number;
  trace: boolean;
  overwrite: boolean;
}

export interface ClientConfig {
  api_token: string;
  max_upload_bytes: number;
  default_stats_interval_ms: number;
  bind: string;
  port: number;
  engine_available: boolean;
  defaults: TransferOptions;
  receiver_defaults: ReceiverOptions;
}

export interface BenchmarkOptions {
  size_bytes: number;
  runs: number;
  chunk_size_bytes: number;
  mtu_bytes: number;
  seed: number;
  timeout_seconds: number;
  scenarios: string;
  protocols: string;
}

export interface BenchmarkSnapshot {
  meta: {
    generatedAt?: string;
    sourceCsv?: string;
    sourceSha256?: string;
    rows?: number;
    fileSize?: number;
    chunkSize?: number;
    mtu?: number;
    verifiedRows?: number;
    scenarios?: Record<string, Json>;
    [key: string]: unknown;
  };
  rows: Json[];
  summary: Json[];
}

export interface TraceSummary {
  name: string;
  size_bytes: number;
  modified_at: number;
}

export interface ProtocolData {
  version: number;
  magic: string;
  byte_order: string;
  packet: {
    layout: Array<{ offset: number | null; size: number | string; name: string }>;
    header_fields: Array<{
      offset: number;
      size: number;
      name: string;
      value: string;
    }>;
    packet_types: Array<{ value: number; name: string; payload: string }>;
    integrity: string;
  };
  state_machine: Array<{ from: string; to: string; trigger: string }>;
  mechanisms: Array<{ name: string; summary: string; detail: string }>;
  defaults: Record<string, number>;
  limitations: string[];
}

export const DEFAULT_TRANSFER_OPTIONS: TransferOptions = {
  protocol: "zenlink",
  chunk_size: 65536,
  mtu: 1200,
  flow_window: 4 * 1024 * 1024,
  timeout_ms: 30000,
  stats_interval_ms: 250,
  overwrite: false,
  trace: true,
  destination_host: "127.0.0.1",
  destination_port: null,
  managed_receiver: true,
};

export const DEFAULT_RECEIVER_OPTIONS: ReceiverOptions = {
  port: 19000,
  protocol: "zenlink",
  flow_window: 4 * 1024 * 1024,
  idle_timeout_ms: 30000,
  stats_interval_ms: 250,
  trace: true,
  overwrite: false,
};

export const DEFAULT_BENCHMARK_OPTIONS: BenchmarkOptions = {
  size_bytes: 50 * 1024 * 1024,
  runs: 3,
  chunk_size_bytes: 65536,
  mtu_bytes: 1200,
  seed: 20261129,
  timeout_seconds: 120,
  scenarios: "loopback,loss1,delay20,mixed",
  protocols: "zenlink,tcp",
};

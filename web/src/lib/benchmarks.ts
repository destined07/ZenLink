import type { BenchmarkSnapshot } from "./types";

/** Shape of one entry in benchmarks.json `summary` after normalisation. */
export interface SummaryRow {
  protocol: string;
  scenario: string;
  runs: number;
  verified: boolean;
  senderMbps: { mean: number; min: number; max: number };
  retransmissions?: { mean: number | null };
  rttMs?: { mean: number | null };
  durationMs?: { mean: number; min: number; max: number };
}

export const SCENARIO_META: Record<string, { name: string; path: string }> = {
  loopback: { name: "Loopback", path: "Direct to 127.0.0.1" },
  loss1: { name: "1% loss", path: "Local UDP relay dropping 1 in 100" },
  delay20: { name: "+20 ms delay", path: "Local UDP relay, 20 ms one-way" },
  mixed: { name: "Mixed", path: "1% loss, 10 ms delay, 2 ms jitter, 0.5% dupes" },
};

export function summaryRows(snapshot: BenchmarkSnapshot | null): SummaryRow[] {
  if (!snapshot) return [];
  return (snapshot.summary as unknown as SummaryRow[]).filter(
    (row) => row && typeof row.protocol === "string" && typeof row.scenario === "string" && row.senderMbps,
  );
}

export function findSummary(snapshot: BenchmarkSnapshot | null, protocol: string, scenario: string): SummaryRow | null {
  return summaryRows(snapshot).find((row) => row.protocol === protocol && row.scenario === scenario) ?? null;
}

export function formatMbps(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value >= 100) return `${Math.round(value).toLocaleString("en-US")}`;
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

export function bytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KiB", "MiB", "GiB"];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const scaled = value / 1024 ** exponent;
  return `${scaled.toFixed(scaled >= 100 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

export function rate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 Mbit/s";
  return `${value.toFixed(value >= 100 ? 0 : 1)} Mbit/s`;
}

export function percent(value: number): string {
  return `${Math.max(0, Math.min(100, value)).toFixed(1)}%`;
}

export function timestamp(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const date = typeof value === "number" ? new Date(value * 1000) : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export function duration(started: string | null | undefined, ended: string | null | undefined): string {
  if (!started || !ended) return "—";
  const ms = new Date(ended).getTime() - new Date(started).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60000)} m ${Math.round((ms % 60000) / 1000)} s`;
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    queued: "Queued",
    starting: "Starting",
    listening: "Listening",
    receiving: "Receiving",
    running: "Running",
    succeeded: "Completed",
    completed: "Completed",
    failed: "Failed",
    cancelled: "Cancelled",
    stopped: "Stopped",
    pending: "Pending",
  };
  return labels[status] ?? status;
}

export function rangesToSet(ranges: unknown, limit = 2000): Set<number> {
  if (!Array.isArray(ranges)) return new Set();
  const result = new Set<number>();
  for (const range of ranges) {
    if (!Array.isArray(range) || range.length !== 2) continue;
    const [start, end] = range;
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    for (let i = Math.max(0, start); i <= Math.min(end, start + limit); i += 1) {
      result.add(i);
      if (result.size >= limit) return result;
    }
  }
  return result;
}

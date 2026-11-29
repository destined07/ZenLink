import type {
  BenchmarkOptions,
  BenchmarkSnapshot,
  ClientConfig,
  JobSummary,
  Json,
  ProtocolData,
  ReceiverOptions,
  ReceiverSummary,
  TraceSummary,
  TransferOptions,
  TransferSummary,
} from "./types";

declare global {
  interface Window {
    __ZENLINK_API_TOKEN__?: string;
  }
}

const token =
  window.__ZENLINK_API_TOKEN__ && window.__ZENLINK_API_TOKEN__ !== "__ZENLINK_API_TOKEN__"
    ? window.__ZENLINK_API_TOKEN__
    : "";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

function withToken(path: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return token ? `${path}${separator}token=${encodeURIComponent(token)}` : path;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(withToken(path), {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const body = (await response.json()) as { detail?: string };
      detail = body.detail ?? detail;
    } catch {
      // Keep the HTTP status text when the error body is not JSON.
    }
    throw new ApiError(detail, response.status);
  }
  return response.json() as Promise<T>;
}

export const api = {
  hasToken: () => Boolean(token),
  health: () => request<Json>("/api/health"),
  config: () => request<ClientConfig>("/api/config"),
  protocol: () => request<ProtocolData>("/api/protocol"),
  uploads: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<Json>("/api/uploads", { method: "POST", body: form });
  },
  uploadWithProgress: (file: File, onProgress: (fraction: number) => void) =>
    new Promise<Json>((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", withToken("/api/uploads"));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total);
      };
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          let detail = xhr.statusText;
          try { detail = (JSON.parse(xhr.responseText) as { detail?: string }).detail ?? detail; } catch { /* keep status text */ }
          reject(new ApiError(detail, xhr.status));
          return;
        }
        try { resolve(JSON.parse(xhr.responseText) as Json); }
        catch { reject(new Error("Upload response was not valid JSON")); }
      };
      xhr.onerror = () => reject(new Error("Upload failed"));
      xhr.send(form);
    }),
  transfers: () => request<TransferSummary[]>("/api/transfers"),
  transfer: (id: string) => request<TransferSummary>(`/api/transfers/${id}`),
  createTransfer: (uploadId: string, options: TransferOptions, filename?: string) => {
    const form = new FormData();
    form.append("upload_id", uploadId);
    form.append("options_json", JSON.stringify(options));
    if (filename) form.append("filename", filename);
    return request<TransferSummary>("/api/transfers", { method: "POST", body: form });
  },
  cancelTransfer: (id: string) =>
    request<Json>(`/api/transfers/${id}`, { method: "DELETE" }),
  transferEventsUrl: (id: string) => withToken(`/api/transfers/${id}/events`),
  downloadTransfer: (id: string) => withToken(`/api/transfers/${id}/download`),
  receivers: () => request<ReceiverSummary[]>("/api/receivers"),
  receiver: (id: string) => request<ReceiverSummary>(`/api/receivers/${id}`),
  createReceiver: (options: ReceiverOptions) =>
    request<ReceiverSummary>("/api/receivers", {
      method: "POST",
      body: JSON.stringify(options),
    }),
  stopReceiver: (id: string) =>
    request<Json>(`/api/receivers/${id}`, { method: "DELETE" }),
  receiverEventsUrl: (id: string) => withToken(`/api/receivers/${id}/events`),
  downloadReceiverFile: (id: string, name?: string) =>
    withToken(`/api/receivers/${id}/download${name ? `?name=${encodeURIComponent(name)}` : ""}`),
  traces: () => request<TraceSummary[]>("/api/traces"),
  trace: (name: string, limit = 500) =>
    request<{ name: string; events: Json[]; truncated: boolean }>(
      `/api/traces/${encodeURIComponent(name)}?limit=${limit}`,
    ),
  benchmarkData: () => request<BenchmarkSnapshot>("/api/benchmarks/data"),
  benchmarks: () => request<JobSummary[]>("/api/benchmarks"),
  createBenchmark: (options: BenchmarkOptions) =>
    request<JobSummary>("/api/benchmarks", {
      method: "POST",
      body: JSON.stringify(options),
    }),
  cancelBenchmark: (id: string) =>
    request<Json>(`/api/benchmarks/${id}`, { method: "DELETE" }),
  benchmarkEventsUrl: (id: string) => withToken(`/api/benchmarks/${id}/events`),
};

export interface EventStreamHandle {
  close: () => void;
}

export function streamEvents(
  url: string,
  onEvent: (event: Json) => void,
  onError: (message: string) => void,
): EventStreamHandle {
  const source = new EventSource(url);
  source.onmessage = (message) => {
    try {
      onEvent(JSON.parse(message.data) as Json);
    } catch {
      onError("Received a malformed event");
    }
  };
  source.onerror = () => onError("Event stream disconnected; retrying automatically");
  return { close: () => source.close() };
}

export function number(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

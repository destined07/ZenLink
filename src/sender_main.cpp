#include <cinttypes>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>

#include "zenlink/transport/sender_session.hpp"
#include "zenlink/utils/cancel.hpp"
#include "zenlink/utils/json.hpp"
#include "zenlink/utils/ndjson.hpp"
#include "zenlink/utils/numbers.hpp"

namespace {

using zenlink::parse_u64;

void usage() {
  std::fprintf(stderr,
               "zenlink-send - reliable file transfer over UDP\n\n"
               "Usage:\n"
               "  zenlink-send --host HOST --port PORT --file PATH [options]\n\n"
               "Options:\n"
               "  --host HOST            Receiver hostname or IP (required)\n"
               "  --port PORT            Receiver UDP port (required)\n"
               "  --file PATH            File to send (required)\n"
               "  --chunk-size BYTES     Logical chunk size (default 65536)\n"
               "  --mtu BYTES            Datagram size including headers (default 1200)\n"
               "  --timeout-ms MS        Abort after this long without progress (default 30000)\n"
               "  --handshake-attempts N Handshake retries (default 5)\n"
               "  --max-bytes N          Test hook: stop after N acknowledged bytes\n"
               "  --trace PATH           Write JSONL packet/transport events\n"
               "  --progress-ndjson      Stream progress/chunkmap/result events\n"
               "  --stats-interval-ms N  NDJSON event interval (default 250; 0 disables)\n"
               "  --json                 Print a single JSON result on stdout\n"
               "  --quiet                Suppress progress and info messages\n"
               "  --help                 Show this help\n\n"
               "NDJSON events go to stdout, logs to stderr. With --json, the final\n"
               "JSON remains the last stdout line and NDJSON events go to stderr.\n");
}

std::string result_fields(const zenlink::TransferResult& result) {
  std::ostringstream os;
  const auto& s = result.stats;
  os << "\"file_size\":" << zenlink::json_uint(s.file_size)
     << ",\"bytes\":" << zenlink::json_uint(s.bytes_transferred)
     << ",\"bytes_resumed\":" << zenlink::json_uint(s.bytes_resumed)
     << ",\"duration_ms\":" << zenlink::json_uint(s.duration_ms)
     << ",\"throughput_mbps\":" << zenlink::json_double(s.throughput_mbps)
     << ",\"packets_sent\":" << zenlink::json_uint(s.packets_sent)
     << ",\"packets_acked\":" << zenlink::json_uint(s.packets_acked)
     << ",\"retransmissions\":" << zenlink::json_uint(s.retransmissions)
     << ",\"loss_events\":" << zenlink::json_uint(s.loss_events)
     << ",\"timeouts\":" << zenlink::json_uint(s.timeouts)
     << ",\"rtt_ms\":" << zenlink::json_uint(s.rtt_ms)
     << ",\"cwnd_bytes\":" << zenlink::json_uint(s.cwnd_bytes)
     << ",\"cpu_user_ms\":" << zenlink::json_uint(s.cpu_user_ms)
     << ",\"cpu_sys_ms\":" << zenlink::json_uint(s.cpu_sys_ms);
  return os.str();
}

}  // namespace

int main(int argc, char** argv) {
  zenlink::SenderOptions options;
  bool json = false;

  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    auto value = [&](const char* name) -> const char* {
      if (i + 1 >= argc) {
        std::fprintf(stderr, "missing value for %s\n", name);
        std::exit(2);
      }
      return argv[++i];
    };
    if (arg == "--help" || arg == "-h") {
      usage();
      return 0;
    } else if (arg == "--host") {
      options.host = value("--host");
    } else if (arg == "--port") {
      uint64_t v = 0;
      if (!parse_u64(value("--port"), &v) || v == 0 || v > 65535) {
        std::fprintf(stderr, "invalid --port\n");
        return 2;
      }
      options.port = static_cast<uint16_t>(v);
    } else if (arg == "--file") {
      options.file = value("--file");
    } else if (arg == "--chunk-size") {
      uint64_t v = 0;
      if (!parse_u64(value("--chunk-size"), &v) || v > 0xFFFFFFFFULL) {
        std::fprintf(stderr, "invalid --chunk-size\n");
        return 2;
      }
      options.chunk_size = static_cast<uint32_t>(v);
    } else if (arg == "--mtu") {
      uint64_t v = 0;
      if (!parse_u64(value("--mtu"), &v) || v > 65535) {
        std::fprintf(stderr, "invalid --mtu\n");
        return 2;
      }
      options.mtu = static_cast<uint16_t>(v);
    } else if (arg == "--timeout-ms") {
      if (!parse_u64(value("--timeout-ms"), &options.progress_timeout_ms)) {
        std::fprintf(stderr, "invalid --timeout-ms\n");
        return 2;
      }
    } else if (arg == "--handshake-attempts") {
      if (!parse_u64(value("--handshake-attempts"), &options.handshake_attempts) ||
          options.handshake_attempts == 0) {
        std::fprintf(stderr, "invalid --handshake-attempts\n");
        return 2;
      }
    } else if (arg == "--max-bytes") {
      if (!parse_u64(value("--max-bytes"), &options.max_bytes)) {
        std::fprintf(stderr, "invalid --max-bytes\n");
        return 2;
      }
    } else if (arg == "--trace") {
      options.trace_path = value("--trace");
    } else if (arg == "--progress-ndjson") {
      options.progress_ndjson = true;
    } else if (arg == "--stats-interval-ms") {
      if (!parse_u64(value("--stats-interval-ms"), &options.stats_interval_ms)) {
        std::fprintf(stderr, "invalid --stats-interval-ms\n");
        return 2;
      }
    } else if (arg == "--json") {
      json = true;
    } else if (arg == "--quiet") {
      options.quiet = true;
    } else {
      std::fprintf(stderr, "unknown option: %s\n", arg.c_str());
      usage();
      return 2;
    }
  }

  if (options.host.empty() || options.port == 0 || options.file.empty()) {
    std::fprintf(stderr, "--host, --port and --file are required\n\n");
    usage();
    return 2;
  }
  if (json) options.quiet = true;
  options.log_level = options.quiet ? zenlink::LogLevel::Error
                                    : zenlink::LogLevel::Info;
  std::ostream* ndjson_stream = &std::cout;
  if (json) ndjson_stream = &std::cerr;
  options.ndjson_stream = ndjson_stream;

  try {
    zenlink::clear_cancel_request();
    zenlink::install_cancel_handlers();
    zenlink::Logger logger(options.log_level, options.quiet, options.trace_path);
    zenlink::SenderSession session(options, logger);
    const zenlink::TransferResult result = session.run();

    if (json) {
      std::printf(
          "{\"protocol\":\"zenlink\",\"role\":\"sender\",\"status\":\"%s\","
          "\"file_size\":%" PRIu64 ",\"bytes\":%" PRIu64 ","
          "\"bytes_resumed\":%" PRIu64 ",\"duration_ms\":%" PRIu64 ","
          "\"throughput_mbps\":%.6f,\"packets_sent\":%" PRIu64 ","
          "\"packets_acked\":%" PRIu64 ",\"retransmissions\":%" PRIu64 ","
          "\"loss_events\":%" PRIu64 ",\"timeouts\":%" PRIu64 ","
          "\"rtt_ms\":%" PRIu64 ",\"cwnd_bytes\":%" PRIu64 ","
          "\"cpu_user_ms\":%" PRIu64 ",\"cpu_sys_ms\":%" PRIu64 ","
          "\"error\":\"%s\"}\n",
          result.ok ? "ok" : "error", result.stats.file_size,
          result.stats.bytes_transferred, result.stats.bytes_resumed,
          result.stats.duration_ms, result.stats.throughput_mbps,
          result.stats.packets_sent, result.stats.packets_acked,
          result.stats.retransmissions, result.stats.loss_events,
          result.stats.timeouts, result.stats.rtt_ms, result.stats.cwnd_bytes,
          result.stats.cpu_user_ms, result.stats.cpu_sys_ms,
          zenlink::json_escape(result.error).c_str());
    } else if (options.progress_ndjson) {
      zenlink::emit_ndjson(
          *ndjson_stream,
          zenlink::json_result("sender", result.ok, result.error,
                               result_fields(result)));
    } else if (result.ok) {
      std::printf(
          "OK %" PRIu64 " bytes in %" PRIu64 " ms (%.2f Mbps), "
          "retransmissions=%" PRIu64 ", rtt=%" PRIu64 " ms\n",
          result.stats.bytes_transferred, result.stats.duration_ms,
          result.stats.throughput_mbps, result.stats.retransmissions,
          result.stats.rtt_ms);
    } else {
      std::fprintf(stderr, "FAILED: %s\n", result.error.c_str());
    }
    return result.ok ? 0 : 1;
  } catch (const std::exception& e) {
    std::fprintf(stderr, "fatal: %s\n", e.what());
    return 1;
  }
}

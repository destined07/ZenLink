#include <cinttypes>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <sstream>
#include <string>

#include "zenlink/transport/receiver_session.hpp"
#include "zenlink/utils/cancel.hpp"
#include "zenlink/utils/json.hpp"
#include "zenlink/utils/ndjson.hpp"
#include "zenlink/utils/numbers.hpp"

namespace {

using zenlink::parse_u64;

void usage() {
  std::fprintf(stderr,
               "zenlink-recv - reliable file transfer over UDP\n\n"
               "Usage:\n"
               "  zenlink-recv --port PORT --output DIR [options]\n\n"
               "Options:\n"
               "  --port PORT             UDP port to listen on (required; 0 = ephemeral)\n"
               "  --bind ADDR             Bind address (default 0.0.0.0)\n"
               "  --output DIR            Directory for received files (default ./received)\n"
               "  --mtu BYTES             Maximum datagram size (default 1200)\n"
               "  --max-file-size BYTES   Reject larger transfers (default 8 GiB)\n"
               "  --flow-window BYTES     Receiver flow-control window (default 4 MiB)\n"
               "  --idle-timeout-ms MS    Session/initial idle timeout (default 30000)\n"
               "  --ack-delay-ms MS       Maximum ACK delay (default 25)\n"
               "  --overwrite             Replace existing files/partials\n"
               "  --trace PATH            Write JSONL packet/transport events\n"
               "  --progress-ndjson       Stream progress/chunkmap/result events\n"
               "  --stats-interval-ms N   NDJSON event interval (default 250; 0 disables)\n"
               "  --json                  Print a single JSON result on stdout\n"
               "  --quiet                 Suppress info messages\n"
               "  --help                  Show this help\n\n"
               "NDJSON events go to stdout, logs to stderr. With --json, the final\n"
               "JSON remains the last stdout line and NDJSON events go to stderr.\n");
}

std::string result_fields(const zenlink::ReceiverResult& result) {
  std::ostringstream os;
  const auto& s = result.stats;
  os << "\"file_size\":" << zenlink::json_uint(s.file_size)
     << ",\"bytes\":" << zenlink::json_uint(s.bytes_transferred)
     << ",\"bytes_resumed\":" << zenlink::json_uint(s.bytes_resumed)
     << ",\"chunks_resumed\":" << zenlink::json_uint(s.chunks_resumed)
     << ",\"duration_ms\":" << zenlink::json_uint(s.duration_ms)
     << ",\"throughput_mbps\":" << zenlink::json_double(s.throughput_mbps)
     << ",\"packets_received\":" << zenlink::json_uint(s.packets_received)
     << ",\"duplicates\":" << zenlink::json_uint(s.duplicates)
     << ",\"acks_sent\":" << zenlink::json_uint(s.acks_sent)
     << ",\"cpu_user_ms\":" << zenlink::json_uint(s.cpu_user_ms)
     << ",\"cpu_sys_ms\":" << zenlink::json_uint(s.cpu_sys_ms)
     << ",\"bound_port\":" << zenlink::json_uint(result.bound_port);
  return os.str();
}

}  // namespace

int main(int argc, char** argv) {
  zenlink::ReceiverOptions options;
  options.output_dir = "./received";
  bool json = false;
  bool port_set = false;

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
    } else if (arg == "--port") {
      uint64_t v = 0;
      if (!parse_u64(value("--port"), &v) || v > 65535) {
        std::fprintf(stderr, "invalid --port\n");
        return 2;
      }
      options.port = static_cast<uint16_t>(v);
      port_set = true;
    } else if (arg == "--bind") {
      options.bind_address = value("--bind");
    } else if (arg == "--output") {
      options.output_dir = value("--output");
    } else if (arg == "--mtu") {
      uint64_t v = 0;
      if (!parse_u64(value("--mtu"), &v) || v > 65535) {
        std::fprintf(stderr, "invalid --mtu\n");
        return 2;
      }
      options.mtu = static_cast<uint16_t>(v);
    } else if (arg == "--max-file-size") {
      if (!parse_u64(value("--max-file-size"), &options.max_file_size)) {
        std::fprintf(stderr, "invalid --max-file-size\n");
        return 2;
      }
    } else if (arg == "--flow-window") {
      if (!parse_u64(value("--flow-window"), &options.flow_window)) {
        std::fprintf(stderr, "invalid --flow-window\n");
        return 2;
      }
    } else if (arg == "--idle-timeout-ms") {
      if (!parse_u64(value("--idle-timeout-ms"), &options.idle_timeout_ms)) {
        std::fprintf(stderr, "invalid --idle-timeout-ms\n");
        return 2;
      }
    } else if (arg == "--ack-delay-ms") {
      if (!parse_u64(value("--ack-delay-ms"), &options.ack_delay_ms)) {
        std::fprintf(stderr, "invalid --ack-delay-ms\n");
        return 2;
      }
    } else if (arg == "--overwrite") {
      options.overwrite = true;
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

  if (!port_set) {
    std::fprintf(stderr, "--port is required\n\n");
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
    zenlink::ReceiverSession session(options, logger);
    const zenlink::ReceiverResult result = session.run();

    if (json) {
      std::printf(
          "{\"protocol\":\"zenlink\",\"role\":\"receiver\",\"status\":\"%s\","
          "\"file_size\":%" PRIu64 ",\"bytes\":%" PRIu64 ","
          "\"bytes_resumed\":%" PRIu64 ",\"chunks_resumed\":%" PRIu64 ","
          "\"duration_ms\":%" PRIu64 ",\"throughput_mbps\":%.6f,"
          "\"packets_received\":%" PRIu64 ",\"duplicates\":%" PRIu64 ","
          "\"acks_sent\":%" PRIu64 ",\"cpu_user_ms\":%" PRIu64 ","
          "\"cpu_sys_ms\":%" PRIu64 ",\"bound_port\":%u,\"error\":\"%s\"}\n",
          result.ok ? "ok" : "error", result.stats.file_size,
          result.stats.bytes_transferred, result.stats.bytes_resumed,
          result.stats.chunks_resumed, result.stats.duration_ms,
          result.stats.throughput_mbps, result.stats.packets_received,
          result.stats.duplicates, result.stats.acks_sent,
          result.stats.cpu_user_ms, result.stats.cpu_sys_ms,
          static_cast<unsigned>(result.bound_port),
          zenlink::json_escape(result.error).c_str());
    } else if (options.progress_ndjson) {
      zenlink::emit_ndjson(
          *ndjson_stream,
          zenlink::json_result("receiver", result.ok, result.error,
                               result_fields(result)));
    } else if (result.ok) {
      std::printf("OK received %" PRIu64 " bytes in %" PRIu64 " ms (%.2f Mbps)\n",
                  result.stats.bytes_transferred, result.stats.duration_ms,
                  result.stats.throughput_mbps);
    } else {
      std::fprintf(stderr, "FAILED: %s\n", result.error.c_str());
    }
    return result.ok ? 0 : 1;
  } catch (const std::exception& e) {
    std::fprintf(stderr, "fatal: %s\n", e.what());
    return 1;
  }
}

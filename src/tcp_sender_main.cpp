#include <arpa/inet.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <cerrno>
#include <cinttypes>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transfer/tcp_baseline.hpp"
#include "zenlink/utils/clock.hpp"
#include "zenlink/utils/cpu.hpp"
#include "zenlink/utils/json.hpp"
#include "zenlink/utils/numbers.hpp"
#include "zenlink/utils/sha256.hpp"

namespace {

using zenlink::parse_u64;

void usage() {
  std::fprintf(stderr,
               "zenlink-tcp-send - TCP baseline sender\n\n"
               "Usage:\n"
               "  zenlink-tcp-send --host HOST --port PORT --file PATH [--json] [--quiet]\n");
}

bool send_all(int fd, const void* data, size_t len) {
  const auto* p = static_cast<const uint8_t*>(data);
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::send(fd, p + done, len - done, 0);
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (n == 0) return false;
    done += static_cast<size_t>(n);
  }
  return true;
}

bool recv_all(int fd, void* data, size_t len) {
  auto* p = static_cast<uint8_t*>(data);
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::recv(fd, p + done, len - done, 0);
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (n == 0) return false;
    done += static_cast<size_t>(n);
  }
  return true;
}

}  // namespace

int main(int argc, char** argv) {
  std::string host;
  uint16_t port = 0;
  std::string file;
  bool json = false;
  bool quiet = false;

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
      host = value("--host");
    } else if (arg == "--port") {
      uint64_t v = 0;
      if (!parse_u64(value("--port"), &v) || v == 0 || v > 65535) return 2;
      port = static_cast<uint16_t>(v);
    } else if (arg == "--file") {
      file = value("--file");
    } else if (arg == "--json") {
      json = true;
    } else if (arg == "--quiet") {
      quiet = true;
    } else {
      std::fprintf(stderr, "unknown option: %s\n", arg.c_str());
      usage();
      return 2;
    }
  }
  if (host.empty() || port == 0 || file.empty()) {
    usage();
    return 2;
  }
  if (json) quiet = true;
  (void)quiet;

  zenlink::TcpStats stats;
  const zenlink::CpuTimes cpu_start = zenlink::process_cpu_times();

  zenlink::FileMetadata metadata;
  std::string error;
  if (!zenlink::build_file_metadata(file, zenlink::kDefaultChunkSize,
                                    zenlink::kDefaultMtu, &metadata, &error)) {
    stats.error = error;
  }

  int fd = -1;
  if (stats.error.empty()) {
    addrinfo hints{};
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;
    hints.ai_protocol = IPPROTO_TCP;
    addrinfo* result = nullptr;
    const std::string service = std::to_string(port);
    const int rc = ::getaddrinfo(host.c_str(), service.c_str(), &hints, &result);
    if (rc != 0) {
      stats.error = "cannot resolve host: " + std::string(gai_strerror(rc));
    } else {
      for (addrinfo* ai = result; ai; ai = ai->ai_next) {
        fd = ::socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
        if (fd < 0) continue;
        if (::connect(fd, ai->ai_addr, ai->ai_addrlen) == 0) break;
        ::close(fd);
        fd = -1;
      }
      ::freeaddrinfo(result);
      if (fd < 0) stats.error = "cannot connect to receiver";
    }
  }

  if (fd >= 0) {
    int buf = 4 * 1024 * 1024;
    ::setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &buf, sizeof(buf));
    int one = 1;
    ::setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
    struct timeval tv {};
    tv.tv_sec = 30;
    ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));

    zenlink::TcpHeader header;
    header.filename = zenlink::sanitize_filename(file);
    header.file_size = metadata.file_size;
    header.sha256 = metadata.sha256;

    const uint64_t start = zenlink::SteadyClock().now_us();
    const std::vector<uint8_t> wire_header = header.serialize();
    bool ok = send_all(fd, wire_header.data(), wire_header.size());

    FILE* input = ok ? std::fopen(file.c_str(), "rb") : nullptr;
    if (!input) ok = false;
    std::vector<uint8_t> buffer(1U << 20);
    uint64_t sent = 0;
    while (ok && sent < metadata.file_size) {
      const size_t want = static_cast<size_t>(
          std::min<uint64_t>(buffer.size(), metadata.file_size - sent));
      const size_t n = std::fread(buffer.data(), 1, want, input);
      if (n == 0) {
        ok = false;
        break;
      }
      if (!send_all(fd, buffer.data(), n)) {
        ok = false;
        break;
      }
      sent += n;
    }
    if (input) std::fclose(input);
    if (ok && ::shutdown(fd, SHUT_WR) != 0) ok = false;

    uint8_t status = 1;
    if (ok) {
      if (!recv_all(fd, &status, 1)) ok = false;
    }
    const uint64_t end = zenlink::SteadyClock().now_us();
    ::close(fd);

    stats.ok = ok && status == 0;
    if (!stats.ok && stats.error.empty()) {
      stats.error = status == 1 ? "receiver verification failed"
                                : "TCP transfer failed";
    }
    stats.file_size = metadata.file_size;
    stats.bytes_transferred = sent;
    stats.duration_ms = (end - start) / 1000;
    stats.throughput_mbps = end > start
                                ? static_cast<double>(sent) * 8.0 /
                                      static_cast<double>(end - start)
                                : 0.0;
  }

  const zenlink::CpuTimes cpu_end = zenlink::process_cpu_times();
  stats.cpu_user_ms = cpu_end.user_ms - cpu_start.user_ms;
  stats.cpu_sys_ms = cpu_end.sys_ms - cpu_start.sys_ms;

  if (json) {
    std::printf(
        "{\"protocol\":\"tcp\",\"role\":\"sender\",\"status\":\"%s\","
        "\"file_size\":%" PRIu64 ",\"bytes\":%" PRIu64 ","
        "\"duration_ms\":%" PRIu64 ",\"throughput_mbps\":%.6f,"
        "\"cpu_user_ms\":%" PRIu64 ",\"cpu_sys_ms\":%" PRIu64 ","
        "\"error\":\"%s\"}\n",
        stats.ok ? "ok" : "error", stats.file_size, stats.bytes_transferred,
        stats.duration_ms, stats.throughput_mbps, stats.cpu_user_ms,
        stats.cpu_sys_ms, zenlink::json_escape(stats.error).c_str());
  } else if (stats.ok) {
    std::printf("OK %" PRIu64 " bytes in %" PRIu64 " ms (%.2f Mbps)\n",
                stats.bytes_transferred, stats.duration_ms,
                stats.throughput_mbps);
  } else {
    std::fprintf(stderr, "FAILED: %s\n", stats.error.c_str());
  }
  return stats.ok ? 0 : 1;
}

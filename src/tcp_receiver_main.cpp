#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <cinttypes>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <string>
#include <vector>

#include "zenlink/transfer/file_io.hpp"
#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transfer/tcp_baseline.hpp"
#include "zenlink/utils/bytes.hpp"
#include "zenlink/utils/clock.hpp"
#include "zenlink/utils/cpu.hpp"
#include "zenlink/utils/json.hpp"
#include "zenlink/utils/numbers.hpp"
#include "zenlink/utils/sha256.hpp"

namespace {

using zenlink::parse_u64;

void usage() {
  std::fprintf(stderr,
               "zenlink-tcp-recv - TCP baseline receiver\n\n"
               "Usage:\n"
               "  zenlink-tcp-recv --port PORT --output DIR [--bind ADDRESS] [--json] [--quiet]\n"
               "\n"
               "  --bind ADDRESS          Local address to listen on (default: 0.0.0.0)\n");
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

bool send_status(int fd, uint8_t status) {
  for (;;) {
    const ssize_t n = ::send(fd, &status, 1, 0);
    if (n == 1) return true;
    if (n < 0 && errno == EINTR) continue;
    return false;
  }
}

}  // namespace

int main(int argc, char** argv) {
  uint16_t port = 0;
  bool port_set = false;
  std::string output = "./received";
  std::string bind_address = "0.0.0.0";
  uint64_t max_file_size = zenlink::kDefaultMaxFileSize;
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
    } else if (arg == "--port") {
      uint64_t v = 0;
      if (!parse_u64(value("--port"), &v) || v > 65535) return 2;
      port = static_cast<uint16_t>(v);
      port_set = true;
    } else if (arg == "--output") {
      output = value("--output");
    } else if (arg == "--bind") {
      bind_address = value("--bind");
    } else if (arg == "--max-file-size") {
      if (!parse_u64(value("--max-file-size"), &max_file_size)) return 2;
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
  if (!port_set) {
    usage();
    return 2;
  }
  if (json) quiet = true;
  (void)quiet;

  zenlink::TcpStats stats;
  const zenlink::CpuTimes cpu_start = zenlink::process_cpu_times();
  // Start timing when the connection is accepted so the measurement excludes
  // the wait for the sender, matching the ZenLink receiver's accounting.
  uint64_t start_us = 0;

  std::error_code ec;
  std::filesystem::create_directories(output, ec);
  if (ec) stats.error = "cannot create output directory: " + ec.message();

  int listen_fd = -1;
  if (stats.error.empty()) {
    listen_fd = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listen_fd < 0) {
      stats.error = "cannot create TCP socket";
    } else {
      int one = 1;
      ::setsockopt(listen_fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
      sockaddr_in addr{};
      addr.sin_family = AF_INET;
      addr.sin_port = htons(port);
      if (bind_address == "0.0.0.0") {
        addr.sin_addr.s_addr = htonl(INADDR_ANY);
      } else if (::inet_pton(AF_INET, bind_address.c_str(), &addr.sin_addr) != 1) {
        stats.error = "invalid TCP bind address";
      }
      if (stats.error.empty()) {
        if (::bind(listen_fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
          stats.error = "cannot bind TCP port";
        } else if (::listen(listen_fd, 1) != 0) {
          stats.error = "cannot listen on TCP port";
        }
      }
    }
  }

  int fd = -1;
  if (stats.error.empty()) {
    pollfd pfd{listen_fd, POLLIN, 0};
    const int ready = ::poll(&pfd, 1, 30000);
    if (ready <= 0) {
      stats.error = "no TCP connection before timeout";
    } else {
      fd = ::accept(listen_fd, nullptr, nullptr);
      if (fd < 0) {
        stats.error = "accept failed";
      } else {
        start_us = zenlink::SteadyClock().now_us();
      }
    }
  }
  if (listen_fd >= 0) ::close(listen_fd);

  if (fd >= 0) {
    int buf = 4 * 1024 * 1024;
    ::setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &buf, sizeof(buf));
    int one = 1;
    ::setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
    struct timeval tv {};
    tv.tv_sec = 30;
    ::setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));

    uint8_t fixed[8];
    bool ok = recv_all(fd, fixed, sizeof(fixed));
    zenlink::TcpHeader header;
    uint64_t total = 0;
    if (!ok) {
      stats.error = "failed to read TCP metadata";
    } else {
      zenlink::ByteReader r(fixed, sizeof(fixed));
      const uint32_t magic = r.u32();
      const uint16_t version = r.u16();
      const uint16_t name_len = r.u16();
      if (magic != zenlink::kTcpMagic || version != zenlink::kTcpVersion ||
          name_len == 0 || name_len > 255) {
        stats.error = "invalid TCP metadata";
      } else {
        std::string name(name_len, '\0');
        if (!recv_all(fd, name.data(), name_len)) {
          stats.error = "truncated TCP filename";
        } else {
          uint8_t tail[40];
          if (!recv_all(fd, tail, sizeof(tail))) {
            stats.error = "truncated TCP metadata";
          } else {
            zenlink::ByteReader tr(tail, sizeof(tail));
            header.filename = zenlink::sanitize_filename(name);
            header.file_size = tr.u64();
            tr.bytes(header.sha256.data(), header.sha256.size());
            if (header.file_size > max_file_size) {
              stats.error = "file exceeds maximum size";
            } else {
              total = header.file_size;
            }
          }
        }
      }
    }

    std::string final_path =
        (std::filesystem::path(output) / header.filename).string();
    std::string part_path = final_path + ".part";
    if (stats.error.empty() && zenlink::path_exists(final_path)) {
      stats.error = "destination file already exists";
    }

    zenlink::FileWriter writer;
    zenlink::Sha256 hasher;
    uint64_t received = 0;
    if (stats.error.empty()) {
      if (!writer.open(part_path, total, true, &stats.error)) {
        // error already set
      }
    }
    std::vector<uint8_t> buffer(1U << 20);
    while (stats.error.empty() && received < total) {
      const size_t want =
          static_cast<size_t>(std::min<uint64_t>(buffer.size(), total - received));
      const ssize_t n = ::recv(fd, buffer.data(), want, 0);
      if (n < 0) {
        if (errno == EINTR) continue;
        stats.error = "TCP receive failed";
        break;
      }
      if (n == 0) {
        stats.error = "TCP connection closed before all bytes arrived";
        break;
      }
      hasher.update(buffer.data(), static_cast<size_t>(n));
      if (!writer.write_at(received, buffer.data(), static_cast<size_t>(n),
                           &stats.error)) {
        break;
      }
      received += static_cast<uint64_t>(n);
    }

    bool verified = false;
    if (stats.error.empty()) {
      const zenlink::Sha256Digest digest = hasher.final();
      verified = digest == header.sha256 && received == header.file_size;
      if (!verified) {
        stats.error = "SHA-256 verification failed";
      } else {
        if (!writer.sync(&stats.error)) {
          verified = false;
        } else if (!writer.close(&stats.error)) {
          verified = false;
        } else if (!zenlink::atomic_rename(part_path, final_path, &stats.error)) {
          verified = false;
        } else {
          zenlink::fsync_directory(output, nullptr);
        }
      }
    }

    send_status(fd, verified ? 0 : 1);
    ::close(fd);

    stats.ok = verified;
    stats.file_size = total;
    stats.bytes_transferred = received;
  }

  const uint64_t end = zenlink::SteadyClock().now_us();
  stats.duration_ms =
      start_us != 0 && end > start_us ? (end - start_us) / 1000 : 0;
  stats.throughput_mbps =
      start_us != 0 && end > start_us
          ? static_cast<double>(stats.bytes_transferred) * 8.0 /
                static_cast<double>(end - start_us)
          : 0.0;
  const zenlink::CpuTimes cpu_end = zenlink::process_cpu_times();
  stats.cpu_user_ms = cpu_end.user_ms - cpu_start.user_ms;
  stats.cpu_sys_ms = cpu_end.sys_ms - cpu_start.sys_ms;

  if (json) {
    std::printf(
        "{\"protocol\":\"tcp\",\"role\":\"receiver\",\"status\":\"%s\","
        "\"file_size\":%" PRIu64 ",\"bytes\":%" PRIu64 ","
        "\"duration_ms\":%" PRIu64 ",\"throughput_mbps\":%.6f,"
        "\"cpu_user_ms\":%" PRIu64 ",\"cpu_sys_ms\":%" PRIu64 ","
        "\"error\":\"%s\"}\n",
        stats.ok ? "ok" : "error", stats.file_size, stats.bytes_transferred,
        stats.duration_ms, stats.throughput_mbps, stats.cpu_user_ms,
        stats.cpu_sys_ms, zenlink::json_escape(stats.error).c_str());
  } else if (stats.ok) {
    std::printf("OK received %" PRIu64 " bytes in %" PRIu64 " ms (%.2f Mbps)\n",
                stats.bytes_transferred, stats.duration_ms,
                stats.throughput_mbps);
  } else {
    std::fprintf(stderr, "FAILED: %s\n", stats.error.c_str());
  }
  return stats.ok ? 0 : 1;
}

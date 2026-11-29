#include "test_framework.hpp"

#include <arpa/inet.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>

#include <atomic>
#include <chrono>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <optional>
#include <random>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

#include "zenlink/protocol/constants.hpp"
#include "zenlink/transfer/file_io.hpp"
#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transfer/resume.hpp"
#include "zenlink/transport/receiver_session.hpp"
#include "zenlink/transport/sender_session.hpp"
#include "zenlink/utils/sha256.hpp"

using namespace zenlink;

namespace {

class TempDir {
 public:
  TempDir() {
    char pattern[] = "/tmp/zenlink_it_XXXXXX";
    char* path = ::mkdtemp(pattern);
    if (!path) throw std::runtime_error("mkdtemp failed");
    path_ = path;
  }
  ~TempDir() {
    std::error_code ec;
    std::filesystem::remove_all(path_, ec);
  }
  const std::string& path() const { return path_; }
  std::string file(const std::string& name) const {
    return (std::filesystem::path(path_) / name).string();
  }

 private:
  std::string path_;
};

uint64_t now_us() {
  return static_cast<uint64_t>(
      std::chrono::duration_cast<std::chrono::microseconds>(
          std::chrono::steady_clock::now().time_since_epoch())
          .count());
}

void write_file(const std::string& path, uint64_t size, uint64_t seed = 1) {
  std::mt19937_64 rng(seed);
  std::ofstream out(path, std::ios::binary | std::ios::trunc);
  std::vector<uint8_t> block(65536);
  uint64_t written = 0;
  while (written < size) {
    for (auto& byte : block) byte = static_cast<uint8_t>(rng());
    const size_t n =
        static_cast<size_t>(std::min<uint64_t>(block.size(), size - written));
    out.write(reinterpret_cast<const char*>(block.data()),
              static_cast<std::streamsize>(n));
    written += n;
  }
}

bool same_content(const std::string& a, const std::string& b) {
  Sha256Digest da{};
  Sha256Digest db{};
  std::string error;
  if (!sha256_file(a, &da, &error)) return false;
  if (!sha256_file(b, &db, &error)) return false;
  return da == db;
}

struct Outcome {
  TransferResult sender;
  ReceiverResult receiver;
};

// Owns a receiver and its blocking run() thread so early test failures cannot
// terminate the process through a joinable std::thread destructor.
class RunningReceiver {
 public:
  RunningReceiver(ReceiverOptions options, Logger& logger)
      : receiver_(std::move(options), logger) {}

  bool prepare(std::string* error) { return receiver_.prepare(error); }
  uint16_t port() const { return receiver_.bound_port(); }
  void start() { thread_ = std::thread([this] { result_ = receiver_.run(); }); }
  void stop() {
    receiver_.request_stop();
    if (thread_.joinable()) thread_.join();
  }
  ~RunningReceiver() { stop(); }
  ReceiverResult& result() { return result_; }

 private:
  ReceiverSession receiver_;
  std::thread thread_;
  ReceiverResult result_;
};

class RawUdpClient {
 public:
  RawUdpClient() {
    fd_ = ::socket(AF_INET, SOCK_DGRAM, 0);
    if (fd_ < 0) throw std::runtime_error("raw client socket failed");
    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = 0;
    if (::bind(fd_, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
      throw std::runtime_error("raw client bind failed");
    }
  }
  ~RawUdpClient() {
    if (fd_ >= 0) ::close(fd_);
  }

  void send(uint16_t port, const Packet& packet) {
    const std::vector<uint8_t> wire = packet.serialize(1200);
    sockaddr_in to{};
    to.sin_family = AF_INET;
    to.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    to.sin_port = htons(port);
    ::sendto(fd_, wire.data(), wire.size(), 0,
             reinterpret_cast<sockaddr*>(&to), sizeof(to));
  }

  std::optional<Packet> receive(int timeout_ms) {
    pollfd pfd{fd_, POLLIN, 0};
    if (::poll(&pfd, 1, timeout_ms) <= 0) return std::nullopt;
    uint8_t buffer[65536];
    sockaddr_storage from{};
    socklen_t from_len = sizeof(from);
    const ssize_t n =
        ::recvfrom(fd_, buffer, sizeof(buffer), 0,
                   reinterpret_cast<sockaddr*>(&from), &from_len);
    if (n <= 0) return std::nullopt;
    return Packet::parse(buffer, static_cast<size_t>(n));
  }

  std::optional<Packet> wait_for(PacketType type, int timeout_ms) {
    const uint64_t deadline = now_us() + static_cast<uint64_t>(timeout_ms) * 1000;
    while (now_us() < deadline) {
      const uint64_t remaining = deadline - now_us();
      auto packet = receive(static_cast<int>(std::min<uint64_t>(
          (remaining + 999) / 1000, 100)));
      if (packet && packet->type == type) return packet;
    }
    return std::nullopt;
  }

 private:
  int fd_ = -1;
};

Packet make_hello(uint64_t session_id, const FileMetadata& metadata) {
  Packet hello;
  hello.type = PacketType::Hello;
  hello.session_id = session_id;
  hello.payload = metadata.serialize();
  return hello;
}

uint16_t bind_silent_socket(int* fd_out) {
  const int fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  if (fd < 0) throw std::runtime_error("silent socket failed");
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = 0;
  if (::bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
    ::close(fd);
    throw std::runtime_error("silent socket bind failed");
  }
  socklen_t len = sizeof(addr);
  ::getsockname(fd, reinterpret_cast<sockaddr*>(&addr), &len);
  *fd_out = fd;
  return ntohs(addr.sin_port);
}

Outcome run_transfer(const std::string& source, const std::string& output_dir,
                     ReceiverOptions receiver_options = {},
                     SenderOptions sender_options = {}) {
  receiver_options.port = 0;
  receiver_options.output_dir = output_dir;
  receiver_options.quiet = true;
  receiver_options.log_level = LogLevel::Error;
  receiver_options.completion_grace_ms = 50;
  if (receiver_options.idle_timeout_ms == kDefaultSessionIdleTimeoutMs) {
    receiver_options.idle_timeout_ms = 5000;
  }

  Logger receiver_logger(receiver_options.log_level, true);
  ReceiverSession receiver(receiver_options, receiver_logger);
  std::string error;
  if (!receiver.prepare(&error)) {
    throw std::runtime_error("receiver prepare failed: " + error);
  }

  ReceiverResult receiver_result;
  std::thread receiver_thread([&] { receiver_result = receiver.run(); });

  sender_options.host = "127.0.0.1";
  sender_options.port = receiver.bound_port();
  sender_options.file = source;
  sender_options.quiet = true;
  sender_options.log_level = LogLevel::Error;
  if (sender_options.progress_timeout_ms == kDefaultProgressTimeoutMs) {
    sender_options.progress_timeout_ms = 15000;
  }

  Logger sender_logger(sender_options.log_level, true);
  SenderSession sender(sender_options, sender_logger);
  TransferResult sender_result = sender.run();

  receiver.request_stop();
  receiver_thread.join();
  return Outcome{std::move(sender_result), std::move(receiver_result)};
}

void expect_round_trip(uint64_t size) {
  TempDir dir;
  const std::string source = dir.file("input.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, size, size + 17);

  const Outcome outcome = run_transfer(source, output);
  ZT_EXPECT_TRUE(outcome.sender.ok);
  if (!outcome.sender.ok) {
    ZT_FAIL("sender error: " + outcome.sender.error);
  }
  ZT_EXPECT_TRUE(outcome.receiver.ok);
  if (!outcome.receiver.ok) {
    ZT_FAIL("receiver error: " + outcome.receiver.error);
  }
  ZT_EXPECT_EQ(outcome.sender.stats.file_size, size);
  ZT_EXPECT_EQ(outcome.sender.stats.bytes_transferred, size);
  ZT_EXPECT_TRUE(same_content(source, (std::filesystem::path(output) / "input.bin").string()));
  ZT_EXPECT_FALSE(path_exists(part_path_for(output, "input.bin")));
  ZT_EXPECT_FALSE(path_exists(meta_path_for(output, "input.bin")));
}

// A userspace UDP relay that applies seeded loss, delay, duplication and
// reordering. It connects one socket to each side so the test exercises the
// same connected-socket fast path as the real binaries.
class ImpairmentProxy {
 public:
  struct Config {
    double loss = 0.0;
    double duplicate = 0.0;
    double reorder = 0.0;
    uint64_t base_delay_us = 0;
    uint64_t reorder_delay_us = 0;
    uint64_t seed = 1;
  };

  ImpairmentProxy(uint16_t target_port, Config config)
      : config_(config), rng_(config.seed) {
    target_.sin_family = AF_INET;
    target_.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    target_.sin_port = htons(target_port);

    client_fd_ = ::socket(AF_INET, SOCK_DGRAM, 0);
    server_fd_ = ::socket(AF_INET, SOCK_DGRAM, 0);
    if (client_fd_ < 0 || server_fd_ < 0) {
      throw std::runtime_error("proxy socket failed");
    }
    sockaddr_in local{};
    local.sin_family = AF_INET;
    local.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    local.sin_port = 0;
    if (::bind(client_fd_, reinterpret_cast<sockaddr*>(&local), sizeof(local)) !=
        0) {
      throw std::runtime_error("proxy bind failed");
    }
    socklen_t len = sizeof(local);
    ::getsockname(client_fd_, reinterpret_cast<sockaddr*>(&local), &len);
    port_ = ntohs(local.sin_port);

    if (::connect(server_fd_, reinterpret_cast<sockaddr*>(&target_),
                  sizeof(target_)) != 0) {
      throw std::runtime_error("proxy connect failed");
    }
    for (int fd : {client_fd_, server_fd_}) {
      const int flags = ::fcntl(fd, F_GETFL, 0);
      ::fcntl(fd, F_SETFL, flags | O_NONBLOCK);
    }
  }

  ~ImpairmentProxy() {
    stop();
    if (client_fd_ >= 0) ::close(client_fd_);
    if (server_fd_ >= 0) ::close(server_fd_);
  }

  uint16_t port() const { return port_; }

  void start() { thread_ = std::thread([this] { run(); }); }

  void stop() {
    stop_.store(true);
    if (thread_.joinable()) thread_.join();
  }

 private:
  struct Delayed {
    uint64_t due_us;
    bool to_receiver;
    std::vector<uint8_t> data;
  };

  double uniform() {
    return std::uniform_real_distribution<double>(0.0, 1.0)(rng_);
  }

  void forward(bool to_receiver, const uint8_t* data, size_t len, uint64_t now) {
    if (uniform() < config_.loss) return;
    const int copies = uniform() < config_.duplicate ? 2 : 1;
    uint64_t delay = config_.base_delay_us;
    if (uniform() < config_.reorder) delay += config_.reorder_delay_us;
    for (int i = 0; i < copies; ++i) {
      if (delay == 0) {
        send_now(to_receiver, data, len);
      } else {
        Delayed item;
        item.due_us = now + delay + static_cast<uint64_t>(i) * 50;
        item.to_receiver = to_receiver;
        item.data.assign(data, data + len);
        queue_.push_back(std::move(item));
      }
    }
  }

  void send_now(bool to_receiver, const uint8_t* data, size_t len) {
    const int fd = to_receiver ? server_fd_ : client_fd_;
    // A full socket buffer is treated like loss; the transport recovers.
    ::send(fd, data, len, 0);
  }

  void run() {
    std::vector<uint8_t> buffer(65536);
    while (!stop_.load(std::memory_order_relaxed)) {
      const uint64_t now = now_us();
      for (auto it = queue_.begin(); it != queue_.end();) {
        if (it->due_us <= now) {
          send_now(it->to_receiver, it->data.data(), it->data.size());
          it = queue_.erase(it);
        } else {
          ++it;
        }
      }

      int timeout_ms = 2;
      if (!queue_.empty()) {
        uint64_t earliest = queue_.front().due_us;
        for (const auto& item : queue_) {
          earliest = std::min(earliest, item.due_us);
        }
        const uint64_t delta = earliest > now ? earliest - now : 0;
        timeout_ms = static_cast<int>(std::min<uint64_t>((delta + 999) / 1000, 2));
      }

      pollfd fds[2] = {{client_fd_, POLLIN, 0}, {server_fd_, POLLIN, 0}};
      const int ready = ::poll(fds, 2, timeout_ms);
      if (ready <= 0) continue;

      if (fds[0].revents & POLLIN) {
        sockaddr_storage from{};
        socklen_t from_len = sizeof(from);
        const ssize_t n =
            ::recvfrom(client_fd_, buffer.data(), buffer.size(), 0,
                       reinterpret_cast<sockaddr*>(&from), &from_len);
        if (n > 0) {
          if (!sender_known_) {
            ::connect(client_fd_, reinterpret_cast<sockaddr*>(&from), from_len);
            sender_known_ = true;
          }
          forward(true, buffer.data(), static_cast<size_t>(n), now_us());
        }
      }
      if (fds[1].revents & POLLIN) {
        const ssize_t n =
            ::recv(server_fd_, buffer.data(), buffer.size(), 0);
        if (n > 0) forward(false, buffer.data(), static_cast<size_t>(n), now_us());
      }
    }
  }

  Config config_;
  std::mt19937_64 rng_;
  int client_fd_ = -1;
  int server_fd_ = -1;
  sockaddr_in target_{};
  uint16_t port_ = 0;
  bool sender_known_ = false;
  std::vector<Delayed> queue_;
  std::atomic<bool> stop_{false};
  std::thread thread_;
};

}  // namespace

ZT_TEST(integration_empty_file) { expect_round_trip(0); }

ZT_TEST(integration_one_byte) { expect_round_trip(1); }

ZT_TEST(integration_single_chunk) { expect_round_trip(65536); }

ZT_TEST(integration_partial_chunk) { expect_round_trip(65537); }

ZT_TEST(integration_multi_chunk) { expect_round_trip(300000); }

ZT_TEST(integration_resume_from_durable_chunks) {
  TempDir dir;
  const std::string source = dir.file("resume.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 300000, 99);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(build_file_metadata(source, 65536, 1200, &metadata, &error));

  const std::string part = part_path_for(output, metadata.filename);
  const std::string meta = meta_path_for(output, metadata.filename);
  ResumeState state;
  state.metadata = metadata;
  state.ensure_bitmap();

  FileWriter writer;
  ZT_ASSERT_TRUE(writer.open(part, metadata.file_size, true, &error));
  FileReader reader;
  ZT_ASSERT_TRUE(reader.open(source, &error));
  std::vector<uint8_t> chunk(metadata.chunk_size);
  for (uint64_t c = 0; c < 2; ++c) {
    ZT_ASSERT_TRUE(reader.read_at(c * metadata.chunk_size, chunk.data(),
                                  chunk.size(), &error));
    ZT_ASSERT_TRUE(
        writer.write_at(c * metadata.chunk_size, chunk.data(), chunk.size(),
                        &error));
    state.set_chunk(c);
  }
  ZT_ASSERT_TRUE(writer.sync(&error));
  ZT_ASSERT_TRUE(writer.close(&error));
  ZT_ASSERT_TRUE(ResumeStore::save_atomic(meta, state, &error));

  const Outcome outcome = run_transfer(source, output);
  ZT_EXPECT_TRUE(outcome.sender.ok);
  if (!outcome.sender.ok) ZT_FAIL("sender error: " + outcome.sender.error);
  ZT_EXPECT_TRUE(outcome.receiver.ok);
  ZT_EXPECT_EQ(outcome.sender.stats.bytes_resumed, 2 * 65536ULL);
  ZT_EXPECT_EQ(outcome.receiver.stats.chunks_resumed, 2U);
  ZT_EXPECT_TRUE(same_content(
      source, (std::filesystem::path(output) / metadata.filename).string()));
}

ZT_TEST(integration_rejects_hash_mismatch_and_keeps_partial) {
  TempDir dir;
  const std::string source = dir.file("bad.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 200000, 7);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(build_file_metadata(source, 65536, 1200, &metadata, &error));

  const std::string part = part_path_for(output, metadata.filename);
  const std::string meta = meta_path_for(output, metadata.filename);
  ResumeState state;
  state.metadata = metadata;
  state.ensure_bitmap();
  for (uint64_t c = 0; c < metadata.total_chunks; ++c) state.set_chunk(c);

  FileWriter writer;
  ZT_ASSERT_TRUE(writer.open(part, metadata.file_size, true, &error));
  ZT_ASSERT_TRUE(writer.sync(&error));
  ZT_ASSERT_TRUE(writer.close(&error));
  ZT_ASSERT_TRUE(ResumeStore::save_atomic(meta, state, &error));

  const Outcome outcome = run_transfer(source, output);
  ZT_EXPECT_FALSE(outcome.sender.ok);
  ZT_EXPECT_TRUE(outcome.sender.error.find("verification failed") !=
                 std::string::npos);
  ZT_EXPECT_FALSE(outcome.receiver.ok);
  ZT_EXPECT_FALSE(path_exists((std::filesystem::path(output) /
                               metadata.filename)
                                  .string()));
  ZT_EXPECT_TRUE(path_exists(part));
  ZT_EXPECT_TRUE(path_exists(meta));
}

ZT_TEST(integration_rejects_existing_destination) {
  TempDir dir;
  const std::string source = dir.file("exists.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 50000, 3);

  const Outcome first = run_transfer(source, output);
  ZT_EXPECT_TRUE(first.sender.ok);

  const Outcome second = run_transfer(source, output);
  ZT_EXPECT_FALSE(second.sender.ok);
  ZT_EXPECT_TRUE(second.sender.error.find("already exists") != std::string::npos);
}

ZT_TEST(integration_overwrite_replaces_destination) {
  TempDir dir;
  const std::string source = dir.file("replace.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 50000, 4);

  const Outcome first = run_transfer(source, output);
  ZT_EXPECT_TRUE(first.sender.ok);

  ReceiverOptions overwrite;
  overwrite.overwrite = true;
  const Outcome second = run_transfer(source, output, overwrite);
  ZT_EXPECT_TRUE(second.sender.ok);
  ZT_EXPECT_TRUE(same_content(
      source, (std::filesystem::path(output) / "replace.bin").string()));
}

ZT_TEST(integration_rejects_file_too_large) {
  TempDir dir;
  const std::string source = dir.file("large.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 20000, 5);

  ReceiverOptions options;
  options.max_file_size = 1000;
  const Outcome outcome = run_transfer(source, output, options);
  ZT_EXPECT_FALSE(outcome.sender.ok);
  ZT_EXPECT_TRUE(outcome.sender.error.find("maximum size") != std::string::npos);
}

ZT_TEST(integration_lossy_reordering_network) {
  TempDir dir;
  const std::string source = dir.file("impaired.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 2 * 1024 * 1024, 11);

  // Bind the receiver first so the proxy knows where to forward.
  ReceiverOptions receiver_options;
  receiver_options.output_dir = output;
  receiver_options.port = 0;
  receiver_options.quiet = true;
  receiver_options.log_level = LogLevel::Error;
  receiver_options.completion_grace_ms = 50;
  receiver_options.idle_timeout_ms = 10000;
  Logger receiver_logger(LogLevel::Error, true);
  ReceiverSession actual_receiver(receiver_options, receiver_logger);
  std::string error;
  ZT_ASSERT_TRUE(actual_receiver.prepare(&error));

  ImpairmentProxy::Config config;
  config.loss = 0.05;
  config.duplicate = 0.02;
  config.reorder = 0.02;
  config.base_delay_us = 2000;
  config.reorder_delay_us = 15000;
  config.seed = 12345;
  ImpairmentProxy proxy(actual_receiver.bound_port(), config);
  proxy.start();

  ReceiverResult receiver_result;
  std::thread receiver_thread(
      [&] { receiver_result = actual_receiver.run(); });

  SenderOptions sender_options;
  sender_options.host = "127.0.0.1";
  sender_options.port = proxy.port();
  sender_options.file = source;
  sender_options.quiet = true;
  sender_options.log_level = LogLevel::Error;
  sender_options.progress_timeout_ms = 20000;
  sender_options.handshake_attempts = 10;

  Logger sender_logger(LogLevel::Error, true);
  SenderSession sender(sender_options, sender_logger);
  const TransferResult sender_result = sender.run();

  actual_receiver.request_stop();
  receiver_thread.join();
  proxy.stop();

  ZT_EXPECT_TRUE(sender_result.ok);
  if (!sender_result.ok) ZT_FAIL("sender error: " + sender_result.error);
  ZT_EXPECT_TRUE(receiver_result.ok);
  ZT_EXPECT_TRUE(sender_result.stats.retransmissions > 0);
  ZT_EXPECT_TRUE(same_content(
      source, (std::filesystem::path(output) / "impaired.bin").string()));
}

ZT_TEST(integration_busy_second_sender_is_rejected) {
  TempDir dir;
  const std::string source = dir.file("busy.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 100000, 21);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(build_file_metadata(source, 65536, 1200, &metadata, &error));

  ReceiverOptions options;
  options.port = 0;
  options.output_dir = output;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  options.idle_timeout_ms = 10000;
  options.completion_grace_ms = 50;
  Logger logger(LogLevel::Error, true);
  RunningReceiver receiver(options, logger);
  ZT_ASSERT_TRUE(receiver.prepare(&error));
  receiver.start();

  // Occupy the receiver with a first session.
  RawUdpClient first;
  first.send(receiver.port(), make_hello(0x1111, metadata));
  ZT_ASSERT_TRUE(first.wait_for(PacketType::Ready, 3000).has_value());

  // A new session from the same peer (e.g. a restarted sender reusing its
  // port) must receive BUSY instead of being mistaken for the active session.
  // A different peer cannot reach the receiver here because a connected UDP
  // socket filters datagrams by source endpoint; that limitation is documented.
  first.send(receiver.port(), make_hello(0x2222, metadata));
  const auto reply = first.wait_for(PacketType::Error, 3000);
  ZT_ASSERT_TRUE(reply.has_value());
  auto body = ErrorBody::parse(reply->payload);
  ZT_ASSERT_TRUE(body.has_value());
  ZT_EXPECT_EQ(static_cast<int>(body->code), static_cast<int>(ErrorCode::Busy));
  ZT_EXPECT_TRUE(body->message.find("busy") != std::string::npos);
  ZT_EXPECT_EQ(reply->session_id, 0x2222U);

  receiver.stop();
}

ZT_TEST(integration_bad_metadata_is_rejected) {
  TempDir dir;
  const std::string source = dir.file("meta.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  write_file(source, 100000, 22);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(build_file_metadata(source, 65536, 1200, &metadata, &error));
  metadata.total_chunks += 1;  // inconsistent with size and chunk size

  ReceiverOptions options;
  options.port = 0;
  options.output_dir = output;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  options.idle_timeout_ms = 5000;
  Logger logger(LogLevel::Error, true);
  RunningReceiver receiver(options, logger);
  ZT_ASSERT_TRUE(receiver.prepare(&error));
  receiver.start();

  RawUdpClient client;
  client.send(receiver.port(), make_hello(0x3333, metadata));
  const auto reply = client.wait_for(PacketType::Error, 3000);
  ZT_ASSERT_TRUE(reply.has_value());
  auto body = ErrorBody::parse(reply->payload);
  ZT_ASSERT_TRUE(body.has_value());
  ZT_EXPECT_EQ(static_cast<int>(body->code),
               static_cast<int>(ErrorCode::BadMetadata));
  ZT_EXPECT_EQ(reply->session_id, 0x3333U);
  receiver.stop();
}

ZT_TEST(integration_sender_handles_busy_error) {
  TempDir dir;
  const std::string source = dir.file("busy_reply.bin");
  write_file(source, 1000, 24);

  int fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  ZT_ASSERT_TRUE(fd >= 0);
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = 0;
  ZT_ASSERT_EQ(::bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)), 0);
  socklen_t addr_len = sizeof(addr);
  ::getsockname(fd, reinterpret_cast<sockaddr*>(&addr), &addr_len);
  const uint16_t port = ntohs(addr.sin_port);

  std::thread fake_receiver([fd] {
    uint8_t buffer[65536];
    sockaddr_storage from{};
    socklen_t from_len = sizeof(from);
    pollfd pfd{fd, POLLIN, 0};
    if (::poll(&pfd, 1, 3000) <= 0) return;
    const ssize_t n = ::recvfrom(fd, buffer, sizeof(buffer), 0,
                                 reinterpret_cast<sockaddr*>(&from), &from_len);
    auto hello = n > 0 ? Packet::parse(buffer, static_cast<size_t>(n))
                       : std::nullopt;
    if (!hello || hello->type != PacketType::Hello) return;
    ErrorBody body;
    body.code = ErrorCode::Busy;
    body.message = "receiver is busy with another session";
    Packet reply;
    reply.type = PacketType::Error;
    reply.session_id = hello->session_id;
    reply.payload = body.serialize();
    const auto wire = reply.serialize(1200);
    ::sendto(fd, wire.data(), wire.size(), 0,
             reinterpret_cast<sockaddr*>(&from), from_len);
  });

  SenderOptions options;
  options.host = "127.0.0.1";
  options.port = port;
  options.file = source;
  options.handshake_attempts = 3;
  options.handshake_interval_ms = 200;
  options.progress_timeout_ms = 3000;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  Logger logger(LogLevel::Error, true);
  SenderSession sender(options, logger);
  const TransferResult result = sender.run();
  fake_receiver.join();
  ::close(fd);

  ZT_EXPECT_FALSE(result.ok);
  ZT_EXPECT_TRUE(result.error.find("busy") != std::string::npos);
}

ZT_TEST(integration_handshake_timeout) {
  TempDir dir;
  const std::string source = dir.file("silent.bin");
  write_file(source, 1000, 23);
  int silent_fd = -1;
  const uint16_t silent_port = bind_silent_socket(&silent_fd);

  SenderOptions options;
  options.host = "127.0.0.1";
  options.port = silent_port;
  options.file = source;
  options.handshake_attempts = 2;
  options.handshake_interval_ms = 100;
  options.progress_timeout_ms = 2000;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  Logger logger(LogLevel::Error, true);
  SenderSession sender(options, logger);
  const TransferResult result = sender.run();
  ::close(silent_fd);

  ZT_EXPECT_FALSE(result.ok);
  ZT_EXPECT_TRUE(result.error.find("handshake timed out") != std::string::npos);
}

ZT_TEST(integration_receiver_idle_timeout) {
  TempDir dir;
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);

  ReceiverOptions options;
  options.port = 0;
  options.output_dir = output;
  options.idle_timeout_ms = 100;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  Logger logger(LogLevel::Error, true);
  ReceiverSession receiver(options, logger);
  const ReceiverResult result = receiver.run();

  ZT_EXPECT_FALSE(result.ok);
  ZT_EXPECT_TRUE(result.error.find("idle timeout") != std::string::npos);
}

ZT_TEST(integration_tiny_flow_window_still_completes_one_chunk) {
  TempDir dir;
  const std::string source = dir.file("tiny_window.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);
  const uint32_t chunk_size =
      static_cast<uint32_t>(2 * max_data_payload(kDefaultMtu));
  write_file(source, chunk_size, 31);

  ReceiverOptions receiver_options;
  receiver_options.flow_window = 1;  // intentionally below one segment
  SenderOptions sender_options;
  sender_options.chunk_size = chunk_size;

  const Outcome outcome =
      run_transfer(source, output, receiver_options, sender_options);
  ZT_EXPECT_TRUE(outcome.sender.ok);
  if (!outcome.sender.ok) ZT_FAIL("sender error: " + outcome.sender.error);
  ZT_EXPECT_TRUE(outcome.receiver.ok);
  if (!outcome.receiver.ok) ZT_FAIL("receiver error: " + outcome.receiver.error);
  ZT_EXPECT_TRUE(same_content(
      source, (std::filesystem::path(output) / "tiny_window.bin").string()));
}

ZT_TEST(integration_receiver_rejects_zero_length_data) {
  TempDir dir;
  const std::string source = dir.file("empty_segment.bin");
  const std::string output = dir.file("out");
  std::filesystem::create_directories(output);

  const uint32_t segment = static_cast<uint32_t>(max_data_payload(kDefaultMtu));
  const uint32_t chunk_size = 4 * segment;
  write_file(source, chunk_size, 32);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(
      build_file_metadata(source, chunk_size, kDefaultMtu, &metadata, &error));

  ReceiverOptions options;
  options.port = 0;
  options.output_dir = output;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  options.idle_timeout_ms = 5000;
  options.completion_grace_ms = 50;
  Logger logger(LogLevel::Error, true);
  RunningReceiver receiver(options, logger);
  ZT_ASSERT_TRUE(receiver.prepare(&error));
  receiver.start();

  RawUdpClient client;
  client.send(receiver.port(), make_hello(0x4444, metadata));
  ZT_ASSERT_TRUE(client.wait_for(PacketType::Ready, 3000).has_value());

  const std::vector<uint8_t> payload(segment, 0x5A);
  for (uint32_t i = 0; i < 3; ++i) {
    DataBody body;
    body.chunk_index = 0;
    body.offset = static_cast<uint64_t>(i) * segment;
    body.data = payload;
    Packet packet;
    packet.type = PacketType::Data;
    packet.session_id = 0x4444;
    packet.packet_number = 1 + i;
    packet.payload = body.serialize();
    client.send(receiver.port(), packet);
  }

  // Three real segments plus an empty segment at offset == chunk_size used to
  // make the segment bitmap reach its expected count and falsely complete the
  // chunk.
  DataBody empty;
  empty.chunk_index = 0;
  empty.offset = chunk_size;
  Packet empty_packet;
  empty_packet.type = PacketType::Data;
  empty_packet.session_id = 0x4444;
  empty_packet.packet_number = 4;
  empty_packet.payload = empty.serialize();
  client.send(receiver.port(), empty_packet);

  Packet fin;
  fin.type = PacketType::Fin;
  fin.session_id = 0x4444;
  fin.packet_number = 5;
  client.send(receiver.port(), fin);

  const auto reply = client.wait_for(PacketType::FinAck, 3000);
  ZT_ASSERT_TRUE(reply.has_value());
  auto body = FinAckBody::parse(reply->payload);
  ZT_ASSERT_TRUE(body.has_value());
  ZT_EXPECT_EQ(static_cast<int>(body->status),
               static_cast<int>(FinStatus::Incomplete));
  ZT_EXPECT_TRUE(body->message.find("missing 1 chunks") != std::string::npos);
  ZT_EXPECT_FALSE(path_exists((std::filesystem::path(output) / "empty_segment.bin").string()));

  receiver.stop();
}

ZT_TEST(integration_handshake_ready_before_hello_ack) {
  TempDir dir;
  const std::string source = dir.file("reordered.bin");
  write_file(source, 5000, 33);

  int fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  ZT_ASSERT_TRUE(fd >= 0);
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = 0;
  ZT_ASSERT_EQ(::bind(fd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)), 0);
  socklen_t addr_len = sizeof(addr);
  ::getsockname(fd, reinterpret_cast<sockaddr*>(&addr), &addr_len);
  const uint16_t port = ntohs(addr.sin_port);

  std::atomic<bool> finished{false};
  std::thread fake_receiver([fd, &finished] {
    uint8_t buffer[65536];
    sockaddr_storage from{};
    socklen_t from_len = sizeof(from);
    uint64_t reply_pn = 100;
    const uint64_t deadline = now_us() + 5'000'000;

    auto send_packet = [&](const Packet& packet) {
      const auto wire = packet.serialize(kDefaultMtu);
      ::sendto(fd, wire.data(), wire.size(), 0,
               reinterpret_cast<sockaddr*>(&from), from_len);
    };

    while (now_us() < deadline && !finished.load(std::memory_order_relaxed)) {
      pollfd pfd{fd, POLLIN, 0};
      if (::poll(&pfd, 1, 20) <= 0) continue;
      const ssize_t n = ::recvfrom(fd, buffer, sizeof(buffer), 0,
                                   reinterpret_cast<sockaddr*>(&from), &from_len);
      auto packet = n > 0 ? Packet::parse(buffer, static_cast<size_t>(n))
                          : std::nullopt;
      if (!packet) continue;

      if (packet->type == PacketType::Hello) {
        // Deliberately put READY ahead of HELLO_ACK. The sender must remember
        // it without completing the handshake before seg_max_ is negotiated.
        Packet ready;
        ready.type = PacketType::Ready;
        ready.session_id = packet->session_id;
        ready.packet_number = reply_pn++;
        send_packet(ready);

        HelloAckBody body;
        body.flow_window = 1U << 20;
        body.max_datagram = kDefaultMtu;
        Packet hello_ack;
        hello_ack.type = PacketType::HelloAck;
        hello_ack.session_id = packet->session_id;
        hello_ack.packet_number = reply_pn++;
        hello_ack.payload = body.serialize();
        send_packet(hello_ack);
      } else if (packet->type == PacketType::Data) {
        Packet ack = *packet;
        ack.type = PacketType::Ack;
        ack.packet_number = reply_pn++;
        ack.ack_ranges.clear();
        ack.ack_ranges.push_back(
            AckRange{packet->packet_number, packet->packet_number});
        AckBody body;
        body.flow_window = 1U << 20;
        ack.payload = body.serialize();
        send_packet(ack);
      } else if (packet->type == PacketType::Fin) {
        FinAckBody body;
        body.status = FinStatus::Ok;
        Packet fin_ack;
        fin_ack.type = PacketType::FinAck;
        fin_ack.session_id = packet->session_id;
        fin_ack.packet_number = reply_pn++;
        fin_ack.payload = body.serialize();
        send_packet(fin_ack);
        finished.store(true, std::memory_order_relaxed);
        break;
      }
    }
  });

  SenderOptions options;
  options.host = "127.0.0.1";
  options.port = port;
  options.file = source;
  options.handshake_attempts = 5;
  options.handshake_interval_ms = 200;
  options.progress_timeout_ms = 5000;
  options.quiet = true;
  options.log_level = LogLevel::Error;
  Logger logger(LogLevel::Error, true);
  SenderSession sender(options, logger);
  const TransferResult result = sender.run();

  finished.store(true, std::memory_order_relaxed);
  fake_receiver.join();
  ::close(fd);

  ZT_EXPECT_TRUE(result.ok);
  if (!result.ok) ZT_FAIL("sender error: " + result.error);
}

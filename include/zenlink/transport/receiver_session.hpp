#pragma once

#include <sys/socket.h>

#include <atomic>
#include <cstdint>
#include <map>
#include <optional>
#include <ostream>
#include <string>
#include <unordered_map>
#include <vector>

#include "zenlink/protocol/packet.hpp"
#include "zenlink/reliability/flow_control.hpp"
#include "zenlink/transfer/file_io.hpp"
#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transfer/resume.hpp"
#include "zenlink/transport/sender_session.hpp"
#include "zenlink/transport/udp_socket.hpp"
#include "zenlink/utils/logger.hpp"

namespace zenlink {

struct ReceiverOptions {
  std::string bind_address = "0.0.0.0";
  uint16_t port = 0;
  std::string output_dir = ".";
  uint16_t mtu = kDefaultMtu;
  uint64_t max_file_size = kDefaultMaxFileSize;
  uint64_t flow_window = kDefaultFlowWindow;
  uint64_t idle_timeout_ms = kDefaultSessionIdleTimeoutMs;
  uint64_t ack_delay_ms = kDefaultAckDelayMs;
  uint64_t completion_grace_ms = kCompletionGraceMs;
  bool overwrite = false;
  bool quiet = false;
  bool progress_ndjson = false;
  uint64_t stats_interval_ms = 250;  // 0 disables periodic events
  LogLevel log_level = LogLevel::Info;
  std::string trace_path;
  // Injected by the CLI. Null means std::cout is used when NDJSON is enabled.
  std::ostream* ndjson_stream = nullptr;
};

struct ReceiverResult {
  bool ok = false;
  std::string error;
  uint16_t bound_port = 0;
  TransferStats stats;
};

class ReceiverSession {
 public:
  ReceiverSession(ReceiverOptions options, Logger& logger);

  // Validates options, binds the socket and prepares the output directory.
  // run() calls this automatically; tests call it first to learn the bound
  // port before starting the blocking receive loop.
  bool prepare(std::string* error);

  ReceiverResult run();
  void request_stop(const std::string& reason = "stopped by request");
  uint16_t bound_port() const { return socket_.local_port(); }

 private:
  bool setup_socket(std::string* error);
  bool setup_output_dir(std::string* error);
  void handle_packet(const Packet& packet, const sockaddr_storage& peer,
                     socklen_t peer_len, uint64_t now);
  void handle_hello(const Packet& packet, const sockaddr_storage& peer,
                    socklen_t peer_len, uint64_t now);
  void handle_data(const Packet& packet, uint64_t now);
  void handle_fin(const Packet& packet, uint64_t now);
  bool begin_session(const FileMetadata& metadata, const sockaddr_storage& peer,
                     socklen_t peer_len, uint64_t session_id, uint64_t now,
                     ErrorCode* error_code, std::string* error);
  void send_handshake();
  bool send_control(PacketType type, std::vector<uint8_t> payload,
                    uint64_t session_id, uint16_t mtu, std::string* error);
  bool send_error(const sockaddr_storage& peer, socklen_t peer_len,
                  uint64_t session_id, ErrorCode code, const std::string& message);
  void send_ack(uint64_t now);
  bool checkpoint(std::string* error);
  bool finalize(std::string* error);
  bool has_received_packet(uint64_t pn) const;
  void record_received_packet(uint64_t pn, uint64_t now);
  uint64_t chunk_length(uint64_t chunk) const;
  uint8_t segment_count_for_chunk(uint64_t chunk) const;
  uint64_t absolute_offset(uint64_t chunk, uint64_t offset) const;
  void fill_stats(ReceiverResult* result) const;
  void emit_ndjson_progress(uint64_t now_us);
  void emit_ndjson_chunkmap(uint64_t now_us);
  std::ostream& ndjson_output();

  ReceiverOptions options_;
  Logger& logger_;
  UdpSocket socket_;
  ReceiveWindow window_;
  FileWriter writer_;
  ResumeState resume_;

  uint64_t session_id_ = 0;
  bool active_ = false;
  bool completed_ = false;
  bool final_ok_ = false;
  std::string final_error_;
  std::string fatal_error_;
  std::optional<FinAckBody> cached_fin_ack_;

  sockaddr_storage peer_{};
  socklen_t peer_len_ = 0;

  FileMetadata metadata_;
  uint16_t effective_mtu_ = kDefaultMtu;
  size_t seg_max_ = 0;
  std::string final_path_;
  std::string part_path_;
  std::string meta_path_;

  // Out-of-order segments are collected in memory per chunk. Once a chunk is
  // complete it is written with a single pwrite and marked durable in the
  // bitmap. This keeps the hot path free of per-segment syscalls.
  struct PartialChunk {
    std::vector<uint8_t> data;
    uint64_t bits = 0;
    uint64_t bytes = 0;
  };

  uint64_t completed_chunks_ = 0;
  std::unordered_map<uint64_t, PartialChunk> partial_chunks_;
  uint64_t partial_bytes_total_ = 0;

  // Received packet numbers as merged inclusive ranges. ACKs are generated
  // directly from this map, keeping the per-ACK cost bounded.
  std::map<uint64_t, uint64_t> received_ranges_;
  uint64_t largest_received_ = 0;
  uint64_t ack_pending_ = 0;
  uint64_t first_pending_us_ = 0;
  uint64_t out_of_order_pending_ = 0;
  uint64_t last_ack_us_ = 0;
  uint64_t next_pn_ = 0;

  uint64_t last_packet_us_ = 0;
  uint64_t last_checkpoint_us_ = 0;
  uint64_t chunks_since_checkpoint_ = 0;
  uint64_t bytes_since_checkpoint_ = 0;
  uint64_t grace_deadline_us_ = 0;

  uint64_t listen_start_us_ = 0;
  uint64_t session_start_us_ = 0;
  uint64_t completion_us_ = 0;
  uint64_t cpu_start_user_ms_ = 0;
  uint64_t cpu_start_sys_ms_ = 0;
  uint64_t last_ndjson_us_ = 0;
  uint64_t last_chunkmap_us_ = 0;
  uint64_t stats_packets_received_ = 0;
  uint64_t stats_bytes_received_ = 0;
  uint64_t stats_duplicates_ = 0;
  uint64_t stats_acks_sent_ = 0;
  uint64_t stats_chunks_resumed_ = 0;
  uint64_t stats_bytes_resumed_ = 0;

  bool prepared_ = false;
  std::atomic<bool> stop_{false};
  std::string stop_reason_;
};

}  // namespace zenlink

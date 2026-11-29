#pragma once

#include <atomic>
#include <cstdint>
#include <deque>
#include <ostream>
#include <string>
#include <unordered_map>
#include <vector>

#include "zenlink/congestion/newreno.hpp"
#include "zenlink/protocol/packet.hpp"
#include "zenlink/reliability/loss_detector.hpp"
#include "zenlink/reliability/rtt.hpp"
#include "zenlink/transfer/file_io.hpp"
#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transport/udp_socket.hpp"
#include "zenlink/utils/logger.hpp"

namespace zenlink {

struct SenderOptions {
  std::string host;
  uint16_t port = 0;
  std::string file;
  uint32_t chunk_size = kDefaultChunkSize;
  uint16_t mtu = kDefaultMtu;
  uint64_t progress_timeout_ms = kDefaultProgressTimeoutMs;
  uint64_t handshake_attempts = kDefaultHandshakeAttempts;
  uint64_t handshake_interval_ms = kDefaultHandshakeIntervalMs;
  // Test hook: stop once this many bytes have been acknowledged, without
  // sending FIN. Zero disables it.
  uint64_t max_bytes = 0;
  bool quiet = false;
  bool progress_ndjson = false;
  uint64_t stats_interval_ms = 250;  // 0 disables periodic events
  LogLevel log_level = LogLevel::Info;
  std::string trace_path;
  // Injected by the CLI. Null means std::cout is used when NDJSON is enabled.
  std::ostream* ndjson_stream = nullptr;
};

struct TransferStats {
  uint64_t file_size = 0;
  uint64_t bytes_transferred = 0;
  uint64_t bytes_resumed = 0;
  uint64_t chunks_resumed = 0;
  uint64_t duplicates = 0;
  uint64_t acks_sent = 0;
  uint64_t duration_ms = 0;
  double throughput_mbps = 0.0;
  uint64_t packets_sent = 0;
  uint64_t packets_acked = 0;
  uint64_t packets_received = 0;
  uint64_t retransmissions = 0;
  uint64_t loss_events = 0;
  uint64_t timeouts = 0;
  uint64_t rtt_ms = 0;
  uint64_t cwnd_bytes = 0;
  uint64_t cpu_user_ms = 0;
  uint64_t cpu_sys_ms = 0;
};

struct TransferResult {
  bool ok = false;
  std::string error;
  TransferStats stats;
};

class SenderSession {
 public:
  SenderSession(SenderOptions options, Logger& logger);
  TransferResult run();
  void request_stop(const std::string& reason = "stopped by request");

 private:
  struct SegmentRef {
    uint64_t chunk = 0;
    uint8_t segment = 0;
  };

  bool open_and_hash(std::string* error);
  bool connect_socket(std::string* error);
  bool handshake(std::string* error);
  void init_plan();
  void apply_bitmap(const BitmapBody& bitmap);
  void process_handshake_packet(const Packet& packet);
  bool send_hello(std::string* error);
  bool send_control(PacketType type, std::vector<uint8_t> payload,
                    uint64_t* sent_pn, std::string* error);

  bool transfer_data(std::string* error);
  bool send_new_data(uint64_t now_us, std::string* error);
  bool transmit(const SegmentRef& ref, bool retransmit, uint64_t now_us,
                std::string* error);
  void process_ack(const Packet& packet, uint64_t now_us);
  void process_lost(std::vector<SentPacket> lost, uint64_t now_us);
  void check_rto(uint64_t now_us);
  void check_time_threshold(uint64_t now_us);
  uint64_t loss_delay_us() const;
  void mark_segment_acked(uint64_t chunk, uint8_t segment);
  bool segment_is_acked(uint64_t chunk, uint8_t segment) const;
  bool chunk_is_complete(uint64_t chunk) const { return chunk_complete_[chunk]; }
  uint64_t chunk_length(uint64_t chunk) const;
  uint32_t segment_length(uint64_t chunk, uint8_t segment) const;
  uint64_t segment_offset(uint64_t chunk, uint8_t segment) const;
  uint64_t window_limit() const;
  bool can_send(size_t bytes) const;
  int poll_timeout_ms(uint64_t now_us) const;
  bool wait_for_fin_ack(std::string* error);
  void log_progress(uint64_t now_us);
  void emit_ndjson_progress(uint64_t now_us, const char* phase);
  void emit_ndjson_chunkmap(uint64_t now_us);
  bool check_stopped(std::string* error);
  std::ostream& ndjson_output();

  SenderOptions options_;
  Logger& logger_;
  UdpSocket socket_;
  FileReader reader_;
  FileMetadata metadata_;
  uint64_t session_id_ = 0;
  uint64_t next_pn_ = 0;
  uint16_t effective_mtu_ = kDefaultMtu;
  size_t seg_max_ = 0;

  std::vector<uint8_t> segment_count_;
  std::vector<uint64_t> segment_acked_;
  std::vector<uint64_t> segment_queued_;
  std::vector<uint8_t> chunk_acked_count_;
  std::vector<bool> chunk_complete_;
  std::vector<bool> chunk_resumed_;
  uint64_t completed_chunks_ = 0;
  uint64_t cpu_start_user_ms_ = 0;
  uint64_t cpu_start_sys_ms_ = 0;
  uint64_t total_segments_ = 0;

  uint64_t next_chunk_ = 0;
  uint8_t next_segment_ = 0;
  std::deque<SegmentRef> retransmit_queue_;
  std::unordered_map<uint64_t, uint8_t> retry_counts_;

  LossDetector loss_;
  RttEstimator rtt_;
  NewReno congestion_;
  uint32_t flow_window_ = static_cast<uint32_t>(kDefaultFlowWindow);
  uint64_t largest_acked_ = 0;
  uint64_t highest_sent_ = 0;
  uint64_t bytes_acked_ = 0;
  uint64_t last_progress_us_ = 0;
  uint64_t start_us_ = 0;
  uint64_t last_log_us_ = 0;
  uint64_t last_ndjson_us_ = 0;
  uint64_t last_chunkmap_us_ = 0;
  uint64_t stats_packets_sent_ = 0;
  uint64_t stats_packets_acked_ = 0;
  uint64_t stats_retransmissions_ = 0;
  uint64_t stats_loss_events_ = 0;
  uint64_t stats_timeouts_ = 0;
  uint64_t bytes_resumed_ = 0;

  bool got_hello_ack_ = false;
  bool ready_seen_ = false;
  bool handshake_ready_ = false;
  bool handshake_failed_ = false;
  std::string handshake_error_;
  std::vector<BitmapBody> pending_bitmaps_;
  std::atomic<bool> stop_{false};
  std::string stop_reason_;
};

}  // namespace zenlink

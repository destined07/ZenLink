#include "zenlink/transport/receiver_session.hpp"

#include <algorithm>
#include <chrono>
#include <cinttypes>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <utility>

#include "zenlink/utils/cancel.hpp"
#include "zenlink/utils/clock.hpp"
#include "zenlink/utils/cpu.hpp"
#include "zenlink/utils/ndjson.hpp"
#include "zenlink/utils/sha256.hpp"

namespace zenlink {
namespace {

constexpr uint64_t kCheckpointIntervalUs = 2'000'000;
constexpr uint64_t kCheckpointBytes = 16ULL * 1024 * 1024;
constexpr uint64_t kPeriodicAckUs = 200'000;
constexpr uint64_t kMinDuplicateAckGapUs = 5'000;
constexpr uint64_t kMaxChunks = 100'000'000;
// Keep the receive drain bounded so ACK timers, checkpoints, idle timeouts,
// and stop requests are still serviced under continuous datagram arrival.
constexpr size_t kMaxDatagramsPerPoll = 64;

uint64_t now_us() {
  static SteadyClock clock;
  return clock.now_us();
}

uint64_t wall_now_us() {
  return static_cast<uint64_t>(
      std::chrono::duration_cast<std::chrono::microseconds>(
          std::chrono::system_clock::now().time_since_epoch())
          .count());
}

}  // namespace

ReceiverSession::ReceiverSession(ReceiverOptions options, Logger& logger)
    : options_(std::move(options)),
      logger_(logger),
      window_(options_.flow_window) {}

void ReceiverSession::request_stop(const std::string& reason) {
  stop_reason_ = reason;
  stop_.store(true, std::memory_order_relaxed);
}

bool ReceiverSession::setup_socket(std::string* error) {
  if (!socket_.open(error)) return false;
  if (!socket_.bind(options_.bind_address, options_.port, error)) return false;
  return true;
}

bool ReceiverSession::setup_output_dir(std::string* error) {
  std::error_code ec;
  if (options_.output_dir.empty()) {
    if (error) *error = "output directory is empty";
    return false;
  }
  std::filesystem::create_directories(options_.output_dir, ec);
  if (ec) {
    if (error) *error = "cannot create output directory: " + ec.message();
    return false;
  }
  if (!std::filesystem::is_directory(options_.output_dir, ec)) {
    if (error) *error = "output path is not a directory";
    return false;
  }
  return true;
}

uint64_t ReceiverSession::chunk_length(uint64_t chunk) const {
  if (chunk + 1 < metadata_.total_chunks) return metadata_.chunk_size;
  const uint64_t start = chunk * metadata_.chunk_size;
  return metadata_.file_size - start;
}

uint8_t ReceiverSession::segment_count_for_chunk(uint64_t chunk) const {
  const uint64_t len = chunk_length(chunk);
  return static_cast<uint8_t>((len + seg_max_ - 1) / seg_max_);
}

uint64_t ReceiverSession::absolute_offset(uint64_t chunk, uint64_t offset) const {
  return chunk * metadata_.chunk_size + offset;
}

bool ReceiverSession::has_received_packet(uint64_t pn) const {
  auto it = received_ranges_.upper_bound(pn);
  if (it == received_ranges_.begin()) return false;
  --it;
  return pn >= it->first && pn <= it->second;
}

void ReceiverSession::record_received_packet(uint64_t pn, uint64_t now) {
  if (largest_received_ > 0 &&
      (pn > largest_received_ + 1 || pn < largest_received_)) {
    out_of_order_pending_ = 1;
  }

  auto next = received_ranges_.upper_bound(pn);
  auto prev = next == received_ranges_.begin() ? received_ranges_.end()
                                                : std::prev(next);
  uint64_t start = pn;
  uint64_t end = pn;
  if (prev != received_ranges_.end() && prev->second + 1 >= start) {
    start = prev->first;
    end = std::max(end, prev->second);
    received_ranges_.erase(prev);
  }
  if (next != received_ranges_.end() && end + 1 >= next->first) {
    end = std::max(end, next->second);
    received_ranges_.erase(next);
  }
  received_ranges_[start] = end;

  // Bound memory. Dropping the oldest ranges only means the sender may have to
  // recover very old losses through its own loss detection; recent ranges are
  // what matter for ACK processing.
  while (received_ranges_.size() > 64) {
    received_ranges_.erase(received_ranges_.begin());
  }

  if (pn > largest_received_) largest_received_ = pn;
  ++ack_pending_;
  if (first_pending_us_ == 0) first_pending_us_ = now;
}

bool ReceiverSession::send_error(const sockaddr_storage& peer, socklen_t peer_len,
                                 uint64_t session_id, ErrorCode code,
                                 const std::string& message) {
  ErrorBody body;
  body.code = code;
  body.message = message;
  Packet packet;
  packet.type = PacketType::Error;
  packet.session_id = session_id;
  packet.packet_number = next_pn_++;
  packet.payload = body.serialize();
  std::vector<uint8_t> wire;
  try {
    wire = packet.serialize(options_.mtu);
  } catch (const std::exception&) {
    return false;
  }
  logger_.event("error_sent", {{"code", static_cast<int64_t>(code)},
                               {"message", message}});
  // A connected socket can only send to its peer. Temporarily disconnect for
  // the rare case of rejecting a different sender (BUSY / bad metadata).
  const bool other_peer =
      socket_.connected() && !endpoint_equal(peer, peer_);
  if (other_peer) socket_.disconnect_peer();
  const bool ok =
      socket_.send_datagram_to(wire.data(), wire.size(), peer, peer_len, nullptr);
  if (other_peer) {
    socket_.connect_peer(peer_, peer_len_, nullptr);
  }
  return ok;
}

bool ReceiverSession::send_control(PacketType type, std::vector<uint8_t> payload,
                                   uint64_t session_id, uint16_t mtu,
                                   std::string* error) {
  Packet packet;
  packet.type = type;
  packet.session_id = session_id;
  packet.packet_number = next_pn_++;
  packet.payload = std::move(payload);
  std::vector<uint8_t> wire;
  try {
    wire = packet.serialize(mtu);
  } catch (const std::exception& e) {
    if (error) *error = e.what();
    return false;
  }
  logger_.event("packet_sent",
                {{"type", static_cast<int64_t>(type)},
                 {"packet_number", packet.packet_number},
                 {"bytes", static_cast<uint64_t>(wire.size())}});
  return socket_.send_datagram_to(wire.data(), wire.size(), peer_, peer_len_, error);
}

void ReceiverSession::send_handshake() {
  HelloAckBody ack;
  ack.flow_window = static_cast<uint32_t>(window_.advertised());
  ack.max_datagram = effective_mtu_;
  ack.flags = completed_chunks_ > 0 ? kFlagResume : 0;
  std::string error;
  if (!send_control(PacketType::HelloAck, ack.serialize(), session_id_,
                    effective_mtu_, &error)) {
    fatal_error_ = "failed to send HELLO_ACK: " + error;
    return;
  }

  if (completed_chunks_ > 0) {
    const size_t max_bits = (effective_mtu_ - kFixedHeaderSize - 12 -
                             kPacketTrailerSize) * 8;
    for (uint64_t start = 0; start < metadata_.total_chunks; start += max_bits) {
      const uint32_t count = static_cast<uint32_t>(
          std::min<uint64_t>(max_bits, metadata_.total_chunks - start));
      BitmapBody bitmap;
      bitmap.start_chunk = start;
      bitmap.chunk_count = count;
      bitmap.bits.assign((count + 7) / 8, 0);
      bool any = false;
      for (uint32_t i = 0; i < count; ++i) {
        if (resume_.has_chunk(start + i)) {
          bitmap.bits[i / 8] |= static_cast<uint8_t>(1U << (i % 8));
          any = true;
        }
      }
      if (!any) continue;
      if (!send_control(PacketType::Bitmap, bitmap.serialize(), session_id_,
                        effective_mtu_, &error)) {
        fatal_error_ = "failed to send resume bitmap: " + error;
        return;
      }
    }
  }

  if (!send_control(PacketType::Ready, {}, session_id_, effective_mtu_, &error)) {
    fatal_error_ = "failed to send READY: " + error;
  }
}

bool ReceiverSession::begin_session(const FileMetadata& metadata,
                                    const sockaddr_storage& peer,
                                    socklen_t peer_len, uint64_t session_id,
                                    uint64_t now, ErrorCode* error_code,
                                    std::string* error) {
  auto fail = [&](ErrorCode code, const std::string& message) {
    if (error_code) *error_code = code;
    if (error) *error = message;
    return false;
  };

  if (metadata.file_size > options_.max_file_size) {
    return fail(ErrorCode::FileTooLarge,
                "file exceeds receiver maximum size (" +
                    std::to_string(options_.max_file_size) + " bytes)");
  }
  if (metadata.total_chunks > kMaxChunks) {
    return fail(ErrorCode::FileTooLarge, "too many chunks for this receiver");
  }
  const uint16_t effective_mtu =
      std::min<uint16_t>(options_.mtu, metadata.max_datagram);
  if (effective_mtu < kMinMtu) {
    return fail(ErrorCode::BadMetadata, "datagram size too small");
  }
  if (!valid_chunk_size(metadata.chunk_size, effective_mtu)) {
    return fail(ErrorCode::BadMetadata,
                "chunk size is invalid for the negotiated datagram size");
  }

  // A window smaller than one chunk cannot make progress: the sender would
  // stop after its first segment while the receiver waits for the rest of the
  // chunk. Advertise at least one chunk so flow control remains safe without
  // creating a deadlock.
  const uint64_t effective_window =
      std::max<uint64_t>(options_.flow_window, metadata.chunk_size);
  if (effective_window != options_.flow_window) {
    logger_.info("flow window raised from " +
                 std::to_string(options_.flow_window) + " to " +
                 std::to_string(effective_window) + " bytes (one chunk)");
  }
  window_.set_capacity(effective_window);

  metadata_ = metadata;
  effective_mtu_ = effective_mtu;
  seg_max_ = max_data_payload(effective_mtu_);
  session_id_ = session_id;
  peer_ = peer;
  peer_len_ = peer_len;

  // Connected UDP avoids a per-datagram route lookup, which dominates ACK
  // sending cost on macOS. It also makes the kernel drop datagrams from other
  // endpoints for the rest of the session.
  if (!socket_.connect_peer(peer_, peer_len_, error)) {
    if (error_code) *error_code = ErrorCode::Internal;
    return false;
  }

  final_path_ = (std::filesystem::path(options_.output_dir) /
                 metadata_.filename).string();
  part_path_ = part_path_for(options_.output_dir, metadata_.filename);
  meta_path_ = meta_path_for(options_.output_dir, metadata_.filename);

  if (path_exists(final_path_) && !options_.overwrite) {
    return fail(ErrorCode::FileExists,
                "destination file already exists: " + final_path_);
  }

  ResumeState state;
  bool resumed = false;
  const bool meta_exists = path_exists(meta_path_);
  const bool part_exists = path_exists(part_path_);

  if (options_.overwrite) {
    remove_file_if_exists(meta_path_);
    remove_file_if_exists(part_path_);
  } else if (meta_exists) {
    std::string load_error;
    if (!ResumeStore::load(meta_path_, &state, &load_error)) {
      return fail(ErrorCode::MetadataMismatch,
                  "cannot resume existing partial transfer: " + load_error);
    }
    if (state.metadata.transfer_id != metadata_.transfer_id) {
      return fail(ErrorCode::MetadataMismatch,
                  "existing partial transfer has different metadata; "
                  "remove it or use --overwrite");
    }
    uint64_t existing_size = 0;
    if (!part_exists || !file_size_of(part_path_, &existing_size) ||
        existing_size != metadata_.file_size) {
      return fail(ErrorCode::MetadataMismatch,
                  "partial file is missing or has the wrong size");
    }
    resumed = true;
  } else if (part_exists) {
    return fail(ErrorCode::MetadataMismatch,
                "partial file exists without resume metadata; "
                "remove it or use --overwrite");
  }

  if (resumed) {
    if (!writer_.open(part_path_, metadata_.file_size, false, error)) {
      if (error_code) *error_code = ErrorCode::Internal;
      return false;
    }
  } else {
    state = ResumeState{};
    state.metadata = metadata_;
    state.ensure_bitmap();
    if (!writer_.open(part_path_, metadata_.file_size, true, error)) {
      if (error_code) *error_code = ErrorCode::Internal;
      return false;
    }
    if (!writer_.sync(error)) {
      if (error_code) *error_code = ErrorCode::Internal;
      return false;
    }
    if (!ResumeStore::save_atomic(meta_path_, state, error)) {
      if (error_code) *error_code = ErrorCode::Internal;
      return false;
    }
  }

  resume_ = std::move(state);
  completed_chunks_ = resume_.completed_chunks();
  stats_chunks_resumed_ = completed_chunks_;
  stats_bytes_resumed_ = resume_.completed_bytes();
  partial_chunks_.clear();
  partial_bytes_total_ = 0;
  window_.set_buffered(0);
  received_ranges_.clear();
  largest_received_ = 0;
  ack_pending_ = 0;
  first_pending_us_ = 0;
  out_of_order_pending_ = 0;
  last_ack_us_ = now;
  chunks_since_checkpoint_ = 0;
  bytes_since_checkpoint_ = 0;
  last_checkpoint_us_ = now;
  last_packet_us_ = now;
  completed_ = false;
  final_ok_ = false;
  final_error_.clear();
  cached_fin_ack_.reset();
  session_start_us_ = now;
  completion_us_ = 0;
  active_ = true;

  logger_.info("accepted transfer: " + metadata_.filename + " (" +
               std::to_string(metadata_.file_size) + " bytes, " +
               std::to_string(metadata_.total_chunks) + " chunks)");
  if (completed_chunks_ > 0) {
    logger_.info("resuming at " + std::to_string(completed_chunks_) +
                 " chunks (" + std::to_string(stats_bytes_resumed_) +
                 " bytes already durable)");
  }
  send_handshake();
  return true;
}

void ReceiverSession::handle_hello(const Packet& packet,
                                   const sockaddr_storage& peer,
                                   socklen_t peer_len, uint64_t now) {
  std::string parse_error;
  auto metadata = FileMetadata::parse(packet.payload, &parse_error);
  if (!metadata) {
    send_error(peer, peer_len, packet.session_id, ErrorCode::BadMetadata,
               "invalid metadata: " + parse_error);
    return;
  }

  if (active_) {
    if (packet.session_id == session_id_) {
      if (!completed_) {
        last_packet_us_ = now;
        send_handshake();
      } else if (cached_fin_ack_) {
        send_control(PacketType::FinAck, cached_fin_ack_->serialize(), session_id_,
                     effective_mtu_, nullptr);
      }
    } else {
      send_error(peer, peer_len, packet.session_id, ErrorCode::Busy,
                 "receiver is busy with another session");
    }
    return;
  }

  ErrorCode code = ErrorCode::Internal;
  std::string error;
  if (!begin_session(*metadata, peer, peer_len, packet.session_id, now, &code,
                     &error)) {
    logger_.warn("rejected transfer: " + error);
    send_error(peer, peer_len, packet.session_id, code, error);
  }
}

void ReceiverSession::handle_data(const Packet& packet, uint64_t now) {
  if (!active_ || completed_) return;
  auto body = DataBody::parse(packet.payload);
  if (!body) return;
  if (body->chunk_index >= metadata_.total_chunks) return;
  const uint64_t chunk_len = chunk_length(body->chunk_index);
  // An empty segment at offset == chunk_len must never count toward a chunk.
  if (body->data.empty() || body->offset >= chunk_len) return;
  if (body->offset % seg_max_ != 0) return;
  const uint64_t expected =
      std::min<uint64_t>(seg_max_, chunk_len - body->offset);
  if (body->data.size() != expected) return;
  const uint8_t segment =
      static_cast<uint8_t>(body->offset / seg_max_);
  const uint8_t expected_segments = segment_count_for_chunk(body->chunk_index);
  if (segment >= expected_segments || segment >= kMaxSegmentsPerChunk) return;

  if (has_received_packet(packet.packet_number)) {
    ++stats_duplicates_;
    logger_.event("duplicate_packet",
                  {{"packet_number", packet.packet_number}});
    if (now - last_ack_us_ >= kMinDuplicateAckGapUs) send_ack(now);
    return;
  }

  if (resume_.has_chunk(body->chunk_index)) {
    record_received_packet(packet.packet_number, now);
    ++stats_duplicates_;
    return;
  }

  const uint64_t mask = 1ULL << segment;
  auto existing = partial_chunks_.find(body->chunk_index);
  if (existing != partial_chunks_.end() && (existing->second.bits & mask)) {
    record_received_packet(packet.packet_number, now);
    ++stats_duplicates_;
    logger_.event("duplicate_segment",
                  {{"chunk", body->chunk_index},
                   {"offset", body->offset}});
    return;
  }

  // Enforce the locally advertised window before buffering new bytes. A drop
  // is not recorded in the ACK ranges, so the sender will retransmit it once
  // the checkpoint frees window space.
  if (!window_.can_accept(body->data.size())) {
    if (now - last_ack_us_ >= kMinDuplicateAckGapUs) send_ack(now);
    return;
  }

  record_received_packet(packet.packet_number, now);
  last_packet_us_ = now;

  auto [it, inserted] = partial_chunks_.try_emplace(body->chunk_index);
  PartialChunk& partial = it->second;
  if (inserted) partial.data.resize(static_cast<size_t>(chunk_len));

  std::memcpy(partial.data.data() + body->offset, body->data.data(),
              body->data.size());
  partial.bits |= mask;
  partial.bytes += body->data.size();
  partial_bytes_total_ += body->data.size();
  window_.on_bytes_received(body->data.size());
  ++stats_packets_received_;
  stats_bytes_received_ += body->data.size();

  logger_.event("packet_received",
                {{"type", "data"},
                 {"packet_number", packet.packet_number},
                 {"chunk", body->chunk_index},
                 {"offset", body->offset},
                 {"bytes", static_cast<uint64_t>(body->data.size())}});

  if (__builtin_popcountll(partial.bits) == expected_segments) {
    // One syscall per completed chunk instead of one per segment.
    std::string write_error;
    if (!writer_.write_at(absolute_offset(body->chunk_index, 0),
                          partial.data.data(), partial.data.size(),
                          &write_error)) {
      fatal_error_ = write_error;
      return;
    }
    resume_.set_chunk(body->chunk_index);
    ++completed_chunks_;
    ++chunks_since_checkpoint_;
    bytes_since_checkpoint_ += chunk_len;
    // The chunk has left the out-of-order buffer, so return its bytes to the
    // advertised flow window.
    window_.on_bytes_committed(chunk_len);
    partial_bytes_total_ -= partial.bytes;
    partial_chunks_.erase(it);
    logger_.event("chunk_complete",
                  {{"chunk", body->chunk_index},
                   {"completed", completed_chunks_},
                   {"total", metadata_.total_chunks}});
    if (completed_chunks_ == metadata_.total_chunks) {
      logger_.info("all chunks received; awaiting FIN");
      // Do not make the sender wait for the periodic ACK timer after the final
      // data packet; the transfer is complete from the receiver's perspective.
      send_ack(now);
      return;
    }
  }

  const bool ack_due =
      out_of_order_pending_ != 0 || ack_pending_ >= 2 ||
      (first_pending_us_ != 0 &&
       now - first_pending_us_ >= options_.ack_delay_ms * 1000);
  if (ack_due) send_ack(now);
}

void ReceiverSession::send_ack(uint64_t now) {
  Packet packet;
  packet.type = PacketType::Ack;
  packet.session_id = session_id_;
  packet.packet_number = next_pn_++;
  packet.ack_largest = largest_received_;
  if (first_pending_us_ != 0 && now >= first_pending_us_) {
    packet.ack_delay_us =
        static_cast<uint32_t>(std::min<uint64_t>(now - first_pending_us_, 1'000'000));
  }
  for (auto it = received_ranges_.rbegin();
       it != received_ranges_.rend() && packet.ack_ranges.size() < kMaxAckRanges;
       ++it) {
    packet.ack_ranges.push_back(AckRange{it->first, it->second});
  }
  AckBody body;
  body.flow_window = static_cast<uint32_t>(window_.advertised());
  packet.payload = body.serialize();

  std::vector<uint8_t> wire;
  try {
    wire = packet.serialize(effective_mtu_);
  } catch (const std::exception& e) {
    fatal_error_ = std::string("failed to serialize ACK: ") + e.what();
    return;
  }
  if (!socket_.send_datagram_to(wire.data(), wire.size(), peer_, peer_len_,
                                nullptr)) {
    // A send failure here is not fatal; the sender's RTO will retry and a
    // later ACK will carry the updated state.
    logger_.debug("ACK send failed");
    return;
  }
  ++stats_acks_sent_;
  ack_pending_ = 0;
  first_pending_us_ = 0;
  out_of_order_pending_ = 0;
  last_ack_us_ = now;
  logger_.event("ack_sent",
                {{"ranges", packet.ack_ranges.size()},
                 {"largest", largest_received_},
                 {"flow_window", static_cast<uint64_t>(body.flow_window)}});
}

bool ReceiverSession::checkpoint(std::string* error) {
  if (!active_ || !writer_.is_open()) return true;
  if (!writer_.sync(error)) return false;
  if (!ResumeStore::save_atomic(meta_path_, resume_, error)) return false;
  window_.set_buffered(partial_bytes_total_);
  chunks_since_checkpoint_ = 0;
  bytes_since_checkpoint_ = 0;
  last_checkpoint_us_ = now_us();
  logger_.event("checkpoint",
                {{"completed_chunks", completed_chunks_},
                 {"total_chunks", metadata_.total_chunks},
                 {"buffered", partial_bytes_total_}});
  return true;
}

bool ReceiverSession::finalize(std::string* error) {
  if (completed_chunks_ < metadata_.total_chunks) {
    if (error) *error = "cannot finalize: chunks are still missing";
    return false;
  }
  if (!checkpoint(error)) return false;
  if (!writer_.close(error)) return false;

  Sha256Digest digest{};
  std::string hash_error;
  if (!sha256_file(part_path_, &digest, &hash_error)) {
    if (error) *error = hash_error;
    return false;
  }
  uint64_t size = 0;
  const bool size_ok =
      file_size_of(part_path_, &size) && size == metadata_.file_size;
  const bool hash_ok = digest == metadata_.sha256;

  FinAckBody ack;
  if (size_ok && hash_ok) {
    std::string rename_error;
    if (!atomic_rename(part_path_, final_path_, &rename_error)) {
      ack.status = FinStatus::Incomplete;
      ack.message = "finalize failed: " + rename_error;
      final_ok_ = false;
      final_error_ = ack.message;
    } else {
      fsync_directory(options_.output_dir, nullptr);
      remove_file_if_exists(meta_path_);
      ack.status = FinStatus::Ok;
      final_ok_ = true;
      final_error_.clear();
    }
  } else {
    ack.status = FinStatus::HashMismatch;
    ack.message = "SHA-256 mismatch";
    final_ok_ = false;
    final_error_ = "SHA-256 verification failed (expected " +
                   hex_digest(metadata_.sha256) + ", got " +
                   hex_digest(digest) + ")";
    logger_.error(final_error_);
  }

  cached_fin_ack_ = ack;
  completed_ = true;
  completion_us_ = now_us();
  grace_deadline_us_ = completion_us_ + options_.completion_grace_ms * 1000;
  send_control(PacketType::FinAck, ack.serialize(), session_id_, effective_mtu_,
               nullptr);
  // The bulk path is done. Releasing the connection lets a different sender
  // receive a BUSY error during the post-completion grace period instead of
  // being silently filtered by the kernel.
  socket_.disconnect_peer();
  logger_.event("complete",
                {{"ok", final_ok_},
                 {"bytes", metadata_.file_size},
                 {"error", final_error_}});
  if (final_ok_) {
    logger_.info("verified SHA-256 and saved " + final_path_);
  }
  return final_ok_;
}

void ReceiverSession::handle_fin(const Packet& packet, uint64_t now) {
  (void)packet;
  (void)now;
  if (!active_) return;
  if (completed_) {
    if (cached_fin_ack_) {
      send_control(PacketType::FinAck, cached_fin_ack_->serialize(), session_id_,
                   effective_mtu_, nullptr);
    }
    return;
  }
  if (completed_chunks_ < metadata_.total_chunks) {
    FinAckBody ack;
    ack.status = FinStatus::Incomplete;
    ack.message = "missing " +
                  std::to_string(metadata_.total_chunks - completed_chunks_) +
                  " chunks";
    send_control(PacketType::FinAck, ack.serialize(), session_id_, effective_mtu_,
                 nullptr);
    return;
  }
  std::string error;
  if (!finalize(&error)) {
    logger_.error("finalize failed: " + error);
  }
}

void ReceiverSession::handle_packet(const Packet& packet,
                                    const sockaddr_storage& peer,
                                    socklen_t peer_len, uint64_t now) {
  if (!active_) {
    if (packet.type == PacketType::Hello) {
      handle_hello(packet, peer, peer_len, now);
    }
    return;
  }

  if (packet.session_id != session_id_) {
    if (packet.type == PacketType::Hello && !completed_) {
      send_error(peer, peer_len, packet.session_id, ErrorCode::Busy,
                 "receiver is busy with another session");
    }
    return;
  }
  if (!endpoint_equal(peer_, peer)) return;

  last_packet_us_ = now;
  switch (packet.type) {
    case PacketType::Hello:
      if (!completed_) send_handshake();
      else if (cached_fin_ack_) {
        send_control(PacketType::FinAck, cached_fin_ack_->serialize(), session_id_,
                     effective_mtu_, nullptr);
      }
      break;
    case PacketType::Data:
      handle_data(packet, now);
      break;
    case PacketType::Fin:
      handle_fin(packet, now);
      break;
    default:
      break;
  }
}

void ReceiverSession::fill_stats(ReceiverResult* result) const {
  result->stats.file_size = metadata_.file_size;
  result->stats.bytes_transferred = stats_bytes_received_;
  result->stats.bytes_resumed = stats_bytes_resumed_;
  result->stats.chunks_resumed = stats_chunks_resumed_;
  result->stats.packets_received = stats_packets_received_;
  result->stats.duplicates = stats_duplicates_;
  result->stats.acks_sent = stats_acks_sent_;
  const uint64_t end =
      completed_ && completion_us_ != 0 ? completion_us_ : now_us();
  const uint64_t start = session_start_us_ != 0 ? session_start_us_ : end;
  result->stats.duration_ms = end > start ? (end - start) / 1000 : 0;
  result->stats.throughput_mbps =
      end > start ? static_cast<double>(stats_bytes_received_) * 8.0 /
                        static_cast<double>(end - start)
                  : 0.0;
  const CpuTimes cpu = process_cpu_times();
  result->stats.cpu_user_ms = cpu.user_ms;
  result->stats.cpu_sys_ms = cpu.sys_ms;
}

std::ostream& ReceiverSession::ndjson_output() {
  return options_.ndjson_stream != nullptr ? *options_.ndjson_stream : std::cout;
}

void ReceiverSession::emit_ndjson_progress(uint64_t now_us) {
  if (!options_.progress_ndjson || (!active_ && !completed_)) return;
  if (options_.stats_interval_ms > 0 &&
      last_ndjson_us_ != 0 &&
      now_us - last_ndjson_us_ < options_.stats_interval_ms * 1000) {
    return;
  }
  last_ndjson_us_ = now_us;

  const uint64_t total = metadata_.file_size;
  const uint64_t delivered = stats_bytes_received_ + stats_bytes_resumed_;
  const double pct = total == 0 ? 100.0
                                : 100.0 * static_cast<double>(delivered) /
                                      static_cast<double>(total);
  const uint64_t base = session_start_us_ != 0 ? session_start_us_ : listen_start_us_;
  const uint64_t elapsed_us = now_us > base ? now_us - base : 0;
  const double mbps =
      elapsed_us == 0 ? 0.0
                      : static_cast<double>(stats_bytes_received_) * 8.0 /
                            static_cast<double>(elapsed_us);
  const CpuTimes cpu = process_cpu_times();

  std::ostringstream os;
  os << "{\"ts_us\":" << wall_now_us()
     << ",\"event\":\"progress\",\"protocol\":\"zenlink\",\"role\":\"receiver\""
     << ",\"status\":\"running\",\"phase\":"
     << json_string(completed_ ? "complete" : (active_ ? "transfer" : "listening"))
     << ",\"session_id\":" << session_id_
     << ",\"elapsed_ms\":" << elapsed_us / 1000
     << ",\"file_size\":" << total
     << ",\"bytes\":" << stats_bytes_received_
     << ",\"bytes_resumed\":" << stats_bytes_resumed_
     << ",\"chunks_resumed\":" << stats_chunks_resumed_
     << ",\"progress_percent\":" << json_double(pct)
     << ",\"throughput_mbps\":" << json_double(mbps)
     << ",\"completed_chunks\":" << completed_chunks_
     << ",\"total_chunks\":" << metadata_.total_chunks
     << ",\"packets_received\":" << stats_packets_received_
     << ",\"duplicates\":" << stats_duplicates_
     << ",\"acks_sent\":" << stats_acks_sent_
     << ",\"buffered_bytes\":" << partial_bytes_total_
     << ",\"flow_window_bytes\":" << window_.advertised()
     << ",\"cpu_user_ms\":" << (cpu.user_ms > cpu_start_user_ms_
                                    ? cpu.user_ms - cpu_start_user_ms_
                                    : 0)
     << ",\"cpu_sys_ms\":" << (cpu.sys_ms > cpu_start_sys_ms_
                                   ? cpu.sys_ms - cpu_start_sys_ms_
                                   : 0)
     << "}";
  emit_ndjson(ndjson_output(), os.str());
}

void ReceiverSession::emit_ndjson_chunkmap(uint64_t now_us) {
  if (!options_.progress_ndjson || (!active_ && !completed_) ||
      metadata_.total_chunks == 0 ||
      resume_.bitmap.size() * 8 < metadata_.total_chunks) {
    return;
  }
  if (options_.stats_interval_ms > 0 &&
      last_chunkmap_us_ != 0 &&
      now_us - last_chunkmap_us_ < options_.stats_interval_ms * 1000) {
    return;
  }
  last_chunkmap_us_ = now_us;

  const size_t total = static_cast<size_t>(metadata_.total_chunks);
  std::vector<bool> complete(total, false);
  std::vector<bool> resumed(total, false);
  std::vector<bool> partial(total, false);
  for (size_t i = 0; i < total; ++i) {
    complete[i] = resume_.has_chunk(static_cast<uint64_t>(i));
    resumed[i] = complete[i];
  }
  for (const auto& entry : partial_chunks_) {
    if (entry.first < total) partial[static_cast<size_t>(entry.first)] = true;
  }
  const size_t resumed_chunks =
      static_cast<size_t>(std::count(resumed.begin(), resumed.end(), true));
  bool complete_truncated = false;
  bool resumed_truncated = false;
  bool partial_truncated = false;
  const std::string complete_ranges =
      json_chunk_ranges(complete, 256, &complete_truncated);
  const std::string resumed_ranges =
      json_chunk_ranges(resumed, 256, &resumed_truncated);
  const std::string partial_ranges =
      json_chunk_ranges(partial, 256, &partial_truncated);

  std::ostringstream os;
  os << "{\"ts_us\":" << wall_now_us()
     << ",\"event\":\"chunkmap\",\"protocol\":\"zenlink\",\"role\":\"receiver\""
     << ",\"session_id\":" << session_id_
     << ",\"chunk_size\":" << metadata_.chunk_size
     << ",\"total_chunks\":" << total
     << ",\"completed_chunks\":" << completed_chunks_
     << ",\"resumed_chunks\":" << resumed_chunks
     << ",\"complete\":" << complete_ranges
     << ",\"resumed\":" << resumed_ranges
     << ",\"partial\":" << partial_ranges
     << ",\"truncated\":" << (complete_truncated || resumed_truncated ||
                              partial_truncated ? "true" : "false")
     << "}";
  emit_ndjson(ndjson_output(), os.str());
}

bool ReceiverSession::prepare(std::string* error) {
  if (prepared_) return true;
  if (options_.mtu < kMinMtu || options_.mtu > kMaxMtu) {
    if (error) *error = "invalid MTU (must be between 256 and 9000)";
    return false;
  }
  if (options_.flow_window == 0 ||
      options_.flow_window > 0xFFFFFFFFULL) {
    if (error) *error = "flow window must be between 1 and 4294967295 bytes";
    return false;
  }
  if (!setup_socket(error)) return false;
  if (!setup_output_dir(error)) return false;
  prepared_ = true;
  return true;
}

ReceiverResult ReceiverSession::run() {
  ReceiverResult result;
  const CpuTimes cpu_start = process_cpu_times();
  cpu_start_user_ms_ = cpu_start.user_ms;
  cpu_start_sys_ms_ = cpu_start.sys_ms;
  listen_start_us_ = now_us();
  std::string error;

  if (!prepare(&error)) {
    result.error = error;
    return result;
  }
  result.bound_port = socket_.local_port();
  if (options_.progress_ndjson) {
    std::ostringstream listen;
    listen << "{\"ts_us\":" << wall_now_us()
           << ",\"event\":\"listening\",\"protocol\":\"zenlink\""
           << ",\"role\":\"receiver\",\"bound_port\":" << result.bound_port
           << ",\"bind\":" << json_string(options_.bind_address) << "}";
    emit_ndjson(ndjson_output(), listen.str());
  }

  logger_.info("listening on " + options_.bind_address + ":" +
               std::to_string(result.bound_port) + ", output " +
               options_.output_dir);

  const uint64_t idle_timeout_us = options_.idle_timeout_ms * 1000;
  bool fatal = false;

  for (;;) {
    const uint64_t now = now_us();
    if (cancel_requested()) {
      request_stop(cancel_reason());
    }
    if (stop_.load(std::memory_order_relaxed)) {
      if (active_ && !completed_) checkpoint(nullptr);
      if (completed_) {
        result.ok = final_ok_;
        result.error = final_error_;
      } else {
        result.error = stop_reason_.empty() ? "stopped by request" : stop_reason_;
      }
      break;
    }

    if (completed_) {
      if (now >= grace_deadline_us_) {
        result.ok = final_ok_;
        result.error = final_error_;
        break;
      }
    } else if (active_) {
      if (now - last_packet_us_ > idle_timeout_us) {
        checkpoint(nullptr);
        result.error = "session idle timeout";
        break;
      }
      if (chunks_since_checkpoint_ > 0 &&
          (now - last_checkpoint_us_ >= kCheckpointIntervalUs ||
           bytes_since_checkpoint_ >= kCheckpointBytes)) {
        // Tell the sender what has been received before an fsync stalls this
        // loop, so it does not mistake the stall for packet loss.
        if (ack_pending_ > 0 || now - last_ack_us_ >= kPeriodicAckUs) {
          send_ack(now);
        }
        if (!checkpoint(&error)) {
          result.error = error;
          break;
        }
      }
      if (now - last_ack_us_ >= kPeriodicAckUs) send_ack(now);
      if (first_pending_us_ != 0 &&
          now - first_pending_us_ >= options_.ack_delay_ms * 1000) {
        send_ack(now);
      }
    } else {
      if (now - listen_start_us_ > idle_timeout_us) {
        result.error = "no incoming transfer before idle timeout";
        break;
      }
    }

    if (!fatal_error_.empty()) {
      result.error = fatal_error_;
      break;
    }

    emit_ndjson_progress(now);
    emit_ndjson_chunkmap(now);
    const int ready = socket_.wait_readable(10);
    if (ready < 0) {
      result.error = "socket poll failed";
      break;
    }
    if (ready == 0) continue;

    uint8_t buffer[65536];
    size_t drained = 0;
    for (;;) {
      sockaddr_storage peer{};
      socklen_t peer_len = 0;
      const ssize_t n = socket_.receive_datagram(buffer, sizeof(buffer), &peer,
                                                 &peer_len, &error);
      if (n == -1) break;
      if (n == -2) {
        result.error = error;
        fatal = true;
        break;
      }
      auto packet = Packet::parse(buffer, static_cast<size_t>(n));
      if (packet) {
        handle_packet(*packet, peer, peer_len, now_us());
        if (!fatal_error_.empty()) {
          fatal = true;
          break;
        }
      }
      if (++drained >= kMaxDatagramsPerPoll) break;
    }
    if (fatal) {
      result.error = fatal_error_.empty() ? error : fatal_error_;
      break;
    }

    // Enforce the maximum ACK delay even when the drain loop above did not
    // send one (for example, a single out-of-order packet arrived).
    const uint64_t after = now_us();
    if (active_ && !completed_ && first_pending_us_ != 0 &&
        after - first_pending_us_ >= options_.ack_delay_ms * 1000) {
      send_ack(after);
    }
    emit_ndjson_progress(after);
    emit_ndjson_chunkmap(after);
  }

  if (active_ && !completed_ && writer_.is_open()) checkpoint(nullptr);

  fill_stats(&result);
  const CpuTimes cpu_end = process_cpu_times();
  result.stats.cpu_user_ms = cpu_end.user_ms - cpu_start_user_ms_;
  result.stats.cpu_sys_ms = cpu_end.sys_ms - cpu_start_sys_ms_;
  emit_ndjson_progress(now_us());
  emit_ndjson_chunkmap(now_us());

  if (result.ok) {
    logger_.info("transfer complete: " + std::to_string(result.stats.bytes_transferred) +
                 " bytes received in " + std::to_string(result.stats.duration_ms) +
                 " ms");
  } else if (!result.error.empty()) {
    logger_.error(result.error);
  }
  return result;
}

}  // namespace zenlink

#include "zenlink/transport/sender_session.hpp"

#include <sodium.h>

#include <algorithm>
#include <chrono>
#include <cinttypes>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <limits>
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

constexpr uint64_t kPollSliceMs = 50;
constexpr uint64_t kFinRetryMs = 500;
constexpr uint64_t kProgressLogMs = 1000;
// Send in bounded bursts so acknowledgements are processed between batches.
// This keeps RTT samples meaningful and avoids overflowing socket buffers.
constexpr size_t kMaxSegmentsPerBurst = 64;

uint64_t mask_for(uint8_t n) {
  if (n >= 64) return ~0ULL;
  return (1ULL << n) - 1ULL;
}

uint64_t now_us(const Clock& clock) { return clock.now_us(); }

uint64_t wall_now_us() {
  return static_cast<uint64_t>(
      std::chrono::duration_cast<std::chrono::microseconds>(
          std::chrono::system_clock::now().time_since_epoch())
          .count());
}

}  // namespace

SenderSession::SenderSession(SenderOptions options, Logger& logger)
    : options_(std::move(options)),
      logger_(logger),
      congestion_(max_data_payload(options_.mtu)) {
  if (sodium_init() < 0) {
    throw std::runtime_error("libsodium initialization failed");
  }
}

bool SenderSession::open_and_hash(std::string* error) {
  if (!reader_.open(options_.file, error)) return false;
  if (!build_file_metadata(options_.file, options_.chunk_size, options_.mtu,
                           &metadata_, error)) {
    return false;
  }
  if (metadata_.file_size != reader_.size()) {
    if (error) *error = "input file changed while being read";
    return false;
  }
  logger_.info("file: " + metadata_.filename + " (" +
               std::to_string(metadata_.file_size) + " bytes, sha256 " +
               hex_digest(metadata_.sha256).substr(0, 16) + "...)");
  return true;
}

bool SenderSession::connect_socket(std::string* error) {
  if (!socket_.open(error)) return false;
  if (!socket_.connect(options_.host, options_.port, error)) return false;
  logger_.info("target " + options_.host + ":" + std::to_string(options_.port));
  return true;
}

bool SenderSession::send_hello(std::string* error) {
  Packet p;
  p.type = PacketType::Hello;
  p.session_id = session_id_;
  p.packet_number = next_pn_++;
  p.payload = metadata_.serialize();
  std::vector<uint8_t> wire;
  try {
    wire = p.serialize(options_.mtu);
  } catch (const std::exception& e) {
    if (error) *error = e.what();
    return false;
  }
  logger_.event("packet_sent", {{"type", "hello"},
                                {"packet_number", p.packet_number},
                                {"bytes", static_cast<uint64_t>(wire.size())}});
  return socket_.send_datagram(wire.data(), wire.size(), error);
}

bool SenderSession::send_control(PacketType type, std::vector<uint8_t> payload,
                                 uint64_t* sent_pn, std::string* error) {
  Packet p;
  p.type = type;
  p.session_id = session_id_;
  p.packet_number = next_pn_++;
  p.payload = std::move(payload);
  if (sent_pn) *sent_pn = p.packet_number;
  std::vector<uint8_t> wire;
  try {
    wire = p.serialize(effective_mtu_);
  } catch (const std::exception& e) {
    if (error) *error = e.what();
    return false;
  }
  logger_.event("packet_sent", {{"type", static_cast<int64_t>(type)},
                                {"packet_number", p.packet_number},
                                {"bytes", static_cast<uint64_t>(wire.size())}});
  return socket_.send_datagram(wire.data(), wire.size(), error);
}

bool SenderSession::handshake(std::string* error) {
  const uint64_t interval_us = options_.handshake_interval_ms * 1000;
  SteadyClock clock;
  for (uint64_t attempt = 0; attempt < options_.handshake_attempts; ++attempt) {
    if (check_stopped(error)) return false;
    if (!send_hello(error)) return false;
    const uint64_t end = clock.now_us() + interval_us;
    while (clock.now_us() < end) {
      if (check_stopped(error)) return false;
      const uint64_t remaining_us = end - clock.now_us();
      const int timeout_ms =
          static_cast<int>(std::min<uint64_t>((remaining_us + 999) / 1000, 1000));
      const int ready = socket_.wait_readable(timeout_ms);
      if (ready < 0) {
        if (error) *error = "socket poll failed during handshake";
        return false;
      }
      if (ready == 0) continue;
      uint8_t buffer[65536];
      for (;;) {
        sockaddr_storage peer{};
        socklen_t peer_len = 0;
        const ssize_t n = socket_.receive_datagram(buffer, sizeof(buffer), &peer,
                                                   &peer_len, error);
        if (n == -1) break;
        if (n == -2) return false;
        auto packet = Packet::parse(buffer, static_cast<size_t>(n));
        if (!packet) continue;
        if (packet->session_id != session_id_) continue;
        if (packet->type == PacketType::HelloAck) {
          auto body = HelloAckBody::parse(packet->payload);
          if (!body) continue;
          if (!got_hello_ack_) {
            effective_mtu_ =
                std::min<uint16_t>(options_.mtu, body->max_datagram);
            if (!valid_chunk_size(options_.chunk_size, effective_mtu_)) {
              if (error) {
                *error =
                    "receiver datagram size is too small for this chunk size; "
                    "reduce --chunk-size or increase receiver --mtu";
              }
              return false;
            }
            seg_max_ = max_data_payload(effective_mtu_);
            flow_window_ = body->flow_window;
            got_hello_ack_ = true;
            // READY may overtake HELLO_ACK; only promote it after the
            // negotiated segment size has been installed.
            if (ready_seen_) handshake_ready_ = true;
            logger_.debug("handshake: effective MTU " +
                          std::to_string(effective_mtu_) + ", flow window " +
                          std::to_string(flow_window_));
          }
        } else if (packet->type == PacketType::Bitmap) {
          auto body = BitmapBody::parse(packet->payload);
          if (body) pending_bitmaps_.push_back(std::move(*body));
        } else if (packet->type == PacketType::Ready) {
          ready_seen_ = true;
          handshake_ready_ = got_hello_ack_;
        } else if (packet->type == PacketType::Error) {
          auto body = ErrorBody::parse(packet->payload);
          if (error) {
            *error = "receiver rejected the transfer";
            if (body) {
              *error += " (" + body->message + ")";
            }
          }
          return false;
        }
        if (got_hello_ack_ && handshake_ready_) {
          logger_.info("handshake complete");
          return true;
        }
      }
    }
    logger_.debug("handshake attempt " + std::to_string(attempt + 1) +
                  " timed out");
  }
  if (error) *error = "handshake timed out: no response from receiver";
  return false;
}

uint64_t SenderSession::chunk_length(uint64_t chunk) const {
  if (chunk + 1 < metadata_.total_chunks) return metadata_.chunk_size;
  const uint64_t start = chunk * metadata_.chunk_size;
  return metadata_.file_size - start;
}

uint32_t SenderSession::segment_length(uint64_t chunk, uint8_t segment) const {
  const uint64_t len = chunk_length(chunk);
  const uint64_t offset = static_cast<uint64_t>(segment) * seg_max_;
  if (offset >= len) return 0;
  return static_cast<uint32_t>(std::min<uint64_t>(seg_max_, len - offset));
}

uint64_t SenderSession::segment_offset(uint64_t chunk, uint8_t segment) const {
  return chunk * metadata_.chunk_size +
         static_cast<uint64_t>(segment) * seg_max_;
}

void SenderSession::init_plan() {
  const uint64_t chunks = metadata_.total_chunks;
  segment_count_.assign(chunks, 0);
  segment_acked_.assign(chunks, 0);
  segment_queued_.assign(chunks, 0);
  chunk_acked_count_.assign(chunks, 0);
  chunk_complete_.assign(chunks, false);
  chunk_resumed_.assign(chunks, false);
  completed_chunks_ = 0;
  total_segments_ = 0;
  for (uint64_t c = 0; c < chunks; ++c) {
    const uint64_t len = chunk_length(c);
    const uint64_t count = (len + seg_max_ - 1) / seg_max_;
    if (count == 0 || count > kMaxSegmentsPerChunk) {
      throw std::runtime_error("internal error: chunk segment count out of range");
    }
    segment_count_[c] = static_cast<uint8_t>(count);
    total_segments_ += count;
  }
  next_chunk_ = 0;
  next_segment_ = 0;
  retransmit_queue_.clear();
  retry_counts_.clear();
}

void SenderSession::apply_bitmap(const BitmapBody& bitmap) {
  for (uint32_t i = 0; i < bitmap.chunk_count; ++i) {
    const uint64_t chunk = bitmap.start_chunk + i;
    if (chunk >= metadata_.total_chunks) break;
    const bool set = (bitmap.bits[i / 8] & (1U << (i % 8))) != 0;
    if (!set || chunk_complete_[chunk]) continue;
    const uint8_t count = segment_count_[chunk];
    segment_acked_[chunk] = mask_for(count);
    chunk_acked_count_[chunk] = count;
    chunk_complete_[chunk] = true;
    chunk_resumed_[chunk] = true;
    ++completed_chunks_;
    bytes_resumed_ += chunk_length(chunk);
  }
}

bool SenderSession::can_send(size_t bytes) const {
  const uint64_t in_flight = loss_.bytes_in_flight();
  if (in_flight == 0) return true;
  const uint64_t limit =
      std::min<uint64_t>(congestion_.cwnd(), std::max<uint32_t>(flow_window_, 1));
  return in_flight + bytes <= limit;
}

bool SenderSession::send_new_data(uint64_t now, std::string* error) {
  size_t burst = 0;
  for (;;) {
    if (burst >= kMaxSegmentsPerBurst) return true;
    SegmentRef ref;
    bool retransmit = false;
    bool found = false;

    while (!retransmit_queue_.empty()) {
      const SegmentRef candidate = retransmit_queue_.front();
      const uint64_t mask = 1ULL << candidate.segment;
      if (chunk_is_complete(candidate.chunk) ||
          segment_is_acked(candidate.chunk, candidate.segment)) {
        segment_queued_[candidate.chunk] &= ~mask;
        retransmit_queue_.pop_front();
        continue;
      }
      ref = candidate;
      retransmit = true;
      found = true;
      break;
    }

    if (!found) {
      while (next_chunk_ < metadata_.total_chunks) {
        if (chunk_is_complete(next_chunk_)) {
          ++next_chunk_;
          next_segment_ = 0;
          continue;
        }
        if (next_segment_ >= segment_count_[next_chunk_]) {
          ++next_chunk_;
          next_segment_ = 0;
          continue;
        }
        if (segment_is_acked(next_chunk_, next_segment_)) {
          ++next_segment_;
          continue;
        }
        ref = SegmentRef{next_chunk_, next_segment_};
        found = true;
        break;
      }
    }

    if (!found) return true;

    const uint32_t len = segment_length(ref.chunk, ref.segment);
    if (!can_send(len)) return true;

    if (retransmit) {
      const uint64_t mask = 1ULL << ref.segment;
      segment_queued_[ref.chunk] &= ~mask;
      retransmit_queue_.pop_front();
    } else {
      ++next_segment_;
      if (next_segment_ >= segment_count_[next_chunk_]) {
        ++next_chunk_;
        next_segment_ = 0;
      }
    }

    if (!transmit(ref, retransmit, now, error)) return false;
    ++burst;
  }
}

bool SenderSession::transmit(const SegmentRef& ref, bool retransmit,
                             uint64_t now, std::string* error) {
  const uint32_t len = segment_length(ref.chunk, ref.segment);
  if (len == 0) {
    if (error) *error = "internal error: empty segment";
    return false;
  }

  if (retransmit) {
    const uint64_t key = (ref.chunk << 6) | ref.segment;
    auto& count = retry_counts_[key];
    if (count >= kMaxSegmentRetransmissions) {
      if (error) {
        *error = "segment exceeded retransmission limit; giving up";
      }
      return false;
    }
    ++count;
  }

  std::vector<uint8_t> data(len);
  const uint64_t absolute_offset = segment_offset(ref.chunk, ref.segment);
  if (!reader_.read_at(absolute_offset, data.data(), len, error)) return false;

  DataBody body;
  body.chunk_index = ref.chunk;
  body.offset = static_cast<uint64_t>(ref.segment) * seg_max_;
  body.data = std::move(data);

  Packet packet;
  packet.type = PacketType::Data;
  packet.session_id = session_id_;
  packet.packet_number = next_pn_++;
  if (retransmit) packet.flags |= kFlagRetransmit;
  packet.payload = body.serialize();

  std::vector<uint8_t> wire;
  try {
    wire = packet.serialize(effective_mtu_);
  } catch (const std::exception& e) {
    if (error) *error = e.what();
    return false;
  }
  if (!socket_.send_datagram(wire.data(), wire.size(), error)) return false;

  SentPacket sent;
  sent.packet_number = packet.packet_number;
  sent.chunk_index = ref.chunk;
  sent.offset = body.offset;
  sent.length = len;
  sent.sent_time_us = now;
  sent.retransmitted = retransmit;
  loss_.on_sent(sent);
  highest_sent_ = packet.packet_number;
  ++stats_packets_sent_;
  if (retransmit) ++stats_retransmissions_;

  logger_.event("packet_sent",
                {{"type", "data"},
                 {"packet_number", packet.packet_number},
                 {"chunk", ref.chunk},
                 {"offset", body.offset},
                 {"bytes", static_cast<uint64_t>(wire.size())},
                 {"retransmit", retransmit}});
  return true;
}

bool SenderSession::segment_is_acked(uint64_t chunk, uint8_t segment) const {
  return (segment_acked_[chunk] & (1ULL << segment)) != 0;
}

void SenderSession::mark_segment_acked(uint64_t chunk, uint8_t segment) {
  if (chunk >= metadata_.total_chunks) return;
  const uint64_t mask = 1ULL << segment;
  if (segment_acked_[chunk] & mask) return;
  segment_acked_[chunk] |= mask;
  ++chunk_acked_count_[chunk];
  if (chunk_acked_count_[chunk] == segment_count_[chunk] &&
      !chunk_complete_[chunk]) {
    chunk_complete_[chunk] = true;
    ++completed_chunks_;
    logger_.event("chunk_complete", {{"chunk", chunk},
                                     {"completed", completed_chunks_},
                                     {"total", metadata_.total_chunks}});
  }
}

void SenderSession::process_ack(const Packet& packet, uint64_t now) {
  auto body = AckBody::parse(packet.payload);
  if (!body) return;
  flow_window_ = body->flow_window;
  const uint64_t largest_in_ranges =
      packet.ack_ranges.empty() ? 0 : packet.ack_ranges.front().end;
  logger_.event("ack_received",
                {{"largest", largest_in_ranges},
                 {"ranges", packet.ack_ranges.size()},
                 {"flow_window", static_cast<uint64_t>(flow_window_)},
                 {"ack_delay_us", static_cast<uint64_t>(packet.ack_delay_us)}});
  if (packet.ack_ranges.empty()) return;
  std::vector<SentPacket> acked;
  // Walk only the outstanding packets that fall inside the advertised ranges.
  // A cumulative ACK covering already-acknowledged data therefore costs
  // O(log n + newly acknowledged), not O(outstanding).
  for (const auto& range : packet.ack_ranges) {
    auto it = loss_.outstanding().lower_bound(range.start);
    while (it != loss_.outstanding().end() && it->first <= range.end) {
      acked.push_back(it->second);
      ++it;
    }
  }

  uint64_t newly_acked_bytes = 0;
  uint64_t newly_acked_packets = 0;
  std::optional<SentPacket> sample;

  for (const auto& sent : acked) {
    auto removed = loss_.on_ack(sent.packet_number);
    if (!removed) continue;
    ++newly_acked_packets;
    const bool was_acked = segment_is_acked(sent.chunk_index,
                                            static_cast<uint8_t>(sent.offset / seg_max_));
    if (!was_acked) newly_acked_bytes += sent.length;
    mark_segment_acked(sent.chunk_index,
                       static_cast<uint8_t>(sent.offset / seg_max_));
    // Karn: only original transmissions are usable. Pick the newest usable
    // packet instead of dropping the whole batch when the highest ACK was a
    // retransmission.
    if (!sent.retransmitted &&
        (!sample || sent.packet_number > sample->packet_number)) {
      sample = sent;
    }
  }

  if (largest_in_ranges > largest_acked_) largest_acked_ = largest_in_ranges;
  loss_.note_largest_acked(largest_in_ranges);
  stats_packets_acked_ += newly_acked_packets;

  if (newly_acked_packets > 0) last_progress_us_ = now;

  if (newly_acked_bytes > 0) {
    if (sample.has_value()) {
      uint64_t rtt_sample = now >= sample->sent_time_us
                                ? now - sample->sent_time_us
                                : 0;
      if (rtt_sample > packet.ack_delay_us) rtt_sample -= packet.ack_delay_us;
      rtt_.add_sample(rtt_sample);
      logger_.event("rtt_update", {{"sample_us", rtt_sample},
                                   {"srtt_us", rtt_.srtt_us()},
                                   {"rto_us", rtt_.rto_us()}});
    }
    bytes_acked_ += newly_acked_bytes;
    congestion_.on_ack(newly_acked_bytes, largest_acked_);
    logger_.event("cwnd_update",
                  {{"cwnd", congestion_.cwnd()},
                   {"ssthresh", congestion_.ssthresh()},
                   {"in_flight", loss_.bytes_in_flight()}});
    logger_.event("packet_acked",
                  {{"count", newly_acked_packets},
                   {"bytes", newly_acked_bytes},
                   {"largest_acked", largest_acked_}});
  }

  auto lost = loss_.detect_packet_threshold(largest_acked_);
  process_lost(std::move(lost), now);
  // Time-threshold losses are evaluated by check_time_threshold() on the main
  // loop, which runs at least every poll slice.
}

void SenderSession::process_lost(std::vector<SentPacket> lost, uint64_t now) {
  (void)now;
  if (lost.empty()) return;
  uint64_t largest_lost = 0;
  bool queued_any = false;
  for (const auto& sent : lost) {
    if (!loss_.is_outstanding(sent.packet_number)) continue;
    loss_.remove(sent.packet_number);
    largest_lost = std::max(largest_lost, sent.packet_number);
    const uint8_t segment = static_cast<uint8_t>(sent.offset / seg_max_);
    if (chunk_is_complete(sent.chunk_index) ||
        segment_is_acked(sent.chunk_index, segment)) {
      continue;
    }
    const uint64_t mask = 1ULL << segment;
    if (segment_queued_[sent.chunk_index] & mask) continue;
    segment_queued_[sent.chunk_index] |= mask;
    retransmit_queue_.push_back(SegmentRef{sent.chunk_index, segment});
    queued_any = true;
    logger_.event("packet_lost",
                  {{"packet_number", sent.packet_number},
                   {"chunk", sent.chunk_index},
                   {"offset", sent.offset}});
  }
  if (queued_any) {
    ++stats_loss_events_;
    congestion_.on_loss(largest_lost, highest_sent_);
  }
}

void SenderSession::check_rto(uint64_t now) {
  auto oldest = loss_.oldest();
  if (!oldest.has_value()) return;
  if (now >= oldest->sent_time_us &&
      now - oldest->sent_time_us >= rtt_.rto_us()) {
    ++stats_timeouts_;
    rtt_.on_timeout();
    logger_.event("rto_timeout",
                  {{"packet_number", oldest->packet_number},
                   {"rto_us", rtt_.rto_us()},
                   {"backoff", rtt_.backoff_count()}});
    std::vector<SentPacket> lost;
    lost.push_back(*oldest);
    process_lost(std::move(lost), now);
  }
}

void SenderSession::check_time_threshold(uint64_t now) {
  if (!rtt_.has_sample() || largest_acked_ == 0) return;
  auto lost = loss_.detect_time_threshold(now, loss_delay_us(), largest_acked_);
  process_lost(std::move(lost), now);
}

uint64_t SenderSession::loss_delay_us() const {
  // Include RTT variance: a fixed 9/8 * SRTT threshold mistakes normal jitter
  // for loss and needlessly halves the congestion window on real paths.
  const uint64_t srtt = rtt_.srtt_us();
  const uint64_t variance_term =
      std::min<uint64_t>(rtt_.rttvar_us() * 4, 60'000'000);
  return std::max<uint64_t>(srtt + variance_term,
                            std::max<uint64_t>(srtt * 9 / 8, 1000));
}

int SenderSession::poll_timeout_ms(uint64_t now) const {
  int timeout = static_cast<int>(kPollSliceMs);
  auto oldest = loss_.oldest();
  if (oldest.has_value()) {
    const uint64_t deadline = oldest->sent_time_us + rtt_.rto_us();
    const uint64_t delta_us = deadline > now ? deadline - now : 0;
    const int delta_ms =
        static_cast<int>(std::min<uint64_t>((delta_us + 999) / 1000, kPollSliceMs));
    timeout = std::min(timeout, delta_ms);
  }
  return std::max(timeout, 1);
}

void SenderSession::log_progress(uint64_t now) {
  if (options_.quiet || options_.log_level < LogLevel::Info) return;
  if (now - last_log_us_ < kProgressLogMs * 1000) return;
  last_log_us_ = now;
  const uint64_t total = metadata_.file_size;
  const double pct =
      total == 0 ? 100.0 : 100.0 * static_cast<double>(bytes_acked_) / total;
  const uint64_t elapsed_us = now - start_us_;
  const double mbps = elapsed_us == 0
                          ? 0.0
                          : static_cast<double>(bytes_acked_) * 8.0 / elapsed_us;
  char buf[256];
  std::snprintf(buf, sizeof(buf),
                "progress %.1f%% (%" PRIu64 "/%" PRIu64 " bytes) %.2f Mbps "
                "retransmits=%" PRIu64 " cwnd=%" PRIu64,
                pct, bytes_acked_, total, mbps, stats_retransmissions_,
                congestion_.cwnd());
  logger_.info(buf);
}

std::ostream& SenderSession::ndjson_output() {
  return options_.ndjson_stream != nullptr ? *options_.ndjson_stream : std::cout;
}

void SenderSession::request_stop(const std::string& reason) {
  stop_reason_ = reason;
  stop_.store(true, std::memory_order_relaxed);
}

bool SenderSession::check_stopped(std::string* error) {
  if (cancel_requested()) {
    request_stop(cancel_reason());
  }
  if (!stop_.load(std::memory_order_relaxed)) return false;
  if (error) *error = stop_reason_.empty() ? "stopped by request" : stop_reason_;
  return true;
}

void SenderSession::emit_ndjson_progress(uint64_t now_us, const char* phase) {
  if (!options_.progress_ndjson) return;
  if (options_.stats_interval_ms > 0 &&
      last_ndjson_us_ != 0 &&
      now_us - last_ndjson_us_ < options_.stats_interval_ms * 1000) {
    return;
  }
  last_ndjson_us_ = now_us;

  const uint64_t total = metadata_.file_size;
  const uint64_t delivered = bytes_acked_ + bytes_resumed_;
  const double pct = total == 0 ? 100.0
                                : 100.0 * static_cast<double>(delivered) /
                                      static_cast<double>(total);
  const uint64_t elapsed_us = now_us > start_us_ ? now_us - start_us_ : 0;
  const double mbps =
      elapsed_us == 0 ? 0.0
                      : static_cast<double>(bytes_acked_) * 8.0 /
                            static_cast<double>(elapsed_us);
  const CpuTimes cpu = process_cpu_times();

  std::ostringstream os;
  os << "{\"ts_us\":" << wall_now_us()
     << ",\"event\":\"progress\",\"protocol\":\"zenlink\",\"role\":\"sender\""
     << ",\"status\":\"running\",\"phase\":" << json_string(phase)
     << ",\"session_id\":" << session_id_
     << ",\"elapsed_ms\":" << elapsed_us / 1000
     << ",\"file_size\":" << total
     << ",\"bytes\":" << bytes_acked_
     << ",\"bytes_resumed\":" << bytes_resumed_
     << ",\"progress_percent\":" << json_double(pct)
     << ",\"throughput_mbps\":" << json_double(mbps)
     << ",\"completed_chunks\":" << completed_chunks_
     << ",\"total_chunks\":" << metadata_.total_chunks
     << ",\"packets_sent\":" << stats_packets_sent_
     << ",\"packets_acked\":" << stats_packets_acked_
     << ",\"in_flight_bytes\":" << loss_.bytes_in_flight()
     << ",\"retransmissions\":" << stats_retransmissions_
     << ",\"loss_events\":" << stats_loss_events_
     << ",\"timeouts\":" << stats_timeouts_
     << ",\"rtt_ms\":" << rtt_.srtt_us() / 1000
     << ",\"rttvar_ms\":" << rtt_.rttvar_us() / 1000
     << ",\"rto_ms\":" << rtt_.rto_us() / 1000
     << ",\"cwnd_bytes\":" << congestion_.cwnd()
     << ",\"ssthresh_bytes\":" << congestion_.ssthresh()
     << ",\"flow_window_bytes\":" << flow_window_
     << ",\"cpu_user_ms\":" << (cpu.user_ms > cpu_start_user_ms_
                                    ? cpu.user_ms - cpu_start_user_ms_
                                    : 0)
     << ",\"cpu_sys_ms\":" << (cpu.sys_ms > cpu_start_sys_ms_
                                   ? cpu.sys_ms - cpu_start_sys_ms_
                                   : 0)
     << "}";
  emit_ndjson(ndjson_output(), os.str());
}

void SenderSession::emit_ndjson_chunkmap(uint64_t now_us) {
  if (!options_.progress_ndjson || metadata_.total_chunks == 0 ||
      chunk_complete_.size() != metadata_.total_chunks ||
      chunk_resumed_.size() != metadata_.total_chunks) {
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
  for (size_t i = 0; i < total; ++i) {
    complete[i] = chunk_complete_[i];
    resumed[i] = chunk_resumed_[i];
  }
  const size_t resumed_chunks =
      static_cast<size_t>(std::count(resumed.begin(), resumed.end(), true));
  bool complete_truncated = false;
  bool resumed_truncated = false;
  const std::string complete_ranges =
      json_chunk_ranges(complete, 256, &complete_truncated);
  const std::string resumed_ranges =
      json_chunk_ranges(resumed, 256, &resumed_truncated);

  std::ostringstream os;
  os << "{\"ts_us\":" << wall_now_us()
     << ",\"event\":\"chunkmap\",\"protocol\":\"zenlink\",\"role\":\"sender\""
     << ",\"session_id\":" << session_id_
     << ",\"chunk_size\":" << metadata_.chunk_size
     << ",\"total_chunks\":" << total
     << ",\"completed_chunks\":" << completed_chunks_
     << ",\"resumed_chunks\":" << resumed_chunks
     << ",\"complete\":" << complete_ranges
     << ",\"resumed\":" << resumed_ranges
     << ",\"truncated\":" << (complete_truncated || resumed_truncated ? "true"
                                                                     : "false")
     << "}";
  emit_ndjson(ndjson_output(), os.str());
}

bool SenderSession::transfer_data(std::string* error) {
  const uint64_t progress_timeout_us = options_.progress_timeout_ms * 1000;
  for (;;) {
    uint64_t now = now_us(SteadyClock());
    if (check_stopped(error)) return false;
    check_rto(now);
    check_time_threshold(now);
    if (!send_new_data(now, error)) return false;

    if (completed_chunks_ >= metadata_.total_chunks) return true;

    now = now_us(SteadyClock());
    if (now >= last_progress_us_ &&
        now - last_progress_us_ > progress_timeout_us) {
      if (error) {
        *error = "transfer stalled: no acknowledgement progress for " +
                 std::to_string(options_.progress_timeout_ms) + " ms";
      }
      return false;
    }

    log_progress(now);
    emit_ndjson_progress(now, "transfer");
    emit_ndjson_chunkmap(now);
    if (check_stopped(error)) return false;
    const int timeout = poll_timeout_ms(now);
    const int ready = socket_.wait_readable(timeout);
    if (ready < 0) {
      if (error) *error = "socket poll failed during transfer";
      return false;
    }
    if (ready == 0) continue;

    uint8_t buffer[65536];
    for (;;) {
      sockaddr_storage peer{};
      socklen_t peer_len = 0;
      const ssize_t n = socket_.receive_datagram(buffer, sizeof(buffer), &peer,
                                                 &peer_len, error);
      if (n == -1) break;
      if (n == -2) return false;
      auto packet = Packet::parse(buffer, static_cast<size_t>(n));
      if (!packet) continue;
      if (packet->session_id != session_id_) continue;
      if (packet->type == PacketType::Ack) {
        process_ack(*packet, now_us(SteadyClock()));
      } else if (packet->type == PacketType::Error) {
        auto body = ErrorBody::parse(packet->payload);
        if (error) {
          *error = "receiver reported an error";
          if (body) *error += ": " + body->message;
        }
        return false;
      }
    }

    if (options_.max_bytes > 0 && bytes_acked_ >= options_.max_bytes) {
      if (error) *error = "stopped after --max-bytes (test hook)";
      return false;
    }
  }
}

bool SenderSession::wait_for_fin_ack(std::string* error) {
  for (uint64_t attempt = 0; attempt < options_.handshake_attempts; ++attempt) {
    if (check_stopped(error)) return false;
    uint64_t fin_pn = 0;
    if (!send_control(PacketType::Fin, {}, &fin_pn, error)) return false;
    SteadyClock clock;
    const uint64_t end = clock.now_us() + kFinRetryMs * 1000;
    while (clock.now_us() < end) {
      if (check_stopped(error)) return false;
      const uint64_t remaining = end - clock.now_us();
      const int timeout_ms =
          static_cast<int>(std::min<uint64_t>((remaining + 999) / 1000, 1000));
      const int ready = socket_.wait_readable(timeout_ms);
      if (ready < 0) {
        if (error) *error = "socket poll failed while waiting for FIN-ACK";
        return false;
      }
      if (ready == 0) continue;
      uint8_t buffer[65536];
      for (;;) {
        sockaddr_storage peer{};
        socklen_t peer_len = 0;
        const ssize_t n = socket_.receive_datagram(buffer, sizeof(buffer), &peer,
                                                   &peer_len, error);
        if (n == -1) break;
        if (n == -2) return false;
        auto packet = Packet::parse(buffer, static_cast<size_t>(n));
        if (!packet) continue;
        if (packet->session_id != session_id_) continue;
        if (packet->type == PacketType::FinAck) {
          auto body = FinAckBody::parse(packet->payload);
          if (!body) continue;
          if (body->status == FinStatus::Ok) {
            logger_.info("receiver verified SHA-256; transfer complete");
            return true;
          }
          if (error) {
            *error = "receiver verification failed";
            if (!body->message.empty()) *error += ": " + body->message;
          }
          return false;
        }
        if (packet->type == PacketType::Error) {
          auto body = ErrorBody::parse(packet->payload);
          if (error) {
            *error = "receiver reported an error";
            if (body) *error += ": " + body->message;
          }
          return false;
        }
      }
    }
  }
  if (error) *error = "no FIN acknowledgement from receiver";
  return false;
}

TransferResult SenderSession::run() {
  TransferResult result;
  const CpuTimes cpu_start = process_cpu_times();
  cpu_start_user_ms_ = cpu_start.user_ms;
  cpu_start_sys_ms_ = cpu_start.sys_ms;
  std::string error;

  if (options_.mtu < kMinMtu || options_.mtu > kMaxMtu) {
    result.error = "invalid MTU (must be between 256 and 9000)";
    return result;
  }
  if (!valid_chunk_size(options_.chunk_size, options_.mtu)) {
    result.error = "chunk size is invalid for the selected MTU";
    return result;
  }

  try {
    if (!open_and_hash(&error)) {
      result.error = error;
      return result;
    }
    if (!connect_socket(&error)) {
      result.error = error;
      return result;
    }

    randombytes_buf(&session_id_, sizeof(session_id_));
    if (session_id_ == 0) session_id_ = 1;
    logger_.info("session " + std::to_string(session_id_));

    start_us_ = now_us(SteadyClock());
    last_progress_us_ = start_us_;
    last_log_us_ = start_us_;
    emit_ndjson_progress(start_us_, "start");
    emit_ndjson_chunkmap(start_us_);

    if (!handshake(&error)) {
      result.error = error;
    } else {
      init_plan();
      for (const auto& bitmap : pending_bitmaps_) apply_bitmap(bitmap);
      congestion_ = NewReno(seg_max_);
      if (bytes_resumed_ > 0) {
        logger_.info("resuming: " + std::to_string(bytes_resumed_) +
                     " bytes already durable at receiver");
      }
      last_progress_us_ = now_us(SteadyClock());
      if (transfer_data(&error) && wait_for_fin_ack(&error)) {
        result.ok = true;
      } else {
        result.error = error;
      }
    }
  } catch (const std::exception& e) {
    result.error = std::string("fatal: ") + e.what();
  }

  const uint64_t end = now_us(SteadyClock());
  result.stats.file_size = metadata_.file_size;
  result.stats.bytes_transferred = bytes_acked_;
  result.stats.bytes_resumed = bytes_resumed_;
  result.stats.duration_ms = (end - start_us_) / 1000;
  result.stats.throughput_mbps =
      end > start_us_
          ? static_cast<double>(bytes_acked_) * 8.0 / static_cast<double>(end - start_us_)
          : 0.0;
  result.stats.packets_sent = stats_packets_sent_;
  result.stats.packets_acked = stats_packets_acked_;
  result.stats.retransmissions = stats_retransmissions_;
  result.stats.loss_events = stats_loss_events_;
  result.stats.timeouts = stats_timeouts_;
  result.stats.rtt_ms = rtt_.srtt_us() / 1000;
  result.stats.cwnd_bytes = congestion_.cwnd();
  const CpuTimes cpu_end = process_cpu_times();
  result.stats.cpu_user_ms = cpu_end.user_ms - cpu_start_user_ms_;
  result.stats.cpu_sys_ms = cpu_end.sys_ms - cpu_start_sys_ms_;
  emit_ndjson_progress(end, "complete");
  emit_ndjson_chunkmap(end);

  logger_.event("complete",
                {{"ok", result.ok},
                 {"bytes", result.stats.bytes_transferred},
                 {"duration_ms", result.stats.duration_ms},
                 {"retransmissions", result.stats.retransmissions},
                 {"error", result.error}});
  if (result.ok) {
    logger_.info("sent " + std::to_string(result.stats.bytes_transferred) +
                 " bytes in " + std::to_string(result.stats.duration_ms) +
                 " ms (" + std::to_string(result.stats.throughput_mbps) +
                 " Mbps)");
  } else {
    logger_.error(result.error);
  }
  return result;
}

}  // namespace zenlink

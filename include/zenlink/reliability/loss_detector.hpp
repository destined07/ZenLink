#pragma once

#include <cstdint>
#include <map>
#include <optional>
#include <vector>

namespace zenlink {

struct SentPacket {
  uint64_t packet_number = 0;
  uint64_t chunk_index = 0;
  uint64_t offset = 0;
  uint32_t length = 0;
  uint64_t sent_time_us = 0;
  bool retransmitted = false;
};

// Tracks outstanding data packets for loss detection. Two independent
// mechanisms are provided:
//   * packet-threshold: a packet is lost once a packet kPacketLossThreshold
//     numbers newer has been acknowledged;
//   * time-threshold: a packet is lost once it has been outstanding longer
//     than 9/8 * max(SRTT, latest RTT).
// The sender also uses the oldest outstanding packet for its RTO fallback.
class LossDetector {
 public:
  void on_sent(const SentPacket& packet);

  // Removes and returns an acknowledged packet, if it was outstanding.
  std::optional<SentPacket> on_ack(uint64_t packet_number);

  // Detects losses without removing them; the caller decides how to
  // retransmit and then calls remove().
  std::vector<SentPacket> detect_packet_threshold(uint64_t largest_acked) const;
  std::vector<SentPacket> detect_time_threshold(uint64_t now_us,
                                                uint64_t loss_delay_us,
                                                uint64_t largest_acked) const;

  void remove(uint64_t packet_number);
  std::optional<SentPacket> oldest() const;
  std::optional<SentPacket> get(uint64_t packet_number) const;
  bool is_outstanding(uint64_t packet_number) const;

  size_t outstanding_count() const { return packets_.size(); }
  uint64_t bytes_in_flight() const { return bytes_in_flight_; }
  const std::map<uint64_t, SentPacket>& outstanding() const { return packets_; }
  uint64_t largest_acked() const { return largest_acked_; }
  void note_largest_acked(uint64_t pn) {
    if (pn > largest_acked_) largest_acked_ = pn;
  }

 private:
  std::map<uint64_t, SentPacket> packets_;
  uint64_t bytes_in_flight_ = 0;
  uint64_t largest_acked_ = 0;
};

}  // namespace zenlink

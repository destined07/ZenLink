#include "zenlink/reliability/loss_detector.hpp"

#include "zenlink/protocol/constants.hpp"

namespace zenlink {

void LossDetector::on_sent(const SentPacket& packet) {
  auto [it, inserted] = packets_.emplace(packet.packet_number, packet);
  if (inserted) bytes_in_flight_ += packet.length;
}

std::optional<SentPacket> LossDetector::on_ack(uint64_t packet_number) {
  auto it = packets_.find(packet_number);
  if (it == packets_.end()) return std::nullopt;
  SentPacket p = it->second;
  bytes_in_flight_ -= p.length;
  packets_.erase(it);
  note_largest_acked(packet_number);
  return p;
}

std::vector<SentPacket> LossDetector::detect_packet_threshold(
    uint64_t largest_acked) const {
  std::vector<SentPacket> lost;
  // Packet numbers are sorted ascending. Once a packet is within the
  // threshold, everything after it is newer and cannot be declared lost yet.
  for (const auto& [pn, p] : packets_) {
    if (pn + kPacketLossThreshold > largest_acked) break;
    lost.push_back(p);
  }
  return lost;
}

std::vector<SentPacket> LossDetector::detect_time_threshold(
    uint64_t now_us, uint64_t loss_delay_us, uint64_t largest_acked) const {
  std::vector<SentPacket> lost;
  for (const auto& [pn, p] : packets_) {
    // Only packets older than the largest acknowledged packet are eligible;
    // the newest packets are still legitimately in flight.
    if (pn >= largest_acked) continue;
    if (now_us >= p.sent_time_us && now_us - p.sent_time_us >= loss_delay_us) {
      lost.push_back(p);
    }
  }
  return lost;
}

void LossDetector::remove(uint64_t packet_number) {
  auto it = packets_.find(packet_number);
  if (it == packets_.end()) return;
  bytes_in_flight_ -= it->second.length;
  packets_.erase(it);
}

std::optional<SentPacket> LossDetector::oldest() const {
  if (packets_.empty()) return std::nullopt;
  return packets_.begin()->second;
}

std::optional<SentPacket> LossDetector::get(uint64_t packet_number) const {
  auto it = packets_.find(packet_number);
  if (it == packets_.end()) return std::nullopt;
  return it->second;
}

bool LossDetector::is_outstanding(uint64_t packet_number) const {
  return packets_.count(packet_number) != 0;
}

}  // namespace zenlink

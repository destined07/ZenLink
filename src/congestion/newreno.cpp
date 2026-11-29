#include "zenlink/congestion/newreno.hpp"

#include <algorithm>

#include "zenlink/protocol/constants.hpp"

namespace zenlink {

NewReno::NewReno(uint64_t mss_bytes, uint64_t initial_window_packets)
    : mss_(std::max<uint64_t>(mss_bytes, 1)),
      cwnd_(std::max<uint64_t>(initial_window_packets, 1) * mss_),
      ssthresh_(kMaxCwndBytes) {
  cwnd_ = std::min(cwnd_, kMaxCwndBytes);
}

void NewReno::on_ack(uint64_t acked_bytes, uint64_t largest_acked_packet) {
  if (acked_bytes == 0) return;

  if (in_recovery_) {
    if (largest_acked_packet >= recover_packet_) {
      // Full acknowledgement of the recovery point: leave recovery. cwnd stays
      // at the reduced value and additive increase resumes.
      in_recovery_ = false;
      ca_credit_ = 0.0;
    }
    return;
  }

  if (cwnd_ < ssthresh_) {
    // Slow start.
    const uint64_t room = kMaxCwndBytes - cwnd_;
    cwnd_ += std::min(acked_bytes, room);
    return;
  }

  // Congestion avoidance: additive increase of one MSS per cwnd bytes acked.
  ca_credit_ += static_cast<double>(mss_) *
                static_cast<double>(acked_bytes) / static_cast<double>(cwnd_);
  if (ca_credit_ >= static_cast<double>(mss_)) {
    const uint64_t increase = static_cast<uint64_t>(ca_credit_);
    ca_credit_ -= static_cast<double>(increase);
    const uint64_t room = kMaxCwndBytes - cwnd_;
    cwnd_ += std::min(increase, room);
  }
}

void NewReno::on_loss(uint64_t largest_lost_packet, uint64_t highest_sent_packet) {
  (void)largest_lost_packet;
  if (in_recovery_) return;
  ssthresh_ = std::max<uint64_t>(cwnd_ / 2, 2 * mss_);
  ssthresh_ = std::min(ssthresh_, kMaxCwndBytes);
  cwnd_ = ssthresh_;
  in_recovery_ = true;
  recover_packet_ = highest_sent_packet;
  ca_credit_ = 0.0;
}

}  // namespace zenlink

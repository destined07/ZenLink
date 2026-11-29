#pragma once

#include <cstdint>

namespace zenlink {

// A deliberately small NewReno-style AIMD congestion controller.
//
// Slow start: cwnd grows by the number of acknowledged bytes while
// cwnd < ssthresh.
// Congestion avoidance: cwnd grows by roughly one MSS per RTT (additive
// increase, accumulated in a fractional counter).
// Loss: ssthresh = max(cwnd / 2, 2 * MSS), cwnd = ssthresh, and the sender
// enters one recovery period. Further losses in the same period do not reduce
// cwnd again. Recovery ends when a packet sent at or after the recovery point
// is acknowledged. Fast-recovery inflation is intentionally omitted to keep
// the implementation understandable; this is documented in design-decisions.
class NewReno {
 public:
  explicit NewReno(uint64_t mss_bytes,
                   uint64_t initial_window_packets = 10);

  void on_ack(uint64_t acked_bytes, uint64_t largest_acked_packet);
  void on_loss(uint64_t largest_lost_packet, uint64_t highest_sent_packet);

  uint64_t cwnd() const { return cwnd_; }
  uint64_t ssthresh() const { return ssthresh_; }
  uint64_t mss() const { return mss_; }
  bool in_recovery() const { return in_recovery_; }
  uint64_t recover_packet() const { return recover_packet_; }

 private:
  uint64_t mss_;
  uint64_t cwnd_;
  uint64_t ssthresh_;
  uint64_t recover_packet_ = 0;
  bool in_recovery_ = false;
  double ca_credit_ = 0.0;
};

}  // namespace zenlink

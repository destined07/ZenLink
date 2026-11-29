#pragma once

#include <cstdint>

namespace zenlink {

// Jacobson/Karels RTT estimator with exponential backoff.
//
//   SRTT   <- 7/8 * SRTT + 1/8 * R
//   RTTVAR <- 3/4 * RTTVAR + 1/4 * |SRTT - R|
//   RTO     = SRTT + max(4 * RTTVAR, 1ms), clamped to [200ms, 60s]
//
// The initial RTO is 1 second. Timeout-based retransmissions double the RTO up
// to the 60 second maximum; a valid new RTT sample clears the backoff.
class RttEstimator {
 public:
  RttEstimator();

  void add_sample(uint64_t rtt_us);
  void on_timeout();

  bool has_sample() const { return has_sample_; }
  uint64_t srtt_us() const;
  uint64_t rttvar_us() const;
  uint64_t rto_us() const { return rto_us_; }
  int backoff_count() const { return backoff_count_; }

  static uint64_t clamp_rto(double rto_us);

 private:
  bool has_sample_ = false;
  double srtt_us_ = 0.0;
  double rttvar_us_ = 0.0;
  uint64_t rto_us_;
  int backoff_count_ = 0;
};

}  // namespace zenlink

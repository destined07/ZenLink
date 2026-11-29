#include "zenlink/reliability/rtt.hpp"

#include <algorithm>
#include <cmath>

#include "zenlink/protocol/constants.hpp"

namespace zenlink {

RttEstimator::RttEstimator() : rto_us_(kInitialRtoUs) {}

uint64_t RttEstimator::clamp_rto(double rto_us) {
  if (rto_us < static_cast<double>(kMinRtoUs)) return kMinRtoUs;
  if (rto_us > static_cast<double>(kMaxRtoUs)) return kMaxRtoUs;
  return static_cast<uint64_t>(rto_us);
}

void RttEstimator::add_sample(uint64_t rtt_us) {
  const double r = static_cast<double>(rtt_us);
  if (!has_sample_) {
    srtt_us_ = r;
    rttvar_us_ = r / 2.0;
    has_sample_ = true;
  } else {
    const double delta = std::fabs(srtt_us_ - r);
    rttvar_us_ = 0.75 * rttvar_us_ + 0.25 * delta;
    srtt_us_ = 0.875 * srtt_us_ + 0.125 * r;
  }
  const double variance_term = std::max(4.0 * rttvar_us_, 1000.0);
  rto_us_ = clamp_rto(srtt_us_ + variance_term);
  backoff_count_ = 0;
}

void RttEstimator::on_timeout() {
  // Doubling the current RTO implements exponential backoff. Starting from the
  // 1 second initial value, this yields 2s, 4s, ... capped at 60s.
  const uint64_t doubled = rto_us_ > kMaxRtoUs / 2 ? kMaxRtoUs : rto_us_ * 2;
  rto_us_ = std::min(doubled, kMaxRtoUs);
  ++backoff_count_;
}

uint64_t RttEstimator::srtt_us() const {
  return static_cast<uint64_t>(srtt_us_);
}

uint64_t RttEstimator::rttvar_us() const {
  return static_cast<uint64_t>(rttvar_us_);
}

}  // namespace zenlink

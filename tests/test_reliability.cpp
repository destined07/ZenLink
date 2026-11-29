#include "test_framework.hpp"

#include <vector>

#include "zenlink/congestion/newreno.hpp"
#include "zenlink/protocol/constants.hpp"
#include "zenlink/reliability/flow_control.hpp"
#include "zenlink/reliability/loss_detector.hpp"
#include "zenlink/reliability/rtt.hpp"

using namespace zenlink;

ZT_TEST(rtt_estimator_smoothing_and_clamping) {
  RttEstimator rtt;
  ZT_EXPECT_FALSE(rtt.has_sample());
  ZT_EXPECT_EQ(rtt.rto_us(), kInitialRtoUs);

  rtt.add_sample(100000);
  ZT_EXPECT_TRUE(rtt.has_sample());
  ZT_EXPECT_EQ(rtt.srtt_us(), 100000U);
  ZT_EXPECT_EQ(rtt.rttvar_us(), 50000U);
  ZT_EXPECT_EQ(rtt.rto_us(), 300000U);

  rtt.add_sample(200000);
  ZT_EXPECT_EQ(rtt.srtt_us(), 112500U);
  ZT_EXPECT_EQ(rtt.rttvar_us(), 62500U);
  ZT_EXPECT_EQ(rtt.rto_us(), 362500U);

  // A sustained stream of tiny samples drives the estimate to the 200 ms
  // floor; a single sample only moves it partway.
  for (int i = 0; i < 200; ++i) rtt.add_sample(1);
  ZT_EXPECT_EQ(rtt.rto_us(), kMinRtoUs);
}

ZT_TEST(rtt_estimator_exponential_backoff) {
  RttEstimator rtt;
  rtt.on_timeout();
  ZT_EXPECT_EQ(rtt.rto_us(), 2000000U);
  ZT_EXPECT_EQ(rtt.backoff_count(), 1);
  for (int i = 0; i < 10; ++i) rtt.on_timeout();
  ZT_EXPECT_EQ(rtt.rto_us(), kMaxRtoUs);
  ZT_EXPECT_TRUE(rtt.backoff_count() > 1);

  // Karn: only a valid RTT sample clears backoff. There is no public
  // reset_backoff() for ACKs of retransmissions to call by mistake.
  rtt.add_sample(50000);
  ZT_EXPECT_EQ(rtt.backoff_count(), 0);
  ZT_EXPECT_EQ(rtt.rto_us(), kMinRtoUs);  // 150 ms estimate hits the floor

  rtt.on_timeout();
  ZT_EXPECT_EQ(rtt.backoff_count(), 1);
  ZT_EXPECT_EQ(rtt.rto_us(), 400000U);

  rtt.add_sample(50000);
  ZT_EXPECT_EQ(rtt.backoff_count(), 0);
  ZT_EXPECT_EQ(rtt.rto_us(), kMinRtoUs);
}

ZT_TEST(rtt_backoff_persists_until_new_sample) {
  RttEstimator rtt;
  rtt.on_timeout();
  rtt.on_timeout();
  ZT_EXPECT_EQ(rtt.backoff_count(), 2);
  ZT_EXPECT_EQ(rtt.rto_us(), 4000000U);

  // Repeated timeouts must keep backing off; only add_sample() is allowed to
  // clear it.
  rtt.on_timeout();
  ZT_EXPECT_EQ(rtt.backoff_count(), 3);
  ZT_EXPECT_EQ(rtt.rto_us(), 8000000U);

  rtt.add_sample(100000);
  ZT_EXPECT_EQ(rtt.backoff_count(), 0);
  ZT_EXPECT_EQ(rtt.rto_us(), 300000U);
}

ZT_TEST(loss_detector_packet_and_time_thresholds) {
  LossDetector loss;
  for (uint64_t pn = 1; pn <= 5; ++pn) {
    SentPacket p;
    p.packet_number = pn;
    p.length = 100;
    p.sent_time_us = 0;
    loss.on_sent(p);
  }
  ZT_EXPECT_EQ(loss.outstanding_count(), 5U);
  ZT_EXPECT_EQ(loss.bytes_in_flight(), 500U);
  ZT_EXPECT_EQ(loss.oldest()->packet_number, 1U);

  auto acked = loss.on_ack(2);
  ZT_ASSERT_TRUE(acked.has_value());
  ZT_EXPECT_EQ(loss.bytes_in_flight(), 400U);
  ZT_EXPECT_FALSE(loss.on_ack(2).has_value());

  auto threshold = loss.detect_packet_threshold(5);
  ZT_ASSERT_EQ(threshold.size(), 1U);
  ZT_EXPECT_EQ(threshold[0].packet_number, 1U);

  loss.remove(1);
  ZT_EXPECT_EQ(loss.outstanding_count(), 3U);
  ZT_EXPECT_EQ(loss.oldest()->packet_number, 3U);

  auto timed = loss.detect_time_threshold(1000000, 500000, 5);
  ZT_ASSERT_EQ(timed.size(), 2U);
  ZT_EXPECT_EQ(timed[0].packet_number, 3U);
  ZT_EXPECT_EQ(timed[1].packet_number, 4U);

  auto young = loss.detect_time_threshold(100, 500000, 5);
  ZT_EXPECT_EQ(young.size(), 0U);
}

ZT_TEST(newreno_slow_start_loss_and_recovery) {
  NewReno cc(1000, 10);
  ZT_EXPECT_EQ(cc.cwnd(), 10000U);
  ZT_EXPECT_EQ(cc.ssthresh(), kMaxCwndBytes);
  ZT_EXPECT_FALSE(cc.in_recovery());

  cc.on_ack(2000, 2);
  ZT_EXPECT_EQ(cc.cwnd(), 12000U);

  cc.on_loss(2, 20);
  ZT_EXPECT_TRUE(cc.in_recovery());
  ZT_EXPECT_EQ(cc.ssthresh(), 6000U);
  ZT_EXPECT_EQ(cc.cwnd(), 6000U);
  ZT_EXPECT_EQ(cc.recover_packet(), 20U);

  // Further losses in the same recovery period must not reduce cwnd again.
  cc.on_loss(10, 25);
  ZT_EXPECT_EQ(cc.cwnd(), 6000U);
  ZT_EXPECT_EQ(cc.recover_packet(), 20U);

  // Acknowledgements below the recovery point leave recovery active.
  cc.on_ack(1000, 10);
  ZT_EXPECT_TRUE(cc.in_recovery());
  ZT_EXPECT_EQ(cc.cwnd(), 6000U);

  cc.on_ack(1000, 20);
  ZT_EXPECT_FALSE(cc.in_recovery());
  ZT_EXPECT_EQ(cc.cwnd(), 6000U);

  // Congestion avoidance: roughly one MSS per cwnd bytes acknowledged. Seven
  // 1000-byte ACKs accumulate ~1166 bytes of credit against a 6000-byte cwnd.
  for (int i = 0; i < 7; ++i) cc.on_ack(1000, 21 + static_cast<uint64_t>(i));
  ZT_EXPECT_TRUE(cc.cwnd() >= 7100U && cc.cwnd() <= 7200U);
}

ZT_TEST(receive_window_accounting) {
  ReceiveWindow window(1000);
  ZT_EXPECT_EQ(window.advertised(), 1000U);
  ZT_EXPECT_TRUE(window.can_accept(1000));
  ZT_EXPECT_FALSE(window.can_accept(1001));

  window.on_bytes_received(400);
  ZT_EXPECT_EQ(window.advertised(), 600U);
  ZT_EXPECT_TRUE(window.can_accept(600));
  ZT_EXPECT_FALSE(window.can_accept(601));

  window.on_bytes_committed(400);
  ZT_EXPECT_EQ(window.advertised(), 1000U);
  window.on_bytes_committed(500);
  ZT_EXPECT_EQ(window.advertised(), 1000U);

  window.set_buffered(2000);
  ZT_EXPECT_EQ(window.buffered(), 1000U);
  ZT_EXPECT_EQ(window.advertised(), 0U);
}

ZT_TEST(receive_window_capacity_can_be_raised_safely) {
  ReceiveWindow window(1);
  window.on_bytes_received(2);
  ZT_EXPECT_EQ(window.buffered(), 2U);
  ZT_EXPECT_EQ(window.advertised(), 0U);
  ZT_EXPECT_FALSE(window.can_accept(1));

  // The receiver raises a too-small CLI window to one chunk so the sender can
  // finish that chunk instead of deadlocking after its first segment.
  window.set_capacity(4096);
  ZT_EXPECT_EQ(window.capacity(), 4096U);
  ZT_EXPECT_EQ(window.buffered(), 2U);
  ZT_EXPECT_EQ(window.advertised(), 4094U);
  ZT_EXPECT_TRUE(window.can_accept(4094));
  ZT_EXPECT_FALSE(window.can_accept(4095));

  window.set_capacity(0);
  ZT_EXPECT_EQ(window.capacity(), 0U);
  ZT_EXPECT_EQ(window.buffered(), 0U);
  ZT_EXPECT_FALSE(window.can_accept(1));
}

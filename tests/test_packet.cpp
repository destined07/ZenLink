#include "test_framework.hpp"

#include <stdexcept>
#include <string>
#include <vector>

#include "zenlink/protocol/packet.hpp"
#include "zenlink/utils/crc32.hpp"

using namespace zenlink;

namespace {

std::vector<uint8_t> sample_wire() {
  Packet p;
  p.type = PacketType::Data;
  p.flags = kFlagRetransmit;
  p.session_id = 0x1122334455667788ULL;
  p.packet_number = 42;
  p.ack_largest = 7;
  p.ack_delay_us = 1234;
  // ACK ranges are carried newest-first and must be strictly descending.
  p.ack_ranges = {AckRange{10, 10}, AckRange{1, 3}};
  DataBody body;
  body.chunk_index = 5;
  body.offset = 2280;
  body.data = std::vector<uint8_t>(100, 0x5A);
  p.payload = body.serialize();
  return p.serialize(1200);
}

}  // namespace

ZT_TEST(packet_round_trip) {
  const std::vector<uint8_t> wire = sample_wire();
  auto parsed = Packet::parse(wire);
  ZT_ASSERT_TRUE(parsed.has_value());
  ZT_EXPECT_EQ(static_cast<int>(parsed->type), static_cast<int>(PacketType::Data));
  ZT_EXPECT_EQ(parsed->flags, kFlagRetransmit);
  ZT_EXPECT_EQ(parsed->session_id, 0x1122334455667788ULL);
  ZT_EXPECT_EQ(parsed->packet_number, 42U);
  ZT_EXPECT_EQ(parsed->ack_largest, 7U);
  ZT_EXPECT_EQ(parsed->ack_delay_us, 1234U);
  ZT_EXPECT_EQ(parsed->ack_ranges.size(), 2U);
  ZT_EXPECT_EQ(parsed->ack_ranges[0].start, 10U);
  ZT_EXPECT_EQ(parsed->ack_ranges[0].end, 10U);
  ZT_EXPECT_EQ(parsed->ack_ranges[1].start, 1U);
  ZT_EXPECT_EQ(parsed->ack_ranges[1].end, 3U);

  auto body = DataBody::parse(parsed->payload);
  ZT_ASSERT_TRUE(body.has_value());
  ZT_EXPECT_EQ(body->chunk_index, 5U);
  ZT_EXPECT_EQ(body->offset, 2280U);
  ZT_EXPECT_EQ(body->data.size(), 100U);
  ZT_EXPECT_TRUE(body->data == std::vector<uint8_t>(100, 0x5A));
}

ZT_TEST(packet_rejects_corruption_truncation_and_bad_magic) {
  std::vector<uint8_t> wire = sample_wire();
  std::vector<uint8_t> corrupt = wire;
  corrupt[12] ^= 0xFF;
  ZT_EXPECT_FALSE(Packet::parse(corrupt).has_value());

  std::vector<uint8_t> truncated = wire;
  truncated.pop_back();
  ZT_EXPECT_FALSE(Packet::parse(truncated).has_value());

  std::vector<uint8_t> magic = wire;
  magic[0] = 0;
  ZT_EXPECT_FALSE(Packet::parse(magic).has_value());

  ZT_EXPECT_FALSE(Packet::parse(nullptr, 0).has_value());
}

ZT_TEST(packet_rejects_unsupported_version) {
  std::vector<uint8_t> wire = sample_wire();
  wire[4] = kProtocolVersion + 1;
  const uint32_t crc = crc32(wire.data(), wire.size() - kPacketTrailerSize);
  wire[wire.size() - 4] = static_cast<uint8_t>(crc >> 24);
  wire[wire.size() - 3] = static_cast<uint8_t>(crc >> 16);
  wire[wire.size() - 2] = static_cast<uint8_t>(crc >> 8);
  wire[wire.size() - 1] = static_cast<uint8_t>(crc);
  std::string error;
  ZT_EXPECT_FALSE(Packet::parse(wire, &error).has_value());
  ZT_EXPECT_TRUE(error.find("version") != std::string::npos);
}

ZT_TEST(packet_rejects_invalid_sizes) {
  Packet p;
  p.type = PacketType::Ack;
  p.payload = std::vector<uint8_t>(2000, 0);
  bool threw = false;
  try {
    p.serialize(1200);
  } catch (const std::runtime_error&) {
    threw = true;
  }
  ZT_EXPECT_TRUE(threw);

  Packet ranges;
  ranges.type = PacketType::Ack;
  ranges.ack_ranges.assign(kMaxAckRanges + 1, AckRange{1, 1});
  threw = false;
  try {
    ranges.serialize(1200);
  } catch (const std::runtime_error&) {
    threw = true;
  }
  ZT_EXPECT_TRUE(threw);
}

ZT_TEST(data_body_round_trip_and_trailing_bytes) {
  DataBody body;
  body.chunk_index = 123456789;
  body.offset = 4096;
  body.data = {1, 2, 3, 4, 5};
  const std::vector<uint8_t> wire = body.serialize();

  auto parsed = DataBody::parse(wire);
  ZT_ASSERT_TRUE(parsed.has_value());
  ZT_EXPECT_EQ(parsed->chunk_index, body.chunk_index);
  ZT_EXPECT_EQ(parsed->offset, body.offset);
  ZT_EXPECT_TRUE(parsed->data == body.data);

  // The body has no length field: every byte after the 16-byte header is data,
  // and the enclosing packet's payload length is authoritative. A body shorter
  // than the header is the only malformed case.
  std::vector<uint8_t> too_short(kDataHeaderSize - 1, 0);
  ZT_EXPECT_FALSE(DataBody::parse(too_short).has_value());
}

ZT_TEST(control_body_round_trips) {
  AckBody ack;
  ack.flow_window = 4 * 1024 * 1024;
  auto ack_parsed = AckBody::parse(ack.serialize());
  ZT_ASSERT_TRUE(ack_parsed.has_value());
  ZT_EXPECT_EQ(ack_parsed->flow_window, ack.flow_window);

  HelloAckBody hello;
  hello.flow_window = 123456;
  hello.max_datagram = 1400;
  hello.flags = kFlagResume;
  auto hello_parsed = HelloAckBody::parse(hello.serialize());
  ZT_ASSERT_TRUE(hello_parsed.has_value());
  ZT_EXPECT_EQ(hello_parsed->flow_window, hello.flow_window);
  ZT_EXPECT_EQ(hello_parsed->max_datagram, hello.max_datagram);
  ZT_EXPECT_EQ(hello_parsed->flags, hello.flags);

  BitmapBody bitmap;
  bitmap.start_chunk = 64;
  bitmap.chunk_count = 10;
  bitmap.bits = {0b00000101, 0b00000010};
  auto bitmap_parsed = BitmapBody::parse(bitmap.serialize());
  ZT_ASSERT_TRUE(bitmap_parsed.has_value());
  ZT_EXPECT_EQ(bitmap_parsed->start_chunk, bitmap.start_chunk);
  ZT_EXPECT_EQ(bitmap_parsed->chunk_count, bitmap.chunk_count);
  ZT_EXPECT_TRUE(bitmap_parsed->bits == bitmap.bits);

  ErrorBody error;
  error.code = ErrorCode::Busy;
  error.message = "receiver is busy";
  auto error_parsed = ErrorBody::parse(error.serialize());
  ZT_ASSERT_TRUE(error_parsed.has_value());
  ZT_EXPECT_EQ(static_cast<int>(error_parsed->code),
               static_cast<int>(ErrorCode::Busy));
  ZT_EXPECT_EQ(error_parsed->message, error.message);

  FinAckBody fin;
  fin.status = FinStatus::HashMismatch;
  fin.message = "SHA-256 mismatch";
  auto fin_parsed = FinAckBody::parse(fin.serialize());
  ZT_ASSERT_TRUE(fin_parsed.has_value());
  ZT_EXPECT_EQ(static_cast<int>(fin_parsed->status),
               static_cast<int>(FinStatus::HashMismatch));
  ZT_EXPECT_EQ(fin_parsed->message, fin.message);
}

ZT_TEST(ack_range_builder_descends_and_caps) {
  const std::vector<uint64_t> pns = {1, 2, 3, 7, 9, 10};
  const auto ranges = build_ack_ranges(pns);
  ZT_ASSERT_EQ(ranges.size(), 3U);
  ZT_EXPECT_EQ(ranges[0].start, 9U);
  ZT_EXPECT_EQ(ranges[0].end, 10U);
  ZT_EXPECT_EQ(ranges[1].start, 7U);
  ZT_EXPECT_EQ(ranges[1].end, 7U);
  ZT_EXPECT_EQ(ranges[2].start, 1U);
  ZT_EXPECT_EQ(ranges[2].end, 3U);

  const auto capped = build_ack_ranges(pns, 2);
  ZT_ASSERT_EQ(capped.size(), 2U);
  ZT_EXPECT_EQ(capped[0].start, 9U);
  ZT_EXPECT_EQ(capped[1].start, 7U);

  ZT_EXPECT_TRUE(ack_ranges_contain(ranges, 2));
  ZT_EXPECT_TRUE(ack_ranges_contain(ranges, 10));
  ZT_EXPECT_FALSE(ack_ranges_contain(ranges, 8));
  ZT_EXPECT_FALSE(ack_ranges_contain(ranges, 11));
}

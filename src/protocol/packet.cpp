#include "zenlink/protocol/packet.hpp"

#include <algorithm>
#include <cstring>
#include <stdexcept>

#include "zenlink/utils/bytes.hpp"
#include "zenlink/utils/crc32.hpp"

namespace zenlink {
namespace {

bool valid_packet_type(uint8_t t) {
  return t >= static_cast<uint8_t>(PacketType::Hello) &&
         t <= static_cast<uint8_t>(PacketType::Error);
}

void set_error(std::string* error, const std::string& msg) {
  if (error) *error = msg;
}

}  // namespace

std::vector<uint8_t> Packet::serialize(size_t max_datagram) const {
  if (ack_ranges.size() > kMaxAckRanges) {
    throw std::runtime_error("too many ACK ranges");
  }
  if (payload.size() > 0xFFFF) {
    throw std::runtime_error("payload too large");
  }
  const size_t total = kFixedHeaderSize + ack_ranges.size() * kAckRangeSize +
                       payload.size() + kPacketTrailerSize;
  if (total > max_datagram) {
    throw std::runtime_error("packet exceeds maximum datagram size");
  }

  std::vector<uint8_t> out;
  out.reserve(total);
  ByteWriter w(out);
  w.u32(kMagic);
  w.u8(version);
  w.u8(static_cast<uint8_t>(type));
  w.u16(flags);
  w.u64(session_id);
  w.u64(packet_number);
  w.u64(ack_largest);
  w.u32(ack_delay_us);
  w.u8(static_cast<uint8_t>(ack_ranges.size()));
  w.u8(0);  // reserved, must be zero
  w.u16(static_cast<uint16_t>(payload.size()));
  for (const auto& r : ack_ranges) {
    w.u64(r.start);
    w.u32(static_cast<uint32_t>(r.end - r.start));
  }
  w.bytes(payload.data(), payload.size());
  const uint32_t checksum = crc32(out.data(), out.size());
  w.u32(checksum);
  return out;
}

std::optional<Packet> Packet::parse(const uint8_t* data, size_t len,
                                    std::string* error) {
  if (len < kFixedHeaderSize + kPacketTrailerSize) {
    set_error(error, "datagram too short");
    return std::nullopt;
  }
  if (len > 0xFFFF + kFixedHeaderSize + kMaxAckRanges * kAckRangeSize +
                kPacketTrailerSize) {
    set_error(error, "datagram implausibly large");
    return std::nullopt;
  }

  ByteReader r(data, len);
  Packet p;
  try {
    if (r.u32() != kMagic) {
      set_error(error, "bad magic");
      return std::nullopt;
    }
    p.version = r.u8();
    if (p.version != kProtocolVersion) {
      set_error(error, "unsupported version");
      return std::nullopt;
    }
    const uint8_t type = r.u8();
    if (!valid_packet_type(type)) {
      set_error(error, "unknown packet type");
      return std::nullopt;
    }
    p.type = static_cast<PacketType>(type);
    p.flags = r.u16();
    p.session_id = r.u64();
    p.packet_number = r.u64();
    p.ack_largest = r.u64();
    p.ack_delay_us = r.u32();
    const uint8_t range_count = r.u8();
    const uint8_t reserved = r.u8();
    const uint16_t payload_len = r.u16();
    if (range_count > kMaxAckRanges) {
      set_error(error, "too many ACK ranges");
      return std::nullopt;
    }
    if (reserved != 0) {
      set_error(error, "reserved header byte not zero");
      return std::nullopt;
    }
    const size_t expected = kFixedHeaderSize + range_count * kAckRangeSize +
                            payload_len + kPacketTrailerSize;
    if (expected != len) {
      set_error(error, "length mismatch");
      return std::nullopt;
    }

    for (uint8_t i = 0; i < range_count; ++i) {
      AckRange range;
      range.start = r.u64();
      const uint32_t span = r.u32();
      if (span >= kMaxPacketNumbersPerAckRange) {
        set_error(error, "ACK range span too large");
        return std::nullopt;
      }
      range.end = range.start + span;
      if (range.end < range.start) {
        set_error(error, "ACK range overflow");
        return std::nullopt;
      }
      if (!p.ack_ranges.empty() && range.end >= p.ack_ranges.back().start) {
        set_error(error, "ACK ranges not strictly descending");
        return std::nullopt;
      }
      p.ack_ranges.push_back(range);
    }

    p.payload.resize(payload_len);
    if (payload_len > 0) r.bytes(p.payload.data(), payload_len);

    const uint32_t expected_crc = r.u32();
    const uint32_t actual_crc = crc32(data, len - kPacketTrailerSize);
    if (expected_crc != actual_crc) {
      set_error(error, "bad CRC32");
      return std::nullopt;
    }
    if (!r.at_end()) {
      set_error(error, "trailing bytes");
      return std::nullopt;
    }
  } catch (const std::exception& e) {
    set_error(error, e.what());
    return std::nullopt;
  }
  return p;
}

std::optional<Packet> Packet::parse(const std::vector<uint8_t>& data,
                                    std::string* error) {
  return parse(data.data(), data.size(), error);
}

std::vector<uint8_t> DataBody::serialize() const {
  std::vector<uint8_t> out;
  out.reserve(kDataHeaderSize + data.size());
  ByteWriter w(out);
  w.u64(chunk_index);
  w.u64(offset);
  w.bytes(data.data(), data.size());
  return out;
}

std::optional<DataBody> DataBody::parse(const std::vector<uint8_t>& payload,
                                        std::string* error) {
  if (payload.size() < kDataHeaderSize) {
    set_error(error, "data body too short");
    return std::nullopt;
  }
  ByteReader r(payload);
  DataBody b;
  try {
    b.chunk_index = r.u64();
    b.offset = r.u64();
    b.data.resize(r.remaining());
    if (!b.data.empty()) r.bytes(b.data.data(), b.data.size());
  } catch (const std::exception& e) {
    set_error(error, e.what());
    return std::nullopt;
  }
  return b;
}

std::vector<uint8_t> AckBody::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.u32(flow_window);
  return out;
}

std::optional<AckBody> AckBody::parse(const std::vector<uint8_t>& payload) {
  if (payload.size() != 4) return std::nullopt;
  ByteReader r(payload);
  AckBody b;
  b.flow_window = r.u32();
  return b;
}

std::vector<uint8_t> HelloAckBody::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.u32(flow_window);
  w.u16(max_datagram);
  w.u16(flags);
  return out;
}

std::optional<HelloAckBody> HelloAckBody::parse(const std::vector<uint8_t>& payload) {
  if (payload.size() != 8) return std::nullopt;
  ByteReader r(payload);
  HelloAckBody b;
  b.flow_window = r.u32();
  b.max_datagram = r.u16();
  b.flags = r.u16();
  if (b.max_datagram < kMinMtu || b.max_datagram > kMaxMtu) return std::nullopt;
  return b;
}

std::vector<uint8_t> BitmapBody::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.u64(start_chunk);
  w.u32(chunk_count);
  w.bytes(bits.data(), bits.size());
  return out;
}

std::optional<BitmapBody> BitmapBody::parse(const std::vector<uint8_t>& payload) {
  if (payload.size() < 12) return std::nullopt;
  ByteReader r(payload);
  BitmapBody b;
  b.start_chunk = r.u64();
  b.chunk_count = r.u32();
  if (b.chunk_count == 0) return std::nullopt;
  const size_t expected_bits = (static_cast<size_t>(b.chunk_count) + 7) / 8;
  if (r.remaining() != expected_bits) return std::nullopt;
  b.bits.resize(expected_bits);
  if (expected_bits > 0) r.bytes(b.bits.data(), expected_bits);
  return b;
}

std::vector<uint8_t> ErrorBody::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.u16(static_cast<uint16_t>(code));
  w.string_u16(message);
  return out;
}

std::optional<ErrorBody> ErrorBody::parse(const std::vector<uint8_t>& payload) {
  if (payload.size() < 4) return std::nullopt;
  ByteReader r(payload);
  ErrorBody b;
  try {
    b.code = static_cast<ErrorCode>(r.u16());
    b.message = r.string_u16();
    if (!r.at_end()) return std::nullopt;
  } catch (const std::exception&) {
    return std::nullopt;
  }
  return b;
}

std::vector<uint8_t> FinAckBody::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.u16(static_cast<uint16_t>(status));
  w.string_u16(message);
  return out;
}

std::optional<FinAckBody> FinAckBody::parse(const std::vector<uint8_t>& payload) {
  if (payload.size() < 4) return std::nullopt;
  ByteReader r(payload);
  FinAckBody b;
  try {
    b.status = static_cast<FinStatus>(r.u16());
    b.message = r.string_u16();
    if (!r.at_end()) return std::nullopt;
  } catch (const std::exception&) {
    return std::nullopt;
  }
  return b;
}

std::vector<AckRange> build_ack_ranges(const std::vector<uint64_t>& packet_numbers,
                                       size_t max_ranges) {
  std::vector<AckRange> ranges;
  if (packet_numbers.empty() || max_ranges == 0) return ranges;
  std::vector<uint64_t> sorted = packet_numbers;
  std::sort(sorted.begin(), sorted.end());
  sorted.erase(std::unique(sorted.begin(), sorted.end()), sorted.end());

  // Walk from the highest packet number downward, coalescing contiguous runs.
  size_t i = sorted.size();
  while (i > 0 && ranges.size() < max_ranges) {
    AckRange r;
    r.end = sorted[i - 1];
    r.start = r.end;
    --i;
    while (i > 0 && sorted[i - 1] + 1 == r.start) {
      r.start = sorted[i - 1];
      --i;
    }
    ranges.push_back(r);
  }
  return ranges;
}

bool ack_ranges_contain(const std::vector<AckRange>& ranges, uint64_t pn) {
  for (const auto& r : ranges) {
    if (pn >= r.start && pn <= r.end) return true;
  }
  return false;
}

}  // namespace zenlink

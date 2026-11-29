#pragma once

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "zenlink/protocol/constants.hpp"

namespace zenlink {

struct AckRange {
  uint64_t start = 0;  // lowest packet number in the range
  uint64_t end = 0;    // highest packet number in the range, inclusive
};

// A parsed ZenLink packet. Payload interpretation depends on `type`; the
// helper body structs below handle that interpretation.
struct Packet {
  uint8_t version = kProtocolVersion;
  PacketType type = PacketType::Data;
  uint16_t flags = 0;
  uint64_t session_id = 0;
  uint64_t packet_number = 0;
  uint64_t ack_largest = 0;
  uint32_t ack_delay_us = 0;
  std::vector<AckRange> ack_ranges;
  std::vector<uint8_t> payload;

  // Serializes header, ACK ranges, payload and CRC trailer. Throws
  // std::runtime_error if the result would exceed `max_datagram`.
  std::vector<uint8_t> serialize(size_t max_datagram = kDefaultMtu) const;

  // Parses and fully validates a datagram. Returns std::nullopt on any
  // malformed field, bad checksum, or inconsistent length.
  static std::optional<Packet> parse(const uint8_t* data, size_t len,
                                     std::string* error = nullptr);
  static std::optional<Packet> parse(const std::vector<uint8_t>& data,
                                     std::string* error = nullptr);
};

struct DataBody {
  uint64_t chunk_index = 0;
  uint64_t offset = 0;  // byte offset within the chunk
  std::vector<uint8_t> data;

  std::vector<uint8_t> serialize() const;
  static std::optional<DataBody> parse(const std::vector<uint8_t>& payload,
                                       std::string* error = nullptr);
};

struct AckBody {
  uint32_t flow_window = 0;
  std::vector<uint8_t> serialize() const;
  static std::optional<AckBody> parse(const std::vector<uint8_t>& payload);
};

struct HelloAckBody {
  uint32_t flow_window = 0;
  uint16_t max_datagram = kDefaultMtu;
  uint16_t flags = 0;
  std::vector<uint8_t> serialize() const;
  static std::optional<HelloAckBody> parse(const std::vector<uint8_t>& payload);
};

struct BitmapBody {
  uint64_t start_chunk = 0;
  uint32_t chunk_count = 0;
  std::vector<uint8_t> bits;  // ceil(chunk_count / 8) bytes, LSB-first

  std::vector<uint8_t> serialize() const;
  static std::optional<BitmapBody> parse(const std::vector<uint8_t>& payload);
};

struct ErrorBody {
  ErrorCode code = ErrorCode::Internal;
  std::string message;
  std::vector<uint8_t> serialize() const;
  static std::optional<ErrorBody> parse(const std::vector<uint8_t>& payload);
};

struct FinAckBody {
  FinStatus status = FinStatus::Ok;
  std::string message;
  std::vector<uint8_t> serialize() const;
  static std::optional<FinAckBody> parse(const std::vector<uint8_t>& payload);
};

// Generates descending, non-overlapping ACK ranges from a set of received
// packet numbers. At most kMaxAckRanges ranges are returned, keeping the
// highest packet numbers (the ones a sender needs most).
std::vector<AckRange> build_ack_ranges(const std::vector<uint64_t>& packet_numbers,
                                       size_t max_ranges = kMaxAckRanges);

bool ack_ranges_contain(const std::vector<AckRange>& ranges, uint64_t pn);

}  // namespace zenlink

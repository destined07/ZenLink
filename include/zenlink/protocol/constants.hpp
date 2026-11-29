#pragma once

#include <cstddef>
#include <cstdint>

namespace zenlink {

// Wire identification. The magic is the ASCII bytes "ZLNK".
inline constexpr uint32_t kMagic = 0x5A4C4E4BU;
inline constexpr uint8_t kProtocolVersion = 1;

// Fixed header is 40 bytes, ACK ranges are 12 bytes each, and every packet
// ends with a 4-byte CRC32 trailer.
inline constexpr size_t kFixedHeaderSize = 40;
inline constexpr size_t kAckRangeSize = 12;
inline constexpr size_t kPacketTrailerSize = 4;
inline constexpr size_t kMaxAckRanges = 16;
inline constexpr size_t kDataHeaderSize = 16;  // chunk index + offset
inline constexpr size_t kMaxPacketNumbersPerAckRange = 1U << 20;

inline constexpr uint16_t kDefaultMtu = 1200;
inline constexpr uint16_t kMinMtu = 256;
inline constexpr uint16_t kMaxMtu = 9000;

inline constexpr uint32_t kDefaultChunkSize = 64U * 1024U;
inline constexpr uint32_t kMinChunkSize = 1024U;
// A chunk must fit in at most 64 transport segments so that per-chunk
// bookkeeping can use a single 64-bit mask.
inline constexpr uint32_t kMaxSegmentsPerChunk = 64;

inline constexpr uint64_t kDefaultFlowWindow = 4ULL * 1024ULL * 1024ULL;
inline constexpr uint64_t kDefaultMaxFileSize = 8ULL * 1024ULL * 1024ULL * 1024ULL;

inline constexpr uint64_t kInitialCwndPackets = 10;
inline constexpr uint64_t kInitialRtoUs = 1'000'000;
inline constexpr uint64_t kMaxRtoUs = 60'000'000;
inline constexpr uint64_t kMinRtoUs = 200'000;
inline constexpr uint64_t kDefaultAckDelayMs = 25;
inline constexpr uint64_t kPacketLossThreshold = 3;
inline constexpr uint64_t kDefaultSessionIdleTimeoutMs = 30'000;
inline constexpr uint64_t kDefaultHandshakeIntervalMs = 500;
inline constexpr uint64_t kDefaultHandshakeAttempts = 5;
inline constexpr uint64_t kMaxSegmentRetransmissions = 10;
inline constexpr uint64_t kDefaultProgressTimeoutMs = 30'000;
inline constexpr uint64_t kCompletionGraceMs = 2'000;

// The sender stops growing its congestion window above this value. It is a
// safety cap, not a tuning knob.
inline constexpr uint64_t kMaxCwndBytes = 1ULL * 1024ULL * 1024ULL * 1024ULL;

enum class PacketType : uint8_t {
  Hello = 1,
  HelloAck = 2,
  Data = 3,
  Ack = 4,
  Fin = 5,
  FinAck = 6,
  Bitmap = 7,
  Ready = 8,
  Error = 9,
};

enum PacketFlags : uint16_t {
  kFlagResume = 0x0001,
  kFlagRetransmit = 0x0002,
};

enum class ErrorCode : uint16_t {
  Busy = 1,
  BadMetadata = 2,
  FileExists = 3,
  MetadataMismatch = 4,
  FileTooLarge = 5,
  Internal = 6,
  BadSession = 7,
};

enum class FinStatus : uint16_t {
  Ok = 0,
  HashMismatch = 1,
  Incomplete = 2,
};

inline constexpr size_t max_data_payload(size_t mtu) {
  return mtu - kFixedHeaderSize - kDataHeaderSize - kPacketTrailerSize;
}

inline constexpr size_t max_data_payload_without_ranges(size_t mtu) {
  return mtu - kFixedHeaderSize - kDataHeaderSize - kPacketTrailerSize;
}

}  // namespace zenlink

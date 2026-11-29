#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "zenlink/utils/bytes.hpp"
#include "zenlink/utils/sha256.hpp"

namespace zenlink {

// Minimal TCP baseline wire format: a fixed metadata header followed by the
// raw file bytes. It exists only to provide an honest comparison point for
// ZenLink; it is not a general-purpose file-transfer protocol.
inline constexpr uint32_t kTcpMagic = 0x5A544350U;  // "ZTCP"
inline constexpr uint16_t kTcpVersion = 1;

struct TcpHeader {
  std::string filename;
  uint64_t file_size = 0;
  Sha256Digest sha256{};

  std::vector<uint8_t> serialize() const {
    std::vector<uint8_t> out;
    ByteWriter w(out);
    w.u32(kTcpMagic);
    w.u16(kTcpVersion);
    w.string_u16(filename);
    w.u64(file_size);
    w.bytes(sha256.data(), sha256.size());
    return out;
  }
};

struct TcpStats {
  bool ok = false;
  std::string error;
  uint64_t file_size = 0;
  uint64_t bytes_transferred = 0;
  uint64_t duration_ms = 0;
  double throughput_mbps = 0.0;
  uint64_t cpu_user_ms = 0;
  uint64_t cpu_sys_ms = 0;
};

}  // namespace zenlink

#pragma once

#include <cstddef>
#include <cstdint>

namespace zenlink {

// CRC-32 (IEEE 802.3 polynomial 0xEDB88320). Used as a fast packet-level
// corruption detector. It is not a cryptographic integrity mechanism; the
// end-to-end SHA-256 verification provides that.
uint32_t crc32(const void* data, size_t len, uint32_t seed = 0);

}  // namespace zenlink

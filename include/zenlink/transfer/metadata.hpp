#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include "zenlink/protocol/constants.hpp"
#include "zenlink/utils/sha256.hpp"

namespace zenlink {

// Transfer metadata exchanged in the HELLO packet and persisted in resume
// sidecar files.
struct FileMetadata {
  std::string filename;                 // already sanitized
  uint64_t file_size = 0;
  uint32_t chunk_size = 0;
  uint64_t total_chunks = 0;
  uint16_t max_datagram = kDefaultMtu;
  Sha256Digest sha256{};
  Sha256Digest transfer_id{};

  std::vector<uint8_t> serialize() const;
  static std::optional<FileMetadata> parse(const std::vector<uint8_t>& payload,
                                           std::string* error = nullptr);
};

// Hashes the file and builds complete metadata. Fails if the file is not a
// regular readable file or its size is not representable.
bool build_file_metadata(const std::string& path, uint32_t chunk_size,
                         uint16_t max_datagram, FileMetadata* out,
                         std::string* error);

// Stable identity for resumption. Deliberately excludes max_datagram so a
// transfer can resume over a path with a different MTU.
Sha256Digest compute_transfer_id(const std::string& filename, uint64_t file_size,
                                 uint32_t chunk_size, const Sha256Digest& sha256);

uint64_t chunk_count_for(uint64_t file_size, uint32_t chunk_size);

// True when chunk_size can be represented by at most kMaxSegmentsPerChunk
// transport segments at the given MTU.
bool valid_chunk_size(uint32_t chunk_size, uint16_t mtu);

// Reduces an untrusted filename to a single safe path component. Strips
// directories, control characters and path separators; never returns empty,
// "." or "..".
std::string sanitize_filename(const std::string& raw);

}  // namespace zenlink

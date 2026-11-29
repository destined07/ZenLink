#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "zenlink/transfer/metadata.hpp"

namespace zenlink {

// Persistent resume state: the transfer identity plus a bitmap of chunks whose
// bytes have been written *and* fsynced. The bitmap never claims durability
// for data that has not been flushed.
struct ResumeState {
  FileMetadata metadata;
  std::vector<uint8_t> bitmap;  // ceil(total_chunks / 8) bytes, LSB-first

  void ensure_bitmap();
  bool has_chunk(uint64_t index) const;
  void set_chunk(uint64_t index);
  uint64_t completed_chunks() const;
  uint64_t completed_bytes() const;
};

std::string part_path_for(const std::string& output_dir, const std::string& filename);
std::string meta_path_for(const std::string& output_dir, const std::string& filename);

class ResumeStore {
 public:
  // Loads and fully validates a sidecar file (magic, checksum, bitmap size,
  // transfer id). Returns false with a message on any inconsistency.
  static bool load(const std::string& path, ResumeState* out, std::string* error);

  // Writes a temporary file, fsyncs it, atomically renames it over the target,
  // and fsyncs the containing directory.
  static bool save_atomic(const std::string& path, const ResumeState& state,
                          std::string* error);
};

}  // namespace zenlink

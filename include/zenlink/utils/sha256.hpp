#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

namespace zenlink {

using Sha256Digest = std::array<uint8_t, 32>;

// Thin wrapper over libsodium's SHA-256 implementation. We deliberately do not
// implement the hash ourselves.
class Sha256 {
 public:
  Sha256();
  ~Sha256();
  Sha256(const Sha256&) = delete;
  Sha256& operator=(const Sha256&) = delete;

  void update(const void* data, size_t len);
  Sha256Digest final();

  static Sha256Digest hash(const void* data, size_t len);
  static Sha256Digest hash_string(const std::string& s);

 private:
  struct State;
  State* state_;
};

// Streams a file through SHA-256 in fixed-size blocks. Returns false and fills
// `error` if the file cannot be read.
bool sha256_file(const std::string& path, Sha256Digest* digest, std::string* error);

std::string hex_digest(const Sha256Digest& digest);
bool parse_hex_digest(const std::string& hex, Sha256Digest* digest);

}  // namespace zenlink

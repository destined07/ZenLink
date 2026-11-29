#include "zenlink/utils/sha256.hpp"

#include <sodium.h>

#include <cerrno>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <vector>

namespace zenlink {

struct Sha256::State {
  crypto_hash_sha256_state inner{};
  bool finalized = false;
};

Sha256::Sha256() : state_(new State()) {
  if (sodium_init() < 0) {
    delete state_;
    throw std::runtime_error("libsodium initialization failed");
  }
  crypto_hash_sha256_init(&state_->inner);
}

Sha256::~Sha256() { delete state_; }

void Sha256::update(const void* data, size_t len) {
  if (state_->finalized) throw std::runtime_error("SHA-256 already finalized");
  crypto_hash_sha256_update(&state_->inner, static_cast<const unsigned char*>(data), len);
}

Sha256Digest Sha256::final() {
  if (state_->finalized) throw std::runtime_error("SHA-256 already finalized");
  Sha256Digest out{};
  crypto_hash_sha256_final(&state_->inner, out.data());
  state_->finalized = true;
  return out;
}

Sha256Digest Sha256::hash(const void* data, size_t len) {
  Sha256 h;
  h.update(data, len);
  return h.final();
}

Sha256Digest Sha256::hash_string(const std::string& s) {
  return hash(s.data(), s.size());
}

bool sha256_file(const std::string& path, Sha256Digest* digest, std::string* error) {
  FILE* f = std::fopen(path.c_str(), "rb");
  if (!f) {
    if (error) *error = "cannot open file for hashing: " + std::string(std::strerror(errno));
    return false;
  }
  Sha256 h;
  std::vector<uint8_t> buf(1U << 20);
  for (;;) {
    const size_t n = std::fread(buf.data(), 1, buf.size(), f);
    if (n > 0) h.update(buf.data(), n);
    if (n < buf.size()) {
      if (std::ferror(f)) {
        if (error) *error = "read error while hashing";
        std::fclose(f);
        return false;
      }
      break;
    }
  }
  std::fclose(f);
  *digest = h.final();
  return true;
}

std::string hex_digest(const Sha256Digest& digest) {
  static const char* hex = "0123456789abcdef";
  std::string out;
  out.resize(64);
  for (size_t i = 0; i < digest.size(); ++i) {
    out[2 * i] = hex[digest[i] >> 4];
    out[2 * i + 1] = hex[digest[i] & 0x0F];
  }
  return out;
}

bool parse_hex_digest(const std::string& hex, Sha256Digest* digest) {
  if (hex.size() != 64) return false;
  auto nibble = [](char c) -> int {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
  };
  for (size_t i = 0; i < 32; ++i) {
    const int hi = nibble(hex[2 * i]);
    const int lo = nibble(hex[2 * i + 1]);
    if (hi < 0 || lo < 0) return false;
    (*digest)[i] = static_cast<uint8_t>((hi << 4) | lo);
  }
  return true;
}

}  // namespace zenlink

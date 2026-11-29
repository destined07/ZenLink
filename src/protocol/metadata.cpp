#include "zenlink/transfer/metadata.hpp"

#include <sys/stat.h>

#include <algorithm>
#include <cctype>
#include <filesystem>
#include <stdexcept>

#include "zenlink/utils/bytes.hpp"

namespace zenlink {
namespace {

void set_error(std::string* error, const std::string& msg) {
  if (error) *error = msg;
}

bool is_regular_file(const std::string& path, uint64_t* size) {
  struct stat st {};
  if (::stat(path.c_str(), &st) != 0) return false;
  if (!S_ISREG(st.st_mode)) return false;
  *size = static_cast<uint64_t>(st.st_size);
  return true;
}

}  // namespace

std::vector<uint8_t> FileMetadata::serialize() const {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.string_u16(filename);
  w.u64(file_size);
  w.u32(chunk_size);
  w.u64(total_chunks);
  w.u16(max_datagram);
  w.bytes(sha256.data(), sha256.size());
  w.bytes(transfer_id.data(), transfer_id.size());
  return out;
}

std::optional<FileMetadata> FileMetadata::parse(const std::vector<uint8_t>& payload,
                                                std::string* error) {
  ByteReader r(payload);
  FileMetadata m;
  try {
    m.filename = r.string_u16();
    m.file_size = r.u64();
    m.chunk_size = r.u32();
    m.total_chunks = r.u64();
    m.max_datagram = r.u16();
    r.bytes(m.sha256.data(), m.sha256.size());
    r.bytes(m.transfer_id.data(), m.transfer_id.size());
    if (!r.at_end()) {
      set_error(error, "trailing bytes in metadata");
      return std::nullopt;
    }
  } catch (const std::exception& e) {
    set_error(error, e.what());
    return std::nullopt;
  }

  if (m.filename.empty() || m.filename.size() > 255) {
    set_error(error, "invalid filename length");
    return std::nullopt;
  }
  if (sanitize_filename(m.filename) != m.filename) {
    set_error(error, "filename is not sanitized");
    return std::nullopt;
  }
  if (m.max_datagram < kMinMtu || m.max_datagram > kMaxMtu) {
    set_error(error, "invalid maximum datagram size");
    return std::nullopt;
  }
  if (m.chunk_size < kMinChunkSize ||
      m.chunk_size > kMaxSegmentsPerChunk * max_data_payload(m.max_datagram)) {
    set_error(error, "invalid chunk size for datagram size");
    return std::nullopt;
  }
  if (m.file_size > (1ULL << 62)) {
    set_error(error, "file size out of supported range");
    return std::nullopt;
  }
  if (m.total_chunks != chunk_count_for(m.file_size, m.chunk_size)) {
    set_error(error, "chunk count does not match file size");
    return std::nullopt;
  }
  const Sha256Digest expected =
      compute_transfer_id(m.filename, m.file_size, m.chunk_size, m.sha256);
  if (expected != m.transfer_id) {
    set_error(error, "transfer id mismatch");
    return std::nullopt;
  }
  return m;
}

uint64_t chunk_count_for(uint64_t file_size, uint32_t chunk_size) {
  if (file_size == 0) return 0;
  return (file_size + chunk_size - 1) / chunk_size;
}

bool valid_chunk_size(uint32_t chunk_size, uint16_t mtu) {
  if (mtu < kMinMtu || mtu > kMaxMtu) return false;
  if (chunk_size < kMinChunkSize) return false;
  const size_t seg = max_data_payload(mtu);
  if (seg == 0) return false;
  return chunk_size <= kMaxSegmentsPerChunk * seg;
}

Sha256Digest compute_transfer_id(const std::string& filename, uint64_t file_size,
                                 uint32_t chunk_size, const Sha256Digest& sha256) {
  std::vector<uint8_t> buf;
  ByteWriter w(buf);
  w.string_u16(filename);
  w.u64(file_size);
  w.u32(chunk_size);
  w.bytes(sha256.data(), sha256.size());
  return Sha256::hash(buf.data(), buf.size());
}

bool build_file_metadata(const std::string& path, uint32_t chunk_size,
                         uint16_t max_datagram, FileMetadata* out,
                         std::string* error) {
  uint64_t size = 0;
  if (!is_regular_file(path, &size)) {
    set_error(error, "input is not a regular file");
    return false;
  }
  if (size > (1ULL << 62)) {
    set_error(error, "file too large");
    return false;
  }
  if (!valid_chunk_size(chunk_size, max_datagram)) {
    set_error(error, "chunk size is invalid for the selected datagram size");
    return false;
  }
  FileMetadata m;
  m.filename = sanitize_filename(std::filesystem::path(path).filename().string());
  m.file_size = size;
  m.chunk_size = chunk_size;
  m.total_chunks = chunk_count_for(size, chunk_size);
  m.max_datagram = max_datagram;
  if (!sha256_file(path, &m.sha256, error)) return false;
  m.transfer_id = compute_transfer_id(m.filename, m.file_size, m.chunk_size, m.sha256);
  *out = m;
  return true;
}

std::string sanitize_filename(const std::string& raw) {
  std::string name;
  // Keep only the final path component regardless of separator style.
  size_t start = 0;
  for (size_t i = 0; i < raw.size(); ++i) {
    if (raw[i] == '/' || raw[i] == '\\') start = i + 1;
  }
  name = raw.substr(start);

  std::string cleaned;
  cleaned.reserve(name.size());
  for (unsigned char c : name) {
    if (c < 0x20 || c == 0x7F) continue;
    if (c == '/' || c == '\\' || c == ':') {
      cleaned.push_back('_');
    } else {
      cleaned.push_back(static_cast<char>(c));
    }
  }
  while (!cleaned.empty() && (cleaned.back() == ' ' || cleaned.back() == '.')) {
    cleaned.pop_back();
  }
  while (!cleaned.empty() && cleaned.front() == ' ') cleaned.erase(cleaned.begin());
  if (cleaned.empty() || cleaned == "." || cleaned == "..") {
    cleaned = "received_file";
  }
  if (cleaned.size() > 200) cleaned.resize(200);
  return cleaned;
}

}  // namespace zenlink

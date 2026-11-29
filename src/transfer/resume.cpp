#include "zenlink/transfer/resume.hpp"

#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

#include <algorithm>
#include <cerrno>
#include <cstring>
#include <filesystem>

#include "zenlink/transfer/file_io.hpp"
#include "zenlink/utils/bytes.hpp"
#include "zenlink/utils/sha256.hpp"

namespace zenlink {
namespace {

constexpr char kMetaMagic[8] = {'Z', 'L', 'M', 'E', 'T', 'A', '0', '1'};
constexpr uint16_t kMetaVersion = 1;

void set_error(std::string* error, const std::string& msg) {
  if (error) *error = msg;
}

bool write_all(int fd, const uint8_t* data, size_t len) {
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::write(fd, data + done, len - done);
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (n == 0) return false;
    done += static_cast<size_t>(n);
  }
  return true;
}

bool read_all(int fd, uint8_t* data, size_t len) {
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::read(fd, data + done, len - done);
    if (n < 0) {
      if (errno == EINTR) continue;
      return false;
    }
    if (n == 0) return false;
    done += static_cast<size_t>(n);
  }
  return true;
}

std::vector<uint8_t> encode_state(const ResumeState& state) {
  std::vector<uint8_t> out;
  ByteWriter w(out);
  w.bytes(kMetaMagic, sizeof(kMetaMagic));
  w.u16(kMetaVersion);
  w.string_u16(state.metadata.filename);
  w.u64(state.metadata.file_size);
  w.u32(state.metadata.chunk_size);
  w.u64(state.metadata.total_chunks);
  w.u16(state.metadata.max_datagram);
  w.bytes(state.metadata.sha256.data(), state.metadata.sha256.size());
  w.bytes(state.metadata.transfer_id.data(), state.metadata.transfer_id.size());
  w.u64(state.bitmap.size());
  w.bytes(state.bitmap.data(), state.bitmap.size());
  const Sha256Digest checksum = Sha256::hash(out.data(), out.size());
  w.bytes(checksum.data(), checksum.size());
  return out;
}

}  // namespace

void ResumeState::ensure_bitmap() {
  const size_t bytes = static_cast<size_t>((metadata.total_chunks + 7) / 8);
  bitmap.resize(bytes, 0);
}

bool ResumeState::has_chunk(uint64_t index) const {
  if (index >= metadata.total_chunks) return false;
  const size_t byte = static_cast<size_t>(index / 8);
  const uint8_t bit = static_cast<uint8_t>(1U << (index % 8));
  return byte < bitmap.size() && (bitmap[byte] & bit) != 0;
}

void ResumeState::set_chunk(uint64_t index) {
  if (index >= metadata.total_chunks) return;
  const size_t byte = static_cast<size_t>(index / 8);
  if (byte >= bitmap.size()) bitmap.resize(byte + 1, 0);
  bitmap[byte] |= static_cast<uint8_t>(1U << (index % 8));
}

uint64_t ResumeState::completed_chunks() const {
  uint64_t count = 0;
  for (uint8_t b : bitmap) {
    while (b) {
      count += b & 1U;
      b >>= 1;
    }
  }
  return count;
}

uint64_t ResumeState::completed_bytes() const {
  uint64_t bytes = 0;
  for (uint64_t chunk = 0; chunk < metadata.total_chunks; ++chunk) {
    if (!has_chunk(chunk)) continue;
    const uint64_t start = chunk * metadata.chunk_size;
    const uint64_t remaining = metadata.file_size - start;
    bytes += std::min<uint64_t>(metadata.chunk_size, remaining);
  }
  return bytes;
}

std::string part_path_for(const std::string& output_dir,
                          const std::string& filename) {
  return (std::filesystem::path(output_dir) / (filename + ".part")).string();
}

std::string meta_path_for(const std::string& output_dir,
                          const std::string& filename) {
  return (std::filesystem::path(output_dir) / ("." + filename + ".part.meta")).string();
}

bool ResumeStore::load(const std::string& path, ResumeState* out, std::string* error) {
  const int fd = ::open(path.c_str(), O_RDONLY | O_NOFOLLOW);
  if (fd < 0) {
    set_error(error, "cannot open resume metadata: " + std::string(std::strerror(errno)));
    return false;
  }
  struct stat st {};
  if (::fstat(fd, &st) != 0 || !S_ISREG(st.st_mode) || st.st_size < 8 + 2 + 32) {
    set_error(error, "resume metadata is not a valid regular file");
    ::close(fd);
    return false;
  }
  std::vector<uint8_t> data(static_cast<size_t>(st.st_size));
  const bool ok = read_all(fd, data.data(), data.size());
  ::close(fd);
  if (!ok) {
    set_error(error, "short read of resume metadata");
    return false;
  }

  // The final 32 bytes are SHA-256 over everything before them.
  if (data.size() < 32) {
    set_error(error, "resume metadata too short");
    return false;
  }
  const Sha256Digest expected = Sha256::hash(data.data(), data.size() - 32);
  if (std::memcmp(expected.data(), data.data() + data.size() - 32, 32) != 0) {
    set_error(error, "resume metadata checksum mismatch");
    return false;
  }

  ByteReader r(data.data(), data.size() - 32);
  ResumeState state;
  try {
    uint8_t magic[8];
    r.bytes(magic, sizeof(magic));
    if (std::memcmp(magic, kMetaMagic, sizeof(magic)) != 0) {
      set_error(error, "bad resume metadata magic");
      return false;
    }
    if (r.u16() != kMetaVersion) {
      set_error(error, "unsupported resume metadata version");
      return false;
    }
    state.metadata.filename = r.string_u16();
    state.metadata.file_size = r.u64();
    state.metadata.chunk_size = r.u32();
    state.metadata.total_chunks = r.u64();
    state.metadata.max_datagram = r.u16();
    r.bytes(state.metadata.sha256.data(), state.metadata.sha256.size());
    r.bytes(state.metadata.transfer_id.data(), state.metadata.transfer_id.size());
    const uint64_t bitmap_bytes = r.u64();
    if (bitmap_bytes != (state.metadata.total_chunks + 7) / 8) {
      set_error(error, "resume bitmap size mismatch");
      return false;
    }
    if (bitmap_bytes > r.remaining()) {
      set_error(error, "truncated resume bitmap");
      return false;
    }
    state.bitmap.resize(static_cast<size_t>(bitmap_bytes));
    if (bitmap_bytes > 0) r.bytes(state.bitmap.data(), state.bitmap.size());
    if (!r.at_end()) {
      set_error(error, "trailing bytes in resume metadata");
      return false;
    }
    // Bits beyond total_chunks must not be set.
    for (uint64_t bit = state.metadata.total_chunks;
         bit < static_cast<uint64_t>(state.bitmap.size()) * 8; ++bit) {
      if (state.bitmap[bit / 8] & (1U << (bit % 8))) {
        set_error(error, "resume bitmap has out-of-range bits");
        return false;
      }
    }
  } catch (const std::exception& e) {
    set_error(error, e.what());
    return false;
  }

  if (state.metadata.filename.empty() ||
      sanitize_filename(state.metadata.filename) != state.metadata.filename ||
      state.metadata.total_chunks !=
          chunk_count_for(state.metadata.file_size, state.metadata.chunk_size) ||
      state.metadata.chunk_size == 0) {
    set_error(error, "invalid fields in resume metadata");
    return false;
  }
  const Sha256Digest expected_id =
      compute_transfer_id(state.metadata.filename, state.metadata.file_size,
                          state.metadata.chunk_size, state.metadata.sha256);
  if (expected_id != state.metadata.transfer_id) {
    set_error(error, "resume transfer id mismatch");
    return false;
  }
  *out = std::move(state);
  return true;
}

bool ResumeStore::save_atomic(const std::string& path, const ResumeState& state,
                              std::string* error) {
  const std::vector<uint8_t> data = encode_state(state);
  std::string tmpl = path + ".tmpXXXXXX";
  std::vector<char> name(tmpl.begin(), tmpl.end());
  name.push_back('\0');
  const int fd = ::mkstemp(name.data());
  if (fd < 0) {
    set_error(error, "cannot create temporary resume metadata: " +
                         std::string(std::strerror(errno)));
    return false;
  }
  bool ok = write_all(fd, data.data(), data.size());
  if (ok && ::fsync(fd) != 0) ok = false;
  if (::close(fd) != 0) ok = false;
  if (!ok) {
    set_error(error, "failed to write resume metadata: " +
                         std::string(std::strerror(errno)));
    ::unlink(name.data());
    return false;
  }
  if (::rename(name.data(), path.c_str()) != 0) {
    set_error(error, "failed to install resume metadata: " +
                         std::string(std::strerror(errno)));
    ::unlink(name.data());
    return false;
  }
  const std::string dir = std::filesystem::path(path).parent_path().string();
  return fsync_directory(dir.empty() ? "." : dir, error);
}

}  // namespace zenlink

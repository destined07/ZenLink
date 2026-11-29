#include "zenlink/transfer/file_io.hpp"

#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

#include <cerrno>
#include <cstring>
#include <vector>

namespace zenlink {
namespace {

std::string errno_message(const std::string& what) {
  return what + ": " + std::strerror(errno);
}

}  // namespace

FileReader::~FileReader() { close(); }

bool FileReader::open(const std::string& path, std::string* error) {
  close();
  fd_ = ::open(path.c_str(), O_RDONLY);
  if (fd_ < 0) {
    if (error) *error = errno_message("cannot open input file");
    return false;
  }
  struct stat st {};
  if (::fstat(fd_, &st) != 0 || !S_ISREG(st.st_mode)) {
    if (error) *error = "input is not a regular file";
    close();
    return false;
  }
  size_ = static_cast<uint64_t>(st.st_size);
  return true;
}

bool FileReader::read_at(uint64_t offset, void* buffer, size_t len,
                         std::string* error) const {
  auto* out = static_cast<uint8_t*>(buffer);
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::pread(fd_, out + done, len - done,
                              static_cast<off_t>(offset + done));
    if (n < 0) {
      if (errno == EINTR) continue;
      if (error) *error = errno_message("read failed");
      return false;
    }
    if (n == 0) {
      if (error) *error = "unexpected end of file while reading";
      return false;
    }
    done += static_cast<size_t>(n);
  }
  return true;
}

void FileReader::close() {
  if (fd_ >= 0) {
    ::close(fd_);
    fd_ = -1;
  }
}

FileWriter::~FileWriter() { close(); }

bool FileWriter::open(const std::string& path, uint64_t final_size, bool create,
                      std::string* error) {
  close();
  int flags = O_RDWR | O_NOFOLLOW;
  if (create) {
    flags |= O_CREAT | O_TRUNC;
  }
  fd_ = ::open(path.c_str(), flags, 0644);
  if (fd_ < 0) {
    if (error) *error = errno_message("cannot open partial file");
    return false;
  }
  struct stat st {};
  if (::fstat(fd_, &st) != 0 || !S_ISREG(st.st_mode)) {
    if (error) *error = "partial file is not a regular file";
    close();
    return false;
  }
  if (!create && static_cast<uint64_t>(st.st_size) != final_size) {
    if (error) *error = "partial file size does not match transfer metadata";
    close();
    return false;
  }
  if (create && final_size > 0) {
    if (::ftruncate(fd_, static_cast<off_t>(final_size)) != 0) {
      if (error) *error = errno_message("cannot preallocate partial file");
      close();
      return false;
    }
  }
  return true;
}

bool FileWriter::write_at(uint64_t offset, const void* buffer, size_t len,
                          std::string* error) {
  const auto* in = static_cast<const uint8_t*>(buffer);
  size_t done = 0;
  while (done < len) {
    const ssize_t n = ::pwrite(fd_, in + done, len - done,
                               static_cast<off_t>(offset + done));
    if (n < 0) {
      if (errno == EINTR) continue;
      if (error) *error = errno_message("write failed");
      return false;
    }
    if (n == 0) {
      if (error) *error = "short write";
      return false;
    }
    done += static_cast<size_t>(n);
  }
  return true;
}

bool FileWriter::sync(std::string* error) {
  if (fd_ < 0) {
    if (error) *error = "file is not open";
    return false;
  }
  if (::fsync(fd_) != 0) {
    if (error) *error = errno_message("fsync failed");
    return false;
  }
  return true;
}

bool FileWriter::close(std::string* error) {
  if (fd_ < 0) return true;
  const int rc = ::close(fd_);
  fd_ = -1;
  if (rc != 0) {
    if (error) *error = errno_message("close failed");
    return false;
  }
  return true;
}

bool fsync_directory(const std::string& dir, std::string* error) {
  const int fd = ::open(dir.c_str(), O_RDONLY);
  if (fd < 0) {
    if (error) *error = errno_message("cannot open output directory");
    return false;
  }
  const int rc = ::fsync(fd);
  const int saved = errno;
  ::close(fd);
  // Some filesystems (notably macOS in certain configurations) reject fsync on
  // a directory. The rename is still atomic; report success for EINVAL/ENOTSUP.
  if (rc != 0 && saved != EINVAL && saved != ENOTSUP) {
    if (error) *error = "directory fsync failed: " + std::string(std::strerror(saved));
    return false;
  }
  return true;
}

bool atomic_rename(const std::string& from, const std::string& to,
                   std::string* error) {
  if (::rename(from.c_str(), to.c_str()) != 0) {
    if (error) *error = errno_message("rename failed");
    return false;
  }
  return true;
}

bool remove_file_if_exists(const std::string& path) {
  if (::unlink(path.c_str()) == 0) return true;
  return errno == ENOENT;
}

bool path_exists(const std::string& path) {
  struct stat st {};
  return ::lstat(path.c_str(), &st) == 0;
}

bool is_regular_file_path(const std::string& path) {
  struct stat st {};
  return ::stat(path.c_str(), &st) == 0 && S_ISREG(st.st_mode);
}

bool file_size_of(const std::string& path, uint64_t* size) {
  struct stat st {};
  if (::stat(path.c_str(), &st) != 0 || !S_ISREG(st.st_mode)) return false;
  *size = static_cast<uint64_t>(st.st_size);
  return true;
}

}  // namespace zenlink

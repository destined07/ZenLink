#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

namespace zenlink {

class FileReader {
 public:
  FileReader() = default;
  ~FileReader();
  FileReader(const FileReader&) = delete;
  FileReader& operator=(const FileReader&) = delete;

  bool open(const std::string& path, std::string* error);
  bool read_at(uint64_t offset, void* buffer, size_t len, std::string* error) const;
  uint64_t size() const { return size_; }
  bool is_open() const { return fd_ >= 0; }
  void close();

 private:
  int fd_ = -1;
  uint64_t size_ = 0;
};

class FileWriter {
 public:
  FileWriter() = default;
  ~FileWriter();
  FileWriter(const FileWriter&) = delete;
  FileWriter& operator=(const FileWriter&) = delete;

  // Opens (or creates) a file without following symlinks. When `create` is
  // true the file is truncated to zero first. The file is extended to
  // `final_size` with ftruncate so writes can arrive out of order.
  bool open(const std::string& path, uint64_t final_size, bool create,
            std::string* error);
  bool write_at(uint64_t offset, const void* buffer, size_t len,
                std::string* error);
  bool sync(std::string* error);
  bool close(std::string* error = nullptr);
  int fd() const { return fd_; }
  bool is_open() const { return fd_ >= 0; }

 private:
  int fd_ = -1;
};

bool fsync_directory(const std::string& dir, std::string* error);
bool atomic_rename(const std::string& from, const std::string& to,
                   std::string* error);
bool remove_file_if_exists(const std::string& path);
bool path_exists(const std::string& path);
bool is_regular_file_path(const std::string& path);
bool file_size_of(const std::string& path, uint64_t* size);

}  // namespace zenlink

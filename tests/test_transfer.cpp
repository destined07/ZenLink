#include "test_framework.hpp"

#include <unistd.h>

#include <cstdio>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

#include "zenlink/transfer/file_io.hpp"
#include "zenlink/transfer/metadata.hpp"
#include "zenlink/transfer/resume.hpp"
#include "zenlink/utils/sha256.hpp"

using namespace zenlink;

namespace {

class TempDir {
 public:
  TempDir() {
    char pattern[] = "/tmp/zenlink_test_XXXXXX";
    char* path = ::mkdtemp(pattern);
    if (!path) throw std::runtime_error("mkdtemp failed");
    path_ = path;
  }
  ~TempDir() {
    std::error_code ec;
    std::filesystem::remove_all(path_, ec);
  }
  const std::string& path() const { return path_; }
  std::string file(const std::string& name) const {
    return (std::filesystem::path(path_) / name).string();
  }

 private:
  std::string path_;
};

void write_pattern(const std::string& path, uint64_t size) {
  std::ofstream out(path, std::ios::binary | std::ios::trunc);
  std::vector<uint8_t> block(4096);
  for (size_t i = 0; i < block.size(); ++i) block[i] = static_cast<uint8_t>(i * 31);
  uint64_t written = 0;
  while (written < size) {
    const size_t n = static_cast<size_t>(std::min<uint64_t>(block.size(), size - written));
    out.write(reinterpret_cast<const char*>(block.data()), static_cast<std::streamsize>(n));
    written += n;
  }
}

std::vector<uint8_t> read_file(const std::string& path) {
  std::ifstream in(path, std::ios::binary);
  return std::vector<uint8_t>(std::istreambuf_iterator<char>(in),
                              std::istreambuf_iterator<char>());
}

}  // namespace

ZT_TEST(file_writer_reader_out_of_order) {
  TempDir dir;
  const std::string path = dir.file("data.bin");
  FileWriter writer;
  std::string error;
  ZT_ASSERT_TRUE(writer.open(path, 1000, true, &error));
  const std::string middle = "0123456789";
  ZT_ASSERT_TRUE(writer.write_at(500, middle.data(), middle.size(), &error));
  ZT_ASSERT_TRUE(writer.sync(&error));
  ZT_ASSERT_TRUE(writer.close(&error));

  uint64_t size = 0;
  ZT_ASSERT_TRUE(file_size_of(path, &size));
  ZT_EXPECT_EQ(size, 1000U);

  FileReader reader;
  ZT_ASSERT_TRUE(reader.open(path, &error));
  ZT_EXPECT_EQ(reader.size(), 1000U);
  char buffer[10] = {};
  ZT_ASSERT_TRUE(reader.read_at(500, buffer, sizeof(buffer), &error));
  ZT_EXPECT_EQ(std::string(buffer, sizeof(buffer)), middle);

  // Reading past EOF must fail rather than return a short buffer.
  ZT_EXPECT_FALSE(reader.read_at(995, buffer, sizeof(buffer), &error));
}

ZT_TEST(file_writer_refuses_non_regular_and_missing) {
  TempDir dir;
  FileWriter writer;
  std::string error;
  ZT_EXPECT_FALSE(writer.open(dir.file("missing.bin"), 10, false, &error));
  ZT_EXPECT_FALSE(error.empty());
}

ZT_TEST(atomic_rename_and_remove_helpers) {
  TempDir dir;
  const std::string from = dir.file("a.part");
  const std::string to = dir.file("a.bin");
  {
    std::ofstream out(from, std::ios::binary);
    out << "hello";
  }
  std::string error;
  ZT_ASSERT_TRUE(path_exists(from));
  ZT_ASSERT_TRUE(atomic_rename(from, to, &error));
  ZT_EXPECT_FALSE(path_exists(from));
  ZT_ASSERT_TRUE(path_exists(to));
  ZT_EXPECT_TRUE(is_regular_file_path(to));

  ZT_EXPECT_TRUE(remove_file_if_exists(to));
  ZT_EXPECT_FALSE(path_exists(to));
  ZT_EXPECT_TRUE(remove_file_if_exists(to));
}

ZT_TEST(resume_state_bitmap_and_bytes) {
  ResumeState state;
  state.metadata.file_size = 100000;
  state.metadata.chunk_size = 65536;
  state.metadata.total_chunks = 2;
  state.ensure_bitmap();
  ZT_ASSERT_EQ(state.bitmap.size(), 1U);
  ZT_EXPECT_EQ(state.completed_chunks(), 0U);
  ZT_EXPECT_EQ(state.completed_bytes(), 0U);

  state.set_chunk(0);
  ZT_EXPECT_TRUE(state.has_chunk(0));
  ZT_EXPECT_FALSE(state.has_chunk(1));
  ZT_EXPECT_EQ(state.completed_chunks(), 1U);
  ZT_EXPECT_EQ(state.completed_bytes(), 65536U);

  state.set_chunk(1);
  ZT_EXPECT_EQ(state.completed_chunks(), 2U);
  ZT_EXPECT_EQ(state.completed_bytes(), 100000U);

  state.set_chunk(1);
  ZT_EXPECT_EQ(state.completed_chunks(), 2U);
}

ZT_TEST(resume_store_round_trip_and_corruption) {
  TempDir dir;
  const std::string path = dir.file("x.part.meta");
  ResumeState state;
  state.metadata.filename = "x.bin";
  state.metadata.file_size = 70000;
  state.metadata.chunk_size = 65536;
  state.metadata.total_chunks = 2;
  state.metadata.max_datagram = 1200;
  state.metadata.sha256[0] = 0x42;
  state.metadata.transfer_id = compute_transfer_id(
      state.metadata.filename, state.metadata.file_size,
      state.metadata.chunk_size, state.metadata.sha256);
  state.ensure_bitmap();
  state.set_chunk(0);

  std::string error;
  ZT_ASSERT_TRUE(ResumeStore::save_atomic(path, state, &error));

  ResumeState loaded;
  ZT_ASSERT_TRUE(ResumeStore::load(path, &loaded, &error));
  ZT_EXPECT_EQ(loaded.metadata.filename, state.metadata.filename);
  ZT_EXPECT_EQ(loaded.metadata.file_size, state.metadata.file_size);
  ZT_EXPECT_TRUE(loaded.metadata.transfer_id == state.metadata.transfer_id);
  ZT_EXPECT_TRUE(loaded.has_chunk(0));
  ZT_EXPECT_FALSE(loaded.has_chunk(1));

  // Flip a byte in the payload; the trailing checksum must reject it.
  std::vector<uint8_t> bytes = read_file(path);
  ZT_ASSERT_TRUE(bytes.size() > 8);
  bytes[5] ^= 0xFF;
  {
    std::ofstream out(path, std::ios::binary | std::ios::trunc);
    out.write(reinterpret_cast<const char*>(bytes.data()),
              static_cast<std::streamsize>(bytes.size()));
  }
  ResumeState broken;
  ZT_EXPECT_FALSE(ResumeStore::load(path, &broken, &error));
  ZT_EXPECT_FALSE(error.empty());
}

ZT_TEST(build_file_metadata_matches_sha256) {
  TempDir dir;
  const std::string path = dir.file("payload.bin");
  write_pattern(path, 100000);

  FileMetadata metadata;
  std::string error;
  ZT_ASSERT_TRUE(build_file_metadata(path, 65536, 1200, &metadata, &error));
  ZT_EXPECT_EQ(metadata.filename, std::string("payload.bin"));
  ZT_EXPECT_EQ(metadata.file_size, 100000U);
  ZT_EXPECT_EQ(metadata.chunk_size, 65536U);
  ZT_EXPECT_EQ(metadata.total_chunks, 2U);
  ZT_EXPECT_EQ(metadata.max_datagram, 1200);

  Sha256Digest digest{};
  ZT_ASSERT_TRUE(sha256_file(path, &digest, &error));
  ZT_EXPECT_TRUE(digest == metadata.sha256);

  auto parsed = FileMetadata::parse(metadata.serialize());
  ZT_ASSERT_TRUE(parsed.has_value());
  ZT_EXPECT_TRUE(parsed->sha256 == metadata.sha256);
  ZT_EXPECT_TRUE(parsed->transfer_id == metadata.transfer_id);

  FileMetadata missing;
  ZT_EXPECT_FALSE(
      build_file_metadata(dir.file("nope.bin"), 65536, 1200, &missing, &error));
}

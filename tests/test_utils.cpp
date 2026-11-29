#include "test_framework.hpp"

#include <limits>
#include <stdexcept>
#include <string>
#include <vector>

#include "zenlink/transfer/metadata.hpp"
#include "zenlink/utils/bytes.hpp"
#include "zenlink/utils/crc32.hpp"
#include "zenlink/utils/json.hpp"
#include "zenlink/utils/numbers.hpp"
#include "zenlink/utils/sha256.hpp"

using namespace zenlink;

ZT_TEST(bytes_big_endian_round_trip) {
  std::vector<uint8_t> buf;
  ByteWriter w(buf);
  w.u8(0x12);
  w.u16(0x3456);
  w.u32(0x789ABCDE);
  w.u64(0x0102030405060708ULL);
  w.string_u16("zen");

  const std::vector<uint8_t> expected = {
      0x12, 0x34, 0x56, 0x78, 0x9A, 0xBC, 0xDE, 0x01, 0x02, 0x03,
      0x04, 0x05, 0x06, 0x07, 0x08, 0x00, 0x03, 'z',  'e',  'n'};
  ZT_EXPECT_TRUE(buf == expected);

  ByteReader r(buf);
  ZT_EXPECT_EQ(r.u8(), 0x12);
  ZT_EXPECT_EQ(r.u16(), 0x3456);
  ZT_EXPECT_EQ(r.u32(), 0x789ABCDE);
  ZT_EXPECT_EQ(r.u64(), 0x0102030405060708ULL);
  ZT_EXPECT_EQ(r.string_u16(), std::string("zen"));
  ZT_EXPECT_TRUE(r.at_end());
}

ZT_TEST(bytes_truncated_reader_throws) {
  const std::vector<uint8_t> data = {0x01, 0x02, 0x03};
  ByteReader r(data);
  bool threw = false;
  try {
    r.u32();
  } catch (const std::runtime_error&) {
    threw = true;
  }
  ZT_EXPECT_TRUE(threw);
}

ZT_TEST(crc32_known_vector_and_chaining) {
  const std::string s = "123456789";
  ZT_EXPECT_EQ(crc32(s.data(), s.size()), 0xCBF43926U);
  ZT_EXPECT_EQ(crc32("", 0), 0U);

  const std::string a = "hello ";
  const std::string b = "world";
  const uint32_t chained = crc32(b.data(), b.size(), crc32(a.data(), a.size()));
  const std::string whole = a + b;
  ZT_EXPECT_EQ(chained, crc32(whole.data(), whole.size()));
}

ZT_TEST(sha256_known_vectors) {
  const Sha256Digest empty = Sha256::hash_string("");
  ZT_EXPECT_EQ(hex_digest(empty),
               std::string("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b"
                           "7852b855"));

  const Sha256Digest abc = Sha256::hash_string("abc");
  ZT_EXPECT_EQ(hex_digest(abc),
               std::string("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff6"
                           "1f20015ad"));

  Sha256 hasher;
  hasher.update("a", 1);
  hasher.update("bc", 2);
  ZT_EXPECT_TRUE(hasher.final() == abc);

  Sha256Digest parsed{};
  ZT_EXPECT_TRUE(parse_hex_digest(hex_digest(abc), &parsed));
  ZT_EXPECT_TRUE(parsed == abc);
  ZT_EXPECT_FALSE(parse_hex_digest("xyz", &parsed));
}

ZT_TEST(json_escape_specials) {
  ZT_EXPECT_EQ(json_escape("a\"b\\c\n"), std::string("a\\\"b\\\\c\\n"));
  ZT_EXPECT_EQ(json_escape(std::string(1, '\x01')), std::string("\\u0001"));
  ZT_EXPECT_EQ(json_escape("plain"), std::string("plain"));
}

ZT_TEST(sanitize_filename_blocks_traversal) {
  ZT_EXPECT_EQ(sanitize_filename("../../etc/passwd"), std::string("passwd"));
  ZT_EXPECT_EQ(sanitize_filename("a/b\\c:d"), std::string("c_d"));
  ZT_EXPECT_EQ(sanitize_filename(".."), std::string("received_file"));
  ZT_EXPECT_EQ(sanitize_filename("."), std::string("received_file"));
  ZT_EXPECT_EQ(sanitize_filename(""), std::string("received_file"));
  ZT_EXPECT_EQ(sanitize_filename("hello.txt"), std::string("hello.txt"));
  ZT_EXPECT_EQ(sanitize_filename(std::string("bad\x01name")), std::string("badname"));
  ZT_EXPECT_EQ(sanitize_filename("trailing...  "), std::string("trailing"));
}

ZT_TEST(chunk_count_and_chunk_size_validation) {
  ZT_EXPECT_EQ(chunk_count_for(0, 65536), 0U);
  ZT_EXPECT_EQ(chunk_count_for(1, 65536), 1U);
  ZT_EXPECT_EQ(chunk_count_for(65536, 65536), 1U);
  ZT_EXPECT_EQ(chunk_count_for(65537, 65536), 2U);

  ZT_EXPECT_TRUE(valid_chunk_size(65536, kDefaultMtu));
  ZT_EXPECT_FALSE(valid_chunk_size(1023, kDefaultMtu));
  ZT_EXPECT_FALSE(valid_chunk_size(65536, kMinMtu));
  ZT_EXPECT_FALSE(valid_chunk_size(65536, 100));
}

ZT_TEST(transfer_id_is_stable_and_content_sensitive) {
  Sha256Digest h{};
  h[0] = 0xAA;
  const Sha256Digest id1 = compute_transfer_id("file.bin", 1000, 65536, h);
  const Sha256Digest id2 = compute_transfer_id("file.bin", 1000, 65536, h);
  ZT_EXPECT_TRUE(id1 == id2);
  ZT_EXPECT_FALSE(id1 == compute_transfer_id("file.bin", 1001, 65536, h));
  ZT_EXPECT_FALSE(id1 == compute_transfer_id("other.bin", 1000, 65536, h));
  ZT_EXPECT_FALSE(id1 == compute_transfer_id("file.bin", 1000, 32768, h));
}

ZT_TEST(metadata_round_trip_and_validation) {
  FileMetadata m;
  m.filename = "sample.bin";
  m.file_size = 100000;
  m.chunk_size = 65536;
  m.total_chunks = chunk_count_for(m.file_size, m.chunk_size);
  m.max_datagram = 1200;
  m.sha256[0] = 1;
  m.transfer_id =
      compute_transfer_id(m.filename, m.file_size, m.chunk_size, m.sha256);

  auto parsed = FileMetadata::parse(m.serialize());
  ZT_ASSERT_TRUE(parsed.has_value());
  ZT_EXPECT_EQ(parsed->filename, m.filename);
  ZT_EXPECT_EQ(parsed->file_size, m.file_size);
  ZT_EXPECT_EQ(parsed->total_chunks, m.total_chunks);
  ZT_EXPECT_TRUE(parsed->sha256 == m.sha256);

  FileMetadata bad = m;
  bad.file_size += 1;
  ZT_EXPECT_FALSE(FileMetadata::parse(bad.serialize()).has_value());

  FileMetadata unsanitized = m;
  unsanitized.filename = "../escape.bin";
  unsanitized.transfer_id = compute_transfer_id(
      unsanitized.filename, unsanitized.file_size, unsanitized.chunk_size,
      unsanitized.sha256);
  ZT_EXPECT_FALSE(FileMetadata::parse(unsanitized.serialize()).has_value());

  std::vector<uint8_t> truncated = m.serialize();
  truncated.pop_back();
  ZT_EXPECT_FALSE(FileMetadata::parse(truncated).has_value());
}

ZT_TEST(parse_u64_is_strict_decimal) {
  uint64_t value = 42;
  ZT_EXPECT_TRUE(parse_u64("0", &value));
  ZT_EXPECT_EQ(value, 0U);
  ZT_EXPECT_TRUE(parse_u64("65535", &value));
  ZT_EXPECT_EQ(value, 65535U);
  ZT_EXPECT_TRUE(parse_u64(std::to_string(std::numeric_limits<uint64_t>::max()).c_str(),
                           &value));
  ZT_EXPECT_EQ(value, std::numeric_limits<uint64_t>::max());

  const uint64_t unchanged = value;
  for (const char* bad : {"", "-1", "+1", " 1", "1 ", "0x10", "1.0",
                          "18446744073709551616"}) {
    ZT_EXPECT_FALSE(parse_u64(bad, &value));
    ZT_EXPECT_EQ(value, unchanged);
  }
  ZT_EXPECT_FALSE(parse_u64(nullptr, &value));
  ZT_EXPECT_EQ(value, unchanged);

  uint64_t ignored = 7;
  ZT_EXPECT_FALSE(parse_u64("123", nullptr));
  ZT_EXPECT_EQ(ignored, 7U);
}

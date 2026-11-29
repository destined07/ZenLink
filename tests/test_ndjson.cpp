#include <chrono>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

#include "zenlink/utils/logger.hpp"
#include "zenlink/utils/ndjson.hpp"
#include "zenlink/utils/numbers.hpp"
#include "test_framework.hpp"

ZT_TEST(ndjson_chunk_ranges_are_bounded_and_correct) {
  std::vector<bool> flags = {true, true, false, true, true, true};
  bool truncated = true;
  ZT_EXPECT_EQ(zenlink::json_chunk_ranges(flags, 3, &truncated),
               std::string("[[0,1],[3,5]]"));
  ZT_EXPECT_FALSE(truncated);

  const std::string limited = zenlink::json_chunk_ranges(flags, 1, &truncated);
  ZT_EXPECT_EQ(limited, std::string("[[0,1]]"));
  ZT_EXPECT_TRUE(truncated);
}

ZT_TEST(ndjson_emit_writes_one_flushed_line) {
  std::ostringstream os;
  zenlink::emit_ndjson(os, "{\"event\":\"progress\"}");
  ZT_EXPECT_EQ(os.str(), std::string("{\"event\":\"progress\"}\n"));
}

ZT_TEST(ndjson_result_keeps_final_json_fields_typed) {
  const std::string out = zenlink::json_result(
      "sender", false, "cancelled by signal 2 (SIGINT)",
      "\"bytes\":123,\"duration_ms\":4");
  ZT_EXPECT_TRUE(out.find("\"event\":\"result\"") != std::string::npos);
  ZT_EXPECT_TRUE(out.find("\"role\":\"sender\"") != std::string::npos);
  ZT_EXPECT_TRUE(out.find("\"status\":\"error\"") != std::string::npos);
  ZT_EXPECT_TRUE(out.find("\"bytes\":123") != std::string::npos);
  ZT_EXPECT_TRUE(out.find("cancelled by signal 2") != std::string::npos);
}

ZT_TEST(trace_events_keep_strings_and_add_numeric_fields) {
  const std::string path = std::filesystem::temp_directory_path() /
                           ("zenlink_trace_test_" +
                            std::to_string(
                                std::chrono::steady_clock::now()
                                    .time_since_epoch()
                                    .count()) +
                            ".jsonl");
  {
    zenlink::Logger logger(zenlink::LogLevel::Error, true, path);
    logger.event("packet_sent", {{"packet_number", uint64_t(12)},
                                 {"type", std::string("data")}});
    logger.flush_trace();
  }
  std::ifstream input(path);
  std::string line;
  ZT_EXPECT_TRUE(static_cast<bool>(std::getline(input, line)));
  ZT_EXPECT_TRUE(line.find("\"packet_number\":\"12\"") != std::string::npos);
  ZT_EXPECT_TRUE(line.find("\"packet_number_num\":12") != std::string::npos);
  ZT_EXPECT_TRUE(line.find("\"type\":\"data\"") != std::string::npos);
  ZT_EXPECT_TRUE(line.find("\"type_num\"") == std::string::npos);
  std::error_code ec;
  std::filesystem::remove(path, ec);
}

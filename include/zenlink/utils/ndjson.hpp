#pragma once

#include <cstddef>
#include <cstdint>
#include <ostream>
#include <string>
#include <vector>

namespace zenlink {

// One compact JSON object per line. Each write is serialized and flushed so a
// process manager can consume events while a transfer is still running.
void emit_ndjson(std::ostream& stream, const std::string& json);

std::string json_string(const std::string& value);
std::string json_uint(uint64_t value);
std::string json_double(double value, int precision = 6);

// Renders a bounded list of inclusive [start,end] ranges for true flags.
// `truncated` is set when the representation was capped at max_ranges.
std::string json_chunk_ranges(const std::vector<bool>& flags, size_t max_ranges,
                              bool* truncated);

// Builds the terminal NDJSON result object. Field names mirror the existing
// --json contract so consumers can share parsing logic.
std::string json_result(const std::string& role, bool ok, const std::string& error,
                        const std::string& fields);

}  // namespace zenlink

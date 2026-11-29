#pragma once

#include <cstdint>

namespace zenlink {

// Strict decimal parser for CLI options. Unlike strtoull(), this rejects
// signs, whitespace, empty input, trailing garbage, and overflow without
// modifying *out on failure.
bool parse_u64(const char* text, uint64_t* out);

}  // namespace zenlink

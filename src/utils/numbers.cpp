#include "zenlink/utils/numbers.hpp"

#include <limits>

namespace zenlink {

bool parse_u64(const char* text, uint64_t* out) {
  if (!out || !text || *text == '\0') return false;

  uint64_t value = 0;
  for (const char* p = text; *p != '\0'; ++p) {
    if (*p < '0' || *p > '9') return false;
    const uint64_t digit = static_cast<uint64_t>(*p - '0');
    constexpr uint64_t kMax = std::numeric_limits<uint64_t>::max();
    if (value > (kMax - digit) / 10) return false;
    value = value * 10 + digit;
  }
  *out = value;
  return true;
}

}  // namespace zenlink

#include "zenlink/utils/ndjson.hpp"

#include <chrono>
#include <iomanip>
#include <mutex>
#include <sstream>

#include "zenlink/utils/json.hpp"

namespace zenlink {
namespace {

std::mutex g_ndjson_mutex;

}  // namespace

void emit_ndjson(std::ostream& stream, const std::string& json) {
  std::lock_guard<std::mutex> lock(g_ndjson_mutex);
  stream << json << '\n';
  stream.flush();
}

std::string json_string(const std::string& value) {
  return "\"" + json_escape(value) + "\"";
}

std::string json_uint(uint64_t value) { return std::to_string(value); }

std::string json_double(double value, int precision) {
  std::ostringstream os;
  os << std::setprecision(precision) << value;
  return os.str();
}

std::string json_chunk_ranges(const std::vector<bool>& flags, size_t max_ranges,
                              bool* truncated) {
  std::ostringstream os;
  os << '[';
  size_t emitted = 0;
  size_t total = 0;
  size_t i = 0;
  while (i < flags.size()) {
    if (!flags[i]) {
      ++i;
      continue;
    }
    const size_t start = i;
    while (i < flags.size() && flags[i]) ++i;
    const size_t end = i - 1;
    ++total;
    if (emitted >= max_ranges) continue;
    if (emitted != 0) os << ',';
    os << '[' << start << ',' << end << ']';
    ++emitted;
  }
  os << ']';
  if (truncated) *truncated = total > emitted;
  return os.str();
}

std::string json_result(const std::string& role, bool ok, const std::string& error,
                        const std::string& fields) {
  std::string out = "{";
  out += "\"ts_us\":" + std::to_string(
      std::chrono::duration_cast<std::chrono::microseconds>(
          std::chrono::system_clock::now().time_since_epoch()).count());
  out += ",\"event\":\"result\"";
  out += ",\"protocol\":\"zenlink\"";
  out += ",\"role\":" + json_string(role);
  out += ",\"status\":" + json_string(ok ? "ok" : "error");
  if (!fields.empty()) out += "," + fields;
  out += ",\"error\":" + json_string(error);
  out += "}";
  return out;
}

}  // namespace zenlink

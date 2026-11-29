#pragma once

#include <cstdint>
#include <fstream>
#include <initializer_list>
#include <mutex>
#include <optional>
#include <string>
#include <type_traits>
#include <utility>

namespace zenlink {

enum class LogLevel : int {
  Error = 0,
  Warn = 1,
  Info = 2,
  Debug = 3,
};

// A trace field is always written as a string to preserve the original schema.
// Numeric call sites additionally emit a `*_num` field containing a real JSON
// number. The duplicate is additive: old consumers keep working, new consumers
// can use typed values without parsing strings.
struct TraceValue {
  std::string text;
  std::optional<std::string> number;

  TraceValue(const char* s) : text(s) {}
  TraceValue(const std::string& s) : text(s) {}
  TraceValue(bool v) : text(v ? "1" : "0"), number(v ? "1" : "0") {}
  // One integral constructor keeps this portable: on LP64 Linux `long` is the
  // same type as int64_t, so separate overloads are redeclarations there.
  template <typename T, typename = std::enable_if_t<std::is_integral_v<T>>>
  TraceValue(T v) : text(std::to_string(v)), number(std::to_string(v)) {}
  TraceValue(double v) : text(std::to_string(v)), number(std::to_string(v)) {}
};

// Human-readable stderr logging plus optional JSONL trace events. Trace
// events contain only values actually observed at runtime.
class Logger {
 public:
  explicit Logger(LogLevel level = LogLevel::Info, bool quiet = false,
                  const std::string& trace_path = "");
  ~Logger();

  Logger(const Logger&) = delete;
  Logger& operator=(const Logger&) = delete;

  void error(const std::string& msg);
  void warn(const std::string& msg);
  void info(const std::string& msg);
  void debug(const std::string& msg);
  void log(LogLevel level, const std::string& msg);

  bool trace_enabled() const { return trace_.is_open(); }
  void event(const std::string& name,
             std::initializer_list<std::pair<const char*, TraceValue>> fields = {});
  void flush_trace();

 private:
  LogLevel level_;
  bool quiet_;
  std::mutex mu_;
  std::ofstream trace_;
  uint64_t trace_events_ = 0;
  uint64_t trace_dropped_ = 0;
  bool trace_limit_warned_ = false;
};

const char* log_level_name(LogLevel level);

}  // namespace zenlink

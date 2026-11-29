#include "zenlink/utils/logger.hpp"

#include <chrono>
#include <cstdio>
#include <sstream>

#include "zenlink/utils/json.hpp"

namespace zenlink {
namespace {

// Large transfers can generate millions of packet events. Bound the file and
// flush periodically so partial traces remain useful without distorting the
// hot path with one syscall per event.
constexpr uint64_t kMaxTraceEvents = 200'000;
constexpr uint64_t kFlushEveryEvents = 256;

}  // namespace

const char* log_level_name(LogLevel level) {
  switch (level) {
    case LogLevel::Error: return "ERROR";
    case LogLevel::Warn: return "WARN";
    case LogLevel::Info: return "INFO";
    case LogLevel::Debug: return "DEBUG";
  }
  return "?";
}

Logger::Logger(LogLevel level, bool quiet, const std::string& trace_path)
    : level_(level), quiet_(quiet) {
  if (!trace_path.empty()) {
    trace_.open(trace_path, std::ios::out | std::ios::app);
    if (!trace_.is_open()) {
      std::fprintf(stderr, "[zenlink] WARN cannot open trace file: %s\n",
                   trace_path.c_str());
    }
  }
}

Logger::~Logger() { flush_trace(); }

void Logger::error(const std::string& msg) { log(LogLevel::Error, msg); }
void Logger::warn(const std::string& msg) { log(LogLevel::Warn, msg); }
void Logger::info(const std::string& msg) { log(LogLevel::Info, msg); }
void Logger::debug(const std::string& msg) { log(LogLevel::Debug, msg); }

void Logger::log(LogLevel level, const std::string& msg) {
  if (level > level_) return;
  if (quiet_ && level != LogLevel::Error) return;
  std::lock_guard<std::mutex> lock(mu_);
  std::fprintf(stderr, "[zenlink] %s %s\n", log_level_name(level), msg.c_str());
}

void Logger::event(
    const std::string& name,
    std::initializer_list<std::pair<const char*, TraceValue>> fields) {
  if (!trace_.is_open()) return;
  std::lock_guard<std::mutex> lock(mu_);
  if (trace_events_ >= kMaxTraceEvents) {
    ++trace_dropped_;
    if (!trace_limit_warned_) {
      trace_limit_warned_ = true;
      std::fprintf(stderr,
                   "[zenlink] WARN trace event limit reached; additional "
                   "events will not be written\n");
    }
    return;
  }
  const auto now = std::chrono::duration_cast<std::chrono::microseconds>(
                       std::chrono::system_clock::now().time_since_epoch())
                       .count();
  std::ostringstream os;
  os << "{\"ts_us\":" << now << ",\"ts_us_num\":" << now
     << ",\"event\":\"" << json_escape(name) << "\"";
  for (const auto& f : fields) {
    os << ",\"" << json_escape(f.first) << "\":\"" << json_escape(f.second.text)
       << '"';
    if (f.second.number) {
      os << ",\"" << json_escape(f.first) << "_num\":" << *f.second.number;
    }
  }
  os << "}";
  trace_ << os.str() << '\n';
  ++trace_events_;
  if (trace_events_ % kFlushEveryEvents == 0) trace_.flush();
}

void Logger::flush_trace() {
  std::lock_guard<std::mutex> lock(mu_);
  if (trace_.is_open()) trace_.flush();
}

}  // namespace zenlink

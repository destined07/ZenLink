#pragma once

#include <sys/resource.h>

#include <cstdint>

namespace zenlink {

struct CpuTimes {
  uint64_t user_ms = 0;
  uint64_t sys_ms = 0;
};

inline CpuTimes process_cpu_times() {
  struct rusage usage {};
  CpuTimes out;
  if (getrusage(RUSAGE_SELF, &usage) == 0) {
    out.user_ms = static_cast<uint64_t>(usage.ru_utime.tv_sec) * 1000 +
                  static_cast<uint64_t>(usage.ru_utime.tv_usec) / 1000;
    out.sys_ms = static_cast<uint64_t>(usage.ru_stime.tv_sec) * 1000 +
                 static_cast<uint64_t>(usage.ru_stime.tv_usec) / 1000;
  }
  return out;
}

}  // namespace zenlink

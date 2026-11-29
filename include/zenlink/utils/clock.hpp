#pragma once

#include <chrono>
#include <cstdint>

namespace zenlink {

// Injectable time source so timeout logic can be unit-tested deterministically.
class Clock {
 public:
  virtual ~Clock() = default;
  virtual uint64_t now_us() const = 0;
};

class SteadyClock final : public Clock {
 public:
  uint64_t now_us() const override {
    return static_cast<uint64_t>(
        std::chrono::duration_cast<std::chrono::microseconds>(
            std::chrono::steady_clock::now().time_since_epoch())
            .count());
  }
};

class FakeClock final : public Clock {
 public:
  explicit FakeClock(uint64_t start_us = 1'000'000) : now_(start_us) {}
  uint64_t now_us() const override { return now_; }
  void advance_us(uint64_t us) { now_ += us; }
  void advance_ms(uint64_t ms) { now_ += ms * 1000; }
  void set_us(uint64_t us) { now_ = us; }

 private:
  uint64_t now_;
};

}  // namespace zenlink

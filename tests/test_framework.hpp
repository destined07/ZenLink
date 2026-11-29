#pragma once

#include <cmath>
#include <functional>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

// A tiny test framework: no external dependency, deterministic output, and
// each test runs in isolation with exceptions treated as failures.
namespace ztest {

struct TestCase {
  std::string name;
  std::function<void()> fn;
};

std::vector<TestCase>& registry();
int run_all(const std::string& filter);

struct Registrar {
  Registrar(const char* name, std::function<void()> fn) {
    registry().push_back(TestCase{name, std::move(fn)});
  }
};

inline int& failure_count() {
  static int count = 0;
  return count;
}

inline void report_failure(const char* file, int line,
                           const std::string& message) {
  ++failure_count();
  std::cerr << "    " << file << ":" << line << ": " << message << "\n";
}

template <typename T>
std::string display(const T& value) {
  std::ostringstream os;
  os << value;
  return os.str();
}

inline std::string display(const std::string& value) {
  std::ostringstream os;
  os << '"' << value << '"';
  return os.str();
}

template <typename T>
bool near(const T& a, const T& b, double tolerance) {
  return std::fabs(static_cast<double>(a) - static_cast<double>(b)) <= tolerance;
}

}  // namespace ztest

#define ZT_TEST(name)                                        \
  static void name();                                        \
  static ::ztest::Registrar zt_registrar_##name(#name, name); \
  static void name()

#define ZT_FAIL(message) \
  do {                   \
    ::ztest::report_failure(__FILE__, __LINE__, (message)); \
  } while (0)

#define ZT_EXPECT_TRUE(cond)                                              \
  do {                                                                    \
    if (!(cond)) {                                                        \
      ::ztest::report_failure(__FILE__, __LINE__,                         \
                              "expected true: " #cond);                   \
    }                                                                     \
  } while (0)

#define ZT_EXPECT_FALSE(cond) ZT_EXPECT_TRUE(!(cond))

#define ZT_EXPECT_EQ(actual, expected)                                    \
  do {                                                                    \
    const auto zt_a = (actual);                                           \
    const auto zt_b = (expected);                                         \
    if (!(zt_a == zt_b)) {                                                \
      ::ztest::report_failure(                                            \
          __FILE__, __LINE__,                                             \
          std::string("expected ") + #actual + " == " + #expected +       \
              " (got " + ::ztest::display(zt_a) + " vs " +                \
              ::ztest::display(zt_b) + ")");                              \
    }                                                                     \
  } while (0)

#define ZT_EXPECT_NE(actual, expected)                                    \
  do {                                                                    \
    const auto zt_a = (actual);                                           \
    const auto zt_b = (expected);                                         \
    if (zt_a == zt_b) {                                                   \
      ::ztest::report_failure(                                            \
          __FILE__, __LINE__,                                             \
          std::string("expected ") + #actual + " != " + #expected);       \
    }                                                                     \
  } while (0)

#define ZT_EXPECT_NEAR(actual, expected, tolerance)                       \
  do {                                                                    \
    const double zt_a = static_cast<double>(actual);                      \
    const double zt_b = static_cast<double>(expected);                    \
    if (!::ztest::near(zt_a, zt_b, (tolerance))) {                        \
      ::ztest::report_failure(                                            \
          __FILE__, __LINE__,                                             \
          std::string("expected ") + #actual + " near " + #expected +     \
              " (got " + std::to_string(zt_a) + " vs " +                  \
              std::to_string(zt_b) + ")");                                \
    }                                                                     \
  } while (0)

#define ZT_ASSERT_TRUE(cond)                                              \
  do {                                                                    \
    if (!(cond)) {                                                        \
      ::ztest::report_failure(__FILE__, __LINE__,                         \
                              "assertion failed: " #cond);                \
      return;                                                             \
    }                                                                     \
  } while (0)

#define ZT_ASSERT_FALSE(cond) ZT_ASSERT_TRUE(!(cond))

#define ZT_ASSERT_EQ(actual, expected)                                    \
  do {                                                                    \
    const auto zt_a = (actual);                                           \
    const auto zt_b = (expected);                                         \
    if (!(zt_a == zt_b)) {                                                \
      ::ztest::report_failure(                                            \
          __FILE__, __LINE__,                                             \
          std::string("assertion failed: ") + #actual + " == " +          \
              #expected + " (got " + ::ztest::display(zt_a) + " vs " +    \
              ::ztest::display(zt_b) + ")");                              \
      return;                                                             \
    }                                                                     \
  } while (0)

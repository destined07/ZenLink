#include "test_framework.hpp"

#include <cstring>

namespace ztest {

std::vector<TestCase>& registry() {
  static std::vector<TestCase> tests;
  return tests;
}

int run_all(const std::string& filter) {
  int passed = 0;
  int failed = 0;
  for (const auto& test : registry()) {
    if (!filter.empty() && test.name.find(filter) == std::string::npos) {
      continue;
    }
    std::cout << "[ RUN  ] " << test.name << std::endl;
    const int before = failure_count();
    try {
      test.fn();
      if (failure_count() == before) {
        std::cout << "[  OK  ] " << test.name << std::endl;
        ++passed;
      } else {
        std::cout << "[ FAIL ] " << test.name << ": expectation failed"
                  << std::endl;
        ++failed;
      }
    } catch (const std::exception& e) {
      std::cout << "[ FAIL ] " << test.name << ": uncaught exception: "
                << e.what() << std::endl;
      ++failed;
    } catch (...) {
      std::cout << "[ FAIL ] " << test.name << ": uncaught unknown exception"
                << std::endl;
      ++failed;
    }
  }
  std::cout << "\n" << passed << " passed, " << failed << " failed\n";
  return failed == 0 ? 0 : 1;
}

}  // namespace ztest

int main(int argc, char** argv) {
  std::string filter;
  for (int i = 1; i < argc; ++i) {
    const std::string arg = argv[i];
    if (arg == "--filter" && i + 1 < argc) {
      filter = argv[++i];
    } else if (arg.rfind("--filter=", 0) == 0) {
      filter = arg.substr(std::strlen("--filter="));
    } else if (arg == "--list") {
      for (const auto& test : ztest::registry()) {
        std::cout << test.name << "\n";
      }
      return 0;
    } else {
      filter = arg;
    }
  }
  return ztest::run_all(filter);
}

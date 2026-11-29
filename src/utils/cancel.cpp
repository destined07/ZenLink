#include "zenlink/utils/cancel.hpp"

#include <csignal>

namespace zenlink {
namespace {

volatile std::sig_atomic_t g_cancel_requested = 0;
volatile std::sig_atomic_t g_cancel_signal = 0;

void signal_handler(int signal_number) {
  g_cancel_signal = static_cast<std::sig_atomic_t>(signal_number);
  g_cancel_requested = 1;
}

}  // namespace

void install_cancel_handlers() {
  std::signal(SIGINT, signal_handler);
  std::signal(SIGTERM, signal_handler);
}

bool cancel_requested() { return g_cancel_requested != 0; }

int cancel_signal() { return static_cast<int>(g_cancel_signal); }

std::string cancel_reason() {
  const int signal_number = cancel_signal();
  if (signal_number == SIGINT) return "cancelled by signal 2 (SIGINT)";
  if (signal_number == SIGTERM) return "cancelled by signal 15 (SIGTERM)";
  return "stopped by request";
}

void request_cancel(int signal_number) {
  g_cancel_signal = static_cast<std::sig_atomic_t>(signal_number);
  g_cancel_requested = 1;
}

void clear_cancel_request() {
  g_cancel_signal = 0;
  g_cancel_requested = 0;
}

}  // namespace zenlink

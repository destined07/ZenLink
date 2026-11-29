#pragma once

#include <string>

namespace zenlink {

// Process-wide cooperative cancellation. Signal handlers only assign an
// async-signal-safe flag; transport loops poll it between blocking operations.
void install_cancel_handlers();
bool cancel_requested();
int cancel_signal();
std::string cancel_reason();
void request_cancel(int signal_number = 0);
void clear_cancel_request();

}  // namespace zenlink

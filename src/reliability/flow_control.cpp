#include "zenlink/reliability/flow_control.hpp"

#include <algorithm>

namespace zenlink {

ReceiveWindow::ReceiveWindow(uint64_t capacity) : capacity_(capacity) {}

uint64_t ReceiveWindow::advertised() const {
  return buffered_ >= capacity_ ? 0 : capacity_ - buffered_;
}

bool ReceiveWindow::can_accept(uint64_t bytes) const {
  return buffered_ <= capacity_ && bytes <= capacity_ - buffered_;
}

void ReceiveWindow::on_bytes_received(uint64_t bytes) { buffered_ += bytes; }

void ReceiveWindow::on_bytes_committed(uint64_t bytes) {
  buffered_ = bytes >= buffered_ ? 0 : buffered_ - bytes;
}

void ReceiveWindow::set_buffered(uint64_t bytes) {
  buffered_ = std::min(bytes, capacity_);
}

void ReceiveWindow::set_capacity(uint64_t capacity) {
  capacity_ = capacity;
  buffered_ = std::min(buffered_, capacity_);
}

}  // namespace zenlink

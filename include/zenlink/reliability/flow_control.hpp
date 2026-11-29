#pragma once

#include <cstdint>

namespace zenlink {

// Receiver-advertised flow-control window. This protects the receiver's
// resources and is intentionally separate from congestion control, which
// protects the network.
//
// The receiver counts bytes it has accepted but not yet made durable (data in
// incomplete chunks plus completed chunks since the last checkpoint). The
// advertised window is capacity - buffered.
class ReceiveWindow {
 public:
  explicit ReceiveWindow(uint64_t capacity);

  uint64_t capacity() const { return capacity_; }
  uint64_t buffered() const { return buffered_; }
  uint64_t advertised() const;
  bool can_accept(uint64_t bytes) const;

  void on_bytes_received(uint64_t bytes);
  void on_bytes_committed(uint64_t bytes);
  void set_buffered(uint64_t bytes);
  void set_capacity(uint64_t capacity);

 private:
  uint64_t capacity_;
  uint64_t buffered_ = 0;
};

}  // namespace zenlink

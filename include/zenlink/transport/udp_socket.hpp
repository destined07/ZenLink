#pragma once

#include <sys/socket.h>

#include <cstddef>
#include <cstdint>
#include <string>

namespace zenlink {

// Small non-blocking UDP socket wrapper. Errors are reported as strings so the
// CLI can print useful messages; packet-level validation lives elsewhere.
class UdpSocket {
 public:
  UdpSocket() = default;
  ~UdpSocket();
  UdpSocket(const UdpSocket&) = delete;
  UdpSocket& operator=(const UdpSocket&) = delete;

  bool open(std::string* error);
  bool bind(const std::string& host, uint16_t port, std::string* error);
  bool connect(const std::string& host, uint16_t port, std::string* error);

  // Pin an already-bound socket to a peer. A connected UDP socket avoids a
  // route lookup on every send/receive; on macOS that is roughly a 14x
  // difference in packet rate. The kernel also filters datagrams from other
  // endpoints, which is harmless because the protocol validates the session.
  bool connect_peer(const sockaddr_storage& address, socklen_t address_len,
                    std::string* error);
  void disconnect_peer();

  bool send_datagram(const void* data, size_t len, std::string* error);
  bool send_datagram_to(const void* data, size_t len,
                        const sockaddr_storage& address, socklen_t address_len,
                        std::string* error);

  // Returns the number of bytes received, -1 when no datagram is available,
  // or -2 on a fatal socket error.
  ssize_t receive_datagram(void* buffer, size_t capacity,
                           sockaddr_storage* peer, socklen_t* peer_len,
                           std::string* error);

  // Returns 1 when readable, 0 on timeout, -1 on error.
  int wait_readable(int timeout_ms);
  uint16_t local_port() const;
  int fd() const { return fd_; }
  bool connected() const { return connected_; }
  void close();

 private:
  int fd_ = -1;
  bool connected_ = false;
  sockaddr_storage connected_addr_{};
  socklen_t connected_len_ = 0;
};

bool endpoint_equal(const sockaddr_storage& a, const sockaddr_storage& b);
std::string endpoint_to_string(const sockaddr_storage& address);

}  // namespace zenlink

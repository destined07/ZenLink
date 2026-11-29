#include "zenlink/transport/udp_socket.hpp"

#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <poll.h>
#include <unistd.h>

#include <cerrno>
#include <cstring>

namespace zenlink {
namespace {

std::string errno_message(const std::string& what) {
  return what + ": " + std::strerror(errno);
}

bool resolve(const std::string& host, uint16_t port, bool passive,
             sockaddr_storage* out, socklen_t* out_len, std::string* error) {
  addrinfo hints{};
  hints.ai_family = AF_UNSPEC;
  hints.ai_socktype = SOCK_DGRAM;
  hints.ai_protocol = IPPROTO_UDP;
  hints.ai_flags = passive ? AI_PASSIVE : 0;
  addrinfo* result = nullptr;
  const std::string service = std::to_string(port);
  const char* node = host.empty() ? nullptr : host.c_str();
  const int rc = ::getaddrinfo(node, service.c_str(), &hints, &result);
  if (rc != 0) {
    if (error) *error = "cannot resolve address: " + std::string(gai_strerror(rc));
    return false;
  }
  bool found = false;
  for (addrinfo* ai = result; ai != nullptr; ai = ai->ai_next) {
    if (ai->ai_addrlen <= sizeof(sockaddr_storage)) {
      std::memcpy(out, ai->ai_addr, ai->ai_addrlen);
      *out_len = static_cast<socklen_t>(ai->ai_addrlen);
      found = true;
      break;
    }
  }
  ::freeaddrinfo(result);
  if (!found) {
    if (error) *error = "no usable address found";
    return false;
  }
  return true;
}

}  // namespace

UdpSocket::~UdpSocket() { close(); }

bool UdpSocket::open(std::string* error) {
  close();
  fd_ = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
  if (fd_ < 0) {
    fd_ = ::socket(AF_INET6, SOCK_DGRAM, IPPROTO_UDP);
  }
  if (fd_ < 0) {
    if (error) *error = errno_message("cannot create UDP socket");
    return false;
  }
  const int flags = ::fcntl(fd_, F_GETFL, 0);
  if (flags < 0 || ::fcntl(fd_, F_SETFL, flags | O_NONBLOCK) != 0) {
    if (error) *error = errno_message("cannot set non-blocking mode");
    close();
    return false;
  }
  // Best-effort socket buffers. Failure is not fatal: the kernel picks its own
  // limits, and the protocol still works (with more loss).
  int buf = 4 * 1024 * 1024;
  ::setsockopt(fd_, SOL_SOCKET, SO_SNDBUF, &buf, sizeof(buf));
  ::setsockopt(fd_, SOL_SOCKET, SO_RCVBUF, &buf, sizeof(buf));
  return true;
}

bool UdpSocket::bind(const std::string& host, uint16_t port, std::string* error) {
  if (fd_ < 0 && !open(error)) return false;
  sockaddr_storage addr{};
  socklen_t len = 0;
  if (!resolve(host, port, true, &addr, &len, error)) return false;
  int one = 1;
  ::setsockopt(fd_, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));
  if (::bind(fd_, reinterpret_cast<sockaddr*>(&addr), len) != 0) {
    if (error) *error = errno_message("cannot bind UDP socket");
    return false;
  }
  return true;
}

bool UdpSocket::connect(const std::string& host, uint16_t port, std::string* error) {
  if (fd_ < 0 && !open(error)) return false;
  sockaddr_storage addr{};
  socklen_t len = 0;
  if (!resolve(host, port, false, &addr, &len, error)) return false;
  return connect_peer(addr, len, error);
}

bool UdpSocket::connect_peer(const sockaddr_storage& address,
                             socklen_t address_len, std::string* error) {
  if (fd_ < 0 && !open(error)) return false;
  if (::connect(fd_, reinterpret_cast<const sockaddr*>(&address), address_len) !=
      0) {
    if (error) *error = errno_message("cannot connect UDP socket");
    return false;
  }
  connected_addr_ = address;
  connected_len_ = address_len;
  connected_ = true;
  return true;
}

void UdpSocket::disconnect_peer() {
  if (fd_ < 0 || !connected_) return;
#if defined(__APPLE__)
  // BSD/macOS reject connect(AF_UNSPEC) with EAFNOSUPPORT. disconnectx() is
  // the documented way to dissolve a UDP association there.
  if (::disconnectx(fd_, 0, 0) != 0) return;
#else
  sockaddr addr{};
  addr.sa_family = AF_UNSPEC;
  if (::connect(fd_, &addr, sizeof(addr)) != 0) return;
#endif
  connected_ = false;
  connected_len_ = 0;
}

bool UdpSocket::send_datagram(const void* data, size_t len, std::string* error) {
  for (;;) {
    const ssize_t n = ::send(fd_, data, len, 0);
    if (n == static_cast<ssize_t>(len)) return true;
    if (n < 0 && (errno == EINTR)) continue;
    if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
      pollfd pfd{fd_, POLLOUT, 0};
      if (::poll(&pfd, 1, 1000) > 0) continue;
    }
    if (error) *error = errno_message("UDP send failed");
    return false;
  }
}

bool UdpSocket::send_datagram_to(const void* data, size_t len,
                                 const sockaddr_storage& address,
                                 socklen_t address_len, std::string* error) {
  for (;;) {
    const ssize_t n =
        connected_ ? ::send(fd_, data, len, 0)
                   : ::sendto(fd_, data, len, 0,
                              reinterpret_cast<const sockaddr*>(&address),
                              address_len);
    if (n == static_cast<ssize_t>(len)) return true;
    if (n < 0 && errno == EINTR) continue;
    if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) {
      pollfd pfd{fd_, POLLOUT, 0};
      if (::poll(&pfd, 1, 1000) > 0) continue;
    }
    if (error) *error = errno_message("UDP sendto failed");
    return false;
  }
}

ssize_t UdpSocket::receive_datagram(void* buffer, size_t capacity,
                                    sockaddr_storage* peer, socklen_t* peer_len,
                                    std::string* error) {
  for (;;) {
    sockaddr_storage from{};
    socklen_t from_len = sizeof(from);
    const ssize_t n =
        connected_
            ? ::recv(fd_, buffer, capacity, 0)
            : ::recvfrom(fd_, buffer, capacity, 0,
                         reinterpret_cast<sockaddr*>(&from), &from_len);
    if (n >= 0) {
      if (connected_) {
        from = connected_addr_;
        from_len = connected_len_;
      }
      if (peer) *peer = from;
      if (peer_len) *peer_len = from_len;
      return n;
    }
    if (errno == EINTR) continue;
    if (errno == EAGAIN || errno == EWOULDBLOCK) return -1;
    // ICMP port-unreachable surfaces as ECONNREFUSED on connected UDP
    // sockets. Treat it as "nothing to read" and let the handshake retry.
    if (errno == ECONNREFUSED) return -1;
    if (error) *error = errno_message("UDP receive failed");
    return -2;
  }
}

int UdpSocket::wait_readable(int timeout_ms) {
  pollfd pfd{fd_, POLLIN, 0};
  for (;;) {
    const int rc = ::poll(&pfd, 1, timeout_ms);
    if (rc < 0 && errno == EINTR) continue;
    if (rc < 0) return -1;
    if (rc == 0) return 0;
    return (pfd.revents & POLLIN) ? 1 : -1;
  }
}

uint16_t UdpSocket::local_port() const {
  sockaddr_storage addr{};
  socklen_t len = sizeof(addr);
  if (::getsockname(fd_, reinterpret_cast<sockaddr*>(&addr), &len) != 0) return 0;
  if (addr.ss_family == AF_INET) {
    return ntohs(reinterpret_cast<const sockaddr_in*>(&addr)->sin_port);
  }
  if (addr.ss_family == AF_INET6) {
    return ntohs(reinterpret_cast<const sockaddr_in6*>(&addr)->sin6_port);
  }
  return 0;
}

void UdpSocket::close() {
  if (fd_ >= 0) {
    ::close(fd_);
    fd_ = -1;
  }
  connected_ = false;
  connected_len_ = 0;
}

bool endpoint_equal(const sockaddr_storage& a, const sockaddr_storage& b) {
  if (a.ss_family != b.ss_family) return false;
  if (a.ss_family == AF_INET) {
    const auto* aa = reinterpret_cast<const sockaddr_in*>(&a);
    const auto* bb = reinterpret_cast<const sockaddr_in*>(&b);
    return aa->sin_port == bb->sin_port &&
           aa->sin_addr.s_addr == bb->sin_addr.s_addr;
  }
  if (a.ss_family == AF_INET6) {
    const auto* aa = reinterpret_cast<const sockaddr_in6*>(&a);
    const auto* bb = reinterpret_cast<const sockaddr_in6*>(&b);
    return aa->sin6_port == bb->sin6_port &&
           std::memcmp(&aa->sin6_addr, &bb->sin6_addr, sizeof(aa->sin6_addr)) == 0;
  }
  return false;
}

std::string endpoint_to_string(const sockaddr_storage& address) {
  char host[NI_MAXHOST] = {};
  char service[NI_MAXSERV] = {};
  socklen_t len = address.ss_family == AF_INET
                      ? sizeof(sockaddr_in)
                      : sizeof(sockaddr_in6);
  if (::getnameinfo(reinterpret_cast<const sockaddr*>(&address), len, host,
                    sizeof(host), service, sizeof(service),
                    NI_NUMERICHOST | NI_NUMERICSERV) != 0) {
    return "?";
  }
  return std::string(host) + ":" + service;
}

}  // namespace zenlink

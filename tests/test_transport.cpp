#include "test_framework.hpp"

#include <arpa/inet.h>
#include <sys/socket.h>
#include <unistd.h>

#include <cstring>
#include <string>

#include "zenlink/transport/udp_socket.hpp"

using namespace zenlink;

namespace {

int make_client(sockaddr_in* address) {
  const int fd = ::socket(AF_INET, SOCK_DGRAM, 0);
  if (fd < 0) return -1;
  std::memset(address, 0, sizeof(*address));
  address->sin_family = AF_INET;
  address->sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  address->sin_port = 0;
  if (::bind(fd, reinterpret_cast<sockaddr*>(address), sizeof(*address)) != 0) {
    ::close(fd);
    return -1;
  }
  socklen_t len = sizeof(*address);
  ::getsockname(fd, reinterpret_cast<sockaddr*>(address), &len);
  return fd;
}

void send_text(int fd, const sockaddr_in& to, const char* text) {
  ::sendto(fd, text, std::strlen(text), 0, reinterpret_cast<const sockaddr*>(&to),
           sizeof(to));
}

ssize_t wait_and_read(UdpSocket* socket, void* buffer, size_t capacity,
                      sockaddr_storage* peer, socklen_t* peer_len,
                      std::string* error) {
  if (socket->wait_readable(200) != 1) return -1;
  return socket->receive_datagram(buffer, capacity, peer, peer_len, error);
}

bool read_text(UdpSocket* socket, const std::string& expected) {
  std::string error;
  uint8_t buffer[64] = {};
  const ssize_t n = wait_and_read(socket, buffer, sizeof(buffer), nullptr,
                                  nullptr, &error);
  return n == static_cast<ssize_t>(expected.size()) &&
         std::memcmp(buffer, expected.data(), expected.size()) == 0;
}

}  // namespace

ZT_TEST(udp_socket_connect_disconnect_and_peer_filter) {
  UdpSocket server;
  std::string error;
  ZT_ASSERT_TRUE(server.open(&error));
  ZT_ASSERT_TRUE(server.bind("127.0.0.1", 0, &error));
  ZT_ASSERT_FALSE(server.connected());

  sockaddr_in a{};
  sockaddr_in b{};
  const int client_a = make_client(&a);
  const int client_b = make_client(&b);
  ZT_ASSERT_TRUE(client_a >= 0 && client_b >= 0);
  sockaddr_in target{};
  target.sin_family = AF_INET;
  target.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  target.sin_port = htons(server.local_port());

  // Learn client A's endpoint from the first datagram, then pin the socket.
  send_text(client_a, target, "aa");
  uint8_t buffer[64] = {};
  sockaddr_storage peer_a{};
  socklen_t len_a = sizeof(peer_a);
  ssize_t n = wait_and_read(&server, buffer, sizeof(buffer), &peer_a, &len_a,
                            &error);
  ZT_ASSERT_EQ(n, 2);
  ZT_ASSERT_TRUE(server.connect_peer(peer_a, len_a, &error));
  ZT_ASSERT_TRUE(server.connected());

  send_text(client_a, target, "bb");
  ZT_EXPECT_TRUE(read_text(&server, "bb"));

  // A connected UDP socket must not deliver datagrams from a stranger.
  send_text(client_b, target, "cc");
  ZT_EXPECT_EQ(server.wait_readable(30), 0);

  // Dissolving the association must really work on every supported platform
  // (macOS rejects the usual connect(AF_UNSPEC) idiom and needs disconnectx).
  server.disconnect_peer();
  ZT_EXPECT_FALSE(server.connected());
  send_text(client_b, target, "dd");
  sockaddr_storage peer_b{};
  socklen_t len_b = sizeof(peer_b);
  n = wait_and_read(&server, buffer, sizeof(buffer), &peer_b, &len_b, &error);
  ZT_EXPECT_EQ(n, 2);
  ZT_EXPECT_FALSE(endpoint_equal(peer_b, peer_a));

  // And it must be possible to pin the socket to the new peer afterwards.
  ZT_ASSERT_TRUE(server.connect_peer(peer_b, len_b, &error));
  send_text(client_b, target, "ee");
  ZT_EXPECT_TRUE(read_text(&server, "ee"));

  ::close(client_a);
  ::close(client_b);
}

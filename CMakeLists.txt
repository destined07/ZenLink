cmake_minimum_required(VERSION 3.20)
project(ZenLink VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

option(ZENLINK_SANITIZE "Build with AddressSanitizer and UndefinedBehaviorSanitizer" OFF)
option(ZENLINK_BUILD_TESTS "Build the test suite" ON)

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE RelWithDebInfo CACHE STRING "Build type" FORCE)
endif()

find_path(SODIUM_INCLUDE_DIR sodium.h
  HINTS /opt/homebrew/include /usr/local/include /usr/include)
find_library(SODIUM_LIBRARY sodium
  HINTS /opt/homebrew/lib /usr/local/lib /usr/lib)
if(NOT SODIUM_INCLUDE_DIR OR NOT SODIUM_LIBRARY)
  message(FATAL_ERROR "libsodium not found. Install it (e.g. 'brew install libsodium' or 'apt install libsodium-dev').")
endif()
message(STATUS "libsodium: ${SODIUM_LIBRARY}")

add_library(zenlink_core STATIC
  src/protocol/packet.cpp
  src/protocol/metadata.cpp
  src/utils/crc32.cpp
  src/utils/sha256.cpp
  src/utils/logger.cpp
  src/utils/numbers.cpp
  src/utils/cancel.cpp
  src/utils/ndjson.cpp
  src/transfer/file_io.cpp
  src/transfer/resume.cpp
  src/reliability/rtt.cpp
  src/reliability/loss_detector.cpp
  src/reliability/flow_control.cpp
  src/congestion/newreno.cpp
  src/transport/udp_socket.cpp
  src/transport/sender_session.cpp
  src/transport/receiver_session.cpp
)
target_include_directories(zenlink_core PUBLIC
  ${CMAKE_CURRENT_SOURCE_DIR}/include
  ${SODIUM_INCLUDE_DIR})
target_link_libraries(zenlink_core PUBLIC ${SODIUM_LIBRARY})
target_compile_options(zenlink_core PRIVATE -Wall -Wextra -Wpedantic)

find_package(Threads REQUIRED)
target_link_libraries(zenlink_core PUBLIC Threads::Threads)

if(ZENLINK_SANITIZE)
  target_compile_options(zenlink_core PUBLIC -fsanitize=address,undefined -fno-omit-frame-pointer)
  target_link_options(zenlink_core PUBLIC -fsanitize=address,undefined)
endif()

add_executable(zenlink-send src/sender_main.cpp)
target_link_libraries(zenlink-send PRIVATE zenlink_core)

add_executable(zenlink-recv src/receiver_main.cpp)
target_link_libraries(zenlink-recv PRIVATE zenlink_core)

add_executable(zenlink-tcp-send src/tcp_sender_main.cpp)
target_link_libraries(zenlink-tcp-send PRIVATE zenlink_core)

add_executable(zenlink-tcp-recv src/tcp_receiver_main.cpp)
target_link_libraries(zenlink-tcp-recv PRIVATE zenlink_core)

if(ZENLINK_BUILD_TESTS)
  enable_testing()
  add_subdirectory(tests)
endif()

install(TARGETS zenlink-send zenlink-recv zenlink-tcp-send zenlink-tcp-recv RUNTIME DESTINATION bin)

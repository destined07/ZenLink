add_executable(zenlink_tests
  test_main.cpp
  test_utils.cpp
  test_ndjson.cpp
  test_packet.cpp
  test_reliability.cpp
  test_transfer.cpp
  test_transport.cpp
  test_integration.cpp
)
target_link_libraries(zenlink_tests PRIVATE zenlink_core)
target_include_directories(zenlink_tests PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})

add_test(NAME zenlink_tests COMMAND zenlink_tests)
set_tests_properties(zenlink_tests PROPERTIES TIMEOUT 240)

find_package(Python3 COMPONENTS Interpreter QUIET)
if(Python3_Interpreter_FOUND)
  add_test(
    NAME zenlink_cli
    COMMAND ${Python3_EXECUTABLE} ${CMAKE_CURRENT_SOURCE_DIR}/test_cli.py
            $<TARGET_FILE:zenlink-send> $<TARGET_FILE:zenlink-recv>)
  set_tests_properties(zenlink_cli PROPERTIES TIMEOUT 120)
endif()

cmake_minimum_required(VERSION 3.12)
project(BusinessLedgerCppBackend LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(ledger_server server.cpp)
if(WIN32)
  target_link_libraries(ledger_server PRIVATE ws2_32)
endif()

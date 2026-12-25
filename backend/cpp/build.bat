@echo off
cd /d "%~dp0"
echo Building C++ Backend (ledger_server.exe)...
where g++ >nul 2>&1
if %ERRORLEVEL%==0 (
  g++ -std=c++17 -O2 server.cpp -lws2_32 -o ledger_server.exe
  if %ERRORLEVEL%==0 (
    echo Built ledger_server.exe successfully with g++!
    exit /b 0
  )
)
if exist "C:\MinGW\bin\g++.exe" (
  set "PATH=C:\MinGW\bin;%PATH%"
  "C:\MinGW\bin\g++.exe" -std=c++11 -O2 server.cpp -lws2_32 -o ledger_server.exe
  if %ERRORLEVEL%==0 (
    echo Built ledger_server.exe successfully with MinGW g++!
    exit /b 0
  )
)
echo Could not compile with g++. Install MinGW-w64 (64-bit) or MSVC Build Tools to build ledger_server.exe.
exit /b 1

#pragma once
// Dynamic loader for Windows built-in winsqlite3.dll (works with MinGW, Clang, and MSVC)
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <string>
#include <vector>
#include <stdexcept>
#include <cstdint>

namespace ledger {

static constexpr int SQLITE_OK = 0;
static constexpr int SQLITE_ROW = 100;
static constexpr int SQLITE_DONE = 101;
static constexpr int SQLITE_INTEGER = 1;
static constexpr int SQLITE_FLOAT = 2;
static constexpr int SQLITE_TEXT = 3;
static constexpr int SQLITE_NULL = 5;

struct sqlite3;
struct sqlite3_stmt;

typedef void (*sqlite3_destructor_type)(void*);
#define LEDGER_SQLITE_TRANSIENT ((sqlite3_destructor_type)-1)

class SqliteDll {
public:
  HMODULE mod = nullptr;
  const char* (*libversion)() = nullptr;
  int (*open_v2)(const char*, sqlite3**, int, const char*) = nullptr;
  int (*close)(sqlite3*) = nullptr;
  const char* (*errmsg)(sqlite3*) = nullptr;
  int (*exec)(sqlite3*, const char*, int(*)(void*,int,char**,char**), void*, char**) = nullptr;
  void (*free_mem)(void*) = nullptr;
  int (*prepare_v2)(sqlite3*, const char*, int, sqlite3_stmt**, const char**) = nullptr;
  int (*step)(sqlite3_stmt*) = nullptr;
  int (*finalize)(sqlite3_stmt*) = nullptr;
  int (*bind_text)(sqlite3_stmt*, int, const char*, int, sqlite3_destructor_type) = nullptr;
  int (*bind_int64)(sqlite3_stmt*, int, int64_t) = nullptr;
  int (*bind_double)(sqlite3_stmt*, int, double) = nullptr;
  int (*bind_null)(sqlite3_stmt*, int) = nullptr;
  int (*column_count)(sqlite3_stmt*) = nullptr;
  const char* (*column_name)(sqlite3_stmt*, int) = nullptr;
  int (*column_type)(sqlite3_stmt*, int) = nullptr;
  const unsigned char* (*column_text)(sqlite3_stmt*, int) = nullptr;
  int (*column_bytes)(sqlite3_stmt*, int) = nullptr;
  int64_t (*column_int64)(sqlite3_stmt*, int) = nullptr;
  double (*column_double)(sqlite3_stmt*, int) = nullptr;
  int64_t (*last_insert_rowid)(sqlite3*) = nullptr;
  int (*busy_timeout)(sqlite3*, int) = nullptr;

  static SqliteDll& instance() {
    static SqliteDll inst;
    return inst;
  }

private:
  template<typename T>
  void load(T& fn, const char* name) {
    fn = reinterpret_cast<T>(GetProcAddress(mod, name));
    if (!fn) throw std::runtime_error(std::string("Missing SQLite symbol: ") + name);
  }

  SqliteDll() {
    mod = LoadLibraryA("winsqlite3.dll");
    if (!mod) throw std::runtime_error("Could not load winsqlite3.dll");
    load(libversion, "sqlite3_libversion");
    load(open_v2, "sqlite3_open_v2");
    load(close, "sqlite3_close");
    load(errmsg, "sqlite3_errmsg");
    load(exec, "sqlite3_exec");
    load(free_mem, "sqlite3_free");
    load(prepare_v2, "sqlite3_prepare_v2");
    load(step, "sqlite3_step");
    load(finalize, "sqlite3_finalize");
    load(bind_text, "sqlite3_bind_text");
    load(bind_int64, "sqlite3_bind_int64");
    load(bind_double, "sqlite3_bind_double");
    load(bind_null, "sqlite3_bind_null");
    load(column_count, "sqlite3_column_count");
    load(column_name, "sqlite3_column_name");
    load(column_type, "sqlite3_column_type");
    load(column_text, "sqlite3_column_text");
    load(column_bytes, "sqlite3_column_bytes");
    load(column_int64, "sqlite3_column_int64");
    load(column_double, "sqlite3_column_double");
    load(last_insert_rowid, "sqlite3_last_insert_rowid");
    load(busy_timeout, "sqlite3_busy_timeout");
  }
};

class Database {
public:
  sqlite3* db = nullptr;
  explicit Database(const std::string& path) {
    auto& s = SqliteDll::instance();
    // SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE = 6
    int rc = s.open_v2(path.c_str(), &db, 6, nullptr);
    if (rc != SQLITE_OK) {
      std::string err = db ? s.errmsg(db) : "open_v2 failed";
      if (db) { s.close(db); db = nullptr; }
      throw std::runtime_error("SQLite open error: " + err);
    }
    s.busy_timeout(db, 5000);
  }
  ~Database() {
    if (db) { SqliteDll::instance().close(db); db = nullptr; }
  }
  Database(const Database&) = delete;
  Database& operator=(const Database&) = delete;

  void exec(const std::string& sql) {
    auto& s = SqliteDll::instance();
    char* err = nullptr;
    int rc = s.exec(db, sql.c_str(), nullptr, nullptr, &err);
    if (rc != SQLITE_OK) {
      std::string msg = err ? err : s.errmsg(db);
      if (err) s.free_mem(err);
      throw std::runtime_error("SQLite exec error: " + msg);
    }
  }

  std::string queryJsonArray(const std::string& sql, const std::vector<std::string>& params = {}) {
    auto& s = SqliteDll::instance();
    sqlite3_stmt* stmt = nullptr;
    if (s.prepare_v2(db, sql.c_str(), static_cast<int>(sql.size()), &stmt, nullptr) != SQLITE_OK) {
      throw std::runtime_error(std::string("SQL prepare error: ") + s.errmsg(db));
    }
    for (size_t i = 0; i < params.size(); ++i) {
      s.bind_text(stmt, static_cast<int>(i + 1), params[i].c_str(), static_cast<int>(params[i].size()), LEDGER_SQLITE_TRANSIENT);
    }
    std::string out = "[";
    int cols = s.column_count(stmt);
    bool firstRow = true;
    while (true) {
      int rc = s.step(stmt);
      if (rc == SQLITE_DONE) break;
      if (rc != SQLITE_ROW) {
        s.finalize(stmt);
        throw std::runtime_error(std::string("SQL step error: ") + s.errmsg(db));
      }
      if (!firstRow) out += ",";
      firstRow = false;
      out += "{";
      for (int c = 0; c < cols; ++c) {
        if (c > 0) out += ",";
        out += jsonQuote(s.column_name(stmt, c)) + ":";
        int t = s.column_type(stmt, c);
        if (t == SQLITE_NULL) {
          out += "null";
        } else if (t == SQLITE_INTEGER) {
          out += std::to_string(s.column_int64(stmt, c));
        } else if (t == SQLITE_FLOAT) {
          char buf[64];
          snprintf(buf, sizeof(buf), "%.6g", s.column_double(stmt, c));
          out += buf;
        } else {
          const unsigned char* txt = s.column_text(stmt, c);
          int len = s.column_bytes(stmt, c);
          out += jsonQuote(txt ? std::string(reinterpret_cast<const char*>(txt), len) : "");
        }
      }
      out += "}";
    }
    out += "]";
    s.finalize(stmt);
    return out;
  }

  static std::string jsonQuote(const std::string& in) {
    std::string out = "\"";
    out.reserve(in.size() + 2);
    for (unsigned char ch : in) {
      if (ch == '"') out += "\\\"";
      else if (ch == '\\') out += "\\\\";
      else if (ch == '\b') out += "\\b";
      else if (ch == '\f') out += "\\f";
      else if (ch == '\n') out += "\\n";
      else if (ch == '\r') out += "\\r";
      else if (ch == '\t') out += "\\t";
      else if (ch < 0x20) {
        char buf[8];
        snprintf(buf, sizeof(buf), "\\u%04x", ch);
        out += buf;
      } else {
        out += static_cast<char>(ch);
      }
    }
    out += "\"";
    return out;
  }
};

} // namespace ledger

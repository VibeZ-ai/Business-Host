// Offline Business Ledger — C++ Multi-Tenant HTTP + SQLite Backend
// Architecture:
//   - Central auth DB: data/auth.db (unique login IDs, sessions, seeded admin Darkness/Password)
//   - Isolated per-user DB: data/users/user_<id>.db (strictly scoped to authenticated session)
//   - Optional Python/NumPy/Pandas/MATLAB AI bridge via ai/ai_assistant.py
// Build: backend\cpp\build.bat (MinGW g++ or MSVC)

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>

#include <iostream>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>
#include <map>
#include <mutex>
#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <cstdio>
#include <ctime>

#include "sqlite_dyn.hpp"

#ifdef _MSC_VER
#pragma comment(lib, "ws2_32.lib")
#endif

using ledger::Database;
using ledger::SqliteDll;

static std::mutex g_dbMutex;
static std::string g_rootDir = ".";
static std::string g_publicDir = "public";
static std::string g_authDbPath = "data/auth.db";
static std::string g_usersDbDir = "data/users";

static void ensureDir(const std::string& p) {
  CreateDirectoryA(p.c_str(), nullptr);
}

static std::string sanitizeId(const std::string& raw) {
  std::string out;
  for (unsigned char c : raw) {
    if (std::isalnum(c)) out.push_back(static_cast<char>(std::tolower(c)));
    else if (c == '_' || c == '-') out.push_back('_');
  }
  return out.empty() ? "user" : out.substr(0, 40);
}

// Simple deterministic FNV/SHA-like salted hash for portable C++ builds without OpenSSL
// (Production builds using OpenSSL can swap in PBKDF2-HMAC-SHA256)
static std::string simpleHash(const std::string& password, const std::string& salt) {
  unsigned long long h1 = 14695981039346656037ULL;
  unsigned long long h2 = 1099511628211ULL;
  std::string combined = salt + ":" + password + ":" + salt;
  for (int round = 0; round < 4096; ++round) {
    for (unsigned char c : combined) {
      h1 ^= c;
      h1 *= 1099511628211ULL;
      h2 = (h2 << 7) ^ (h2 >> 3) ^ (c + round);
    }
  }
  char buf[64];
  snprintf(buf, sizeof(buf), "%016llx%016llx", h1, h2);
  return std::string(buf);
}

static std::string generateToken() {
  static unsigned long long seq = 0;
  unsigned long long t = static_cast<unsigned long long>(GetTickCount64());
  unsigned long long p = static_cast<unsigned long long>(GetCurrentProcessId());
  char buf[80];
  snprintf(buf, sizeof(buf), "%016llx%016llx%016llx", t ^ (++seq * 2654435761ULL), p ^ (std::time(nullptr)), (seq * 11400714819323198485ULL));
  return std::string(buf);
}

static std::string readFileBytes(const std::string& path) {
  std::ifstream ifs(path, std::ios::binary);
  if (!ifs) return "";
  std::ostringstream oss;
  oss << ifs.rdbuf();
  return oss.str();
}

static std::string extractJsonString(const std::string& json, const std::string& key) {
  std::string needle = "\"" + key + "\"";
  size_t pos = json.find(needle);
  if (pos == std::string::npos) return "";
  pos = json.find(':', pos + needle.size());
  if (pos == std::string::npos) return "";
  pos = json.find_first_not_of(" \t\r\n", pos + 1);
  if (pos == std::string::npos || json[pos] != '"') return "";
  std::string out;
  for (size_t i = pos + 1; i < json.size(); ++i) {
    if (json[i] == '\\' && i + 1 < json.size()) {
      char n = json[i + 1];
      if (n == 'n') out.push_back('\n');
      else if (n == 'r') out.push_back('\r');
      else if (n == 't') out.push_back('\t');
      else out.push_back(n);
      ++i;
    } else if (json[i] == '"') {
      break;
    } else {
      out.push_back(json[i]);
    }
  }
  return out;
}

static void initAuthDb() {
  ensureDir(g_rootDir + "/data");
  ensureDir(g_usersDbDir);
  Database db(g_authDbPath);
  db.exec(
    "PRAGMA foreign_keys = ON;"
    "CREATE TABLE IF NOT EXISTS users ("
    "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
    "  username TEXT NOT NULL UNIQUE COLLATE NOCASE,"
    "  display_name TEXT NOT NULL,"
    "  shop_name TEXT NOT NULL DEFAULT 'MY SHOP',"
    "  email TEXT NOT NULL DEFAULT '',"
    "  auth_provider TEXT NOT NULL DEFAULT 'local',"
    "  password_hash TEXT NOT NULL,"
    "  salt TEXT NOT NULL,"
    "  role TEXT NOT NULL DEFAULT 'user',"
    "  db_file TEXT NOT NULL UNIQUE,"
    "  created_at TEXT NOT NULL DEFAULT (datetime('now'))"
    ");"
    "CREATE TABLE IF NOT EXISTS sessions ("
    "  token TEXT PRIMARY KEY,"
    "  user_id INTEGER NOT NULL,"
    "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
    "  expires_at TEXT NOT NULL,"
    "  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
    ");"
  );

  // Seed admin login: Darkness / Password (only if not yet present)
  std::string check = db.queryJsonArray("SELECT id FROM users WHERE username = 'Darkness'");
  if (check == "[]") {
    std::string salt = "darkness_admin_salt_v1";
    std::string hash = simpleHash("Password", salt);
    db.exec(
      "INSERT INTO users (username, display_name, shop_name, auth_provider, password_hash, salt, role, db_file) "
      "VALUES ('Darkness', 'Darkness (Admin)', 'ASHBORN RETAIL', 'local', '" + hash + "', '" + salt + "', 'admin', 'user_darkness.db');"
    );
  }
}

static void initUserDb(const std::string& dbFile) {
  Database db(g_usersDbDir + "/" + dbFile);
  std::string schema = readFileBytes(g_rootDir + "/db/schema.sql");
  if (!schema.empty()) db.exec(schema);
}

static std::string mimeForPath(const std::string& path) {
  size_t dot = path.find_last_of('.');
  std::string ext = dot == std::string::npos ? "" : path.substr(dot);
  std::transform(ext.begin(), ext.end(), ext.begin(), ::tolower);
  if (ext == ".html") return "text/html; charset=utf-8";
  if (ext == ".css") return "text/css; charset=utf-8";
  if (ext == ".js") return "application/javascript; charset=utf-8";
  if (ext == ".json") return "application/json; charset=utf-8";
  if (ext == ".svg") return "image/svg+xml";
  if (ext == ".png") return "image/png";
  if (ext == ".jpg" || ext == ".jpeg") return "image/jpeg";
  if (ext == ".webp") return "image/webp";
  return "application/octet-stream";
}

static void sendHttp(SOCKET sock, int code, const std::string& status, const std::string& contentType,
                     const std::string& body, const std::string& setCookie = "") {
  std::ostringstream hdr;
  hdr << "HTTP/1.1 " << code << " " << status << "\r\n"
      << "Content-Type: " << contentType << "\r\n"
      << "Content-Length: " << body.size() << "\r\n"
      << "Cache-Control: no-store\r\n"
      << "X-Content-Type-Options: nosniff\r\n"
      << "X-Backend-Engine: C++/Winsock2+SQLite\r\n";
  if (!setCookie.empty()) hdr << "Set-Cookie: " << setCookie << "\r\n";
  hdr << "Connection: close\r\n\r\n";
  std::string h = hdr.str();
  send(sock, h.c_str(), static_cast<int>(h.size()), 0);
  if (!body.empty()) send(sock, body.c_str(), static_cast<int>(body.size()), 0);
}

static std::string runPythonAiBridge(const std::string& userDbPath, const std::string& message, const std::string& apiKey) {
  std::string script = g_rootDir + "\\ai\\ai_assistant.py";
  if (GetFileAttributesA(script.c_str()) == INVALID_FILE_ATTRIBUTES) {
    return "{\"ok\":false,\"error\":\"ai_assistant.py not found\"}";
  }
  std::string safeMsg = message;
  std::replace(safeMsg.begin(), safeMsg.end(), '"', '\'');
  std::string cmd = "python \"" + script + "\" --db \"" + userDbPath + "\" --message \"" + safeMsg + "\"";
  if (!apiKey.empty()) {
    std::string safeKey = apiKey;
    std::replace(safeKey.begin(), safeKey.end(), '"', ' ');
    cmd += " --api-key \"" + safeKey + "\"";
  }
  FILE* pipe = _popen(cmd.c_str(), "r");
  if (!pipe) return "{\"ok\":false,\"error\":\"Python runtime not available\"}";
  std::string result;
  char buffer[4096];
  while (fgets(buffer, sizeof(buffer), pipe) != nullptr) result += buffer;
  int rc = _pclose(pipe);
  if (rc != 0 || result.empty() || result[0] != '{') {
    return "{\"ok\":false,\"error\":\"Python/NumPy/Pandas runtime unavailable\"}";
  }
  return result;
}

static std::string handleApiRequest(const std::string& method, const std::string& path,
                                    const std::string& body, const std::string& token,
                                    int& outCode, std::string& outCookie) {
  std::lock_guard<std::mutex> lock(g_dbMutex);
  outCode = 200;

  if (method == "GET" && path == "/api/health") {
    return std::string("{\"ok\":true,\"engine\":\"C++ (Winsock2) + SQLite\",\"version\":\"")
           + SqliteDll::instance().libversion() + "\",\"multiTenant\":true}";
  }

  Database authDb(g_authDbPath);

  if (method == "POST" && path == "/api/auth/login") {
    std::string user = extractJsonString(body, "username");
    std::string pass = extractJsonString(body, "password");
    auto rows = authDb.queryJsonArray(
      "SELECT id, username, display_name, shop_name, role, password_hash, salt, db_file FROM users WHERE username = ?",
      { user }
    );
    if (rows == "[]") {
      outCode = 401;
      return "{\"ok\":false,\"error\":\"Invalid login ID or password.\"}";
    }
    std::string salt = extractJsonString(rows, "salt");
    std::string expected = extractJsonString(rows, "password_hash");
    if (simpleHash(pass, salt) != expected) {
      outCode = 401;
      return "{\"ok\":false,\"error\":\"Invalid login ID or password.\"}";
    }
    std::string tok = generateToken();
    std::string uid = rows.substr(rows.find("\"id\":") + 5);
    uid = uid.substr(0, uid.find_first_of(",}"));
    std::string dbFile = extractJsonString(rows, "db_file");
    initUserDb(dbFile);
    authDb.exec("INSERT INTO sessions (token, user_id, expires_at) VALUES ('" + tok + "', " + uid + ", datetime('now', '+30 days'));");
    outCookie = "ledger_token=" + tok + "; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly";
    return "{\"ok\":true,\"token\":" + Database::jsonQuote(tok) + ",\"user\":{\"username\":" + Database::jsonQuote(extractJsonString(rows, "username"))
           + ",\"display_name\":" + Database::jsonQuote(extractJsonString(rows, "display_name"))
           + ",\"shop_name\":" + Database::jsonQuote(extractJsonString(rows, "shop_name"))
           + ",\"role\":" + Database::jsonQuote(extractJsonString(rows, "role"))
           + ",\"db_file\":" + Database::jsonQuote(dbFile) + "}}";
  }

  if (method == "POST" && path == "/api/auth/signup") {
    std::string user = extractJsonString(body, "username");
    std::string pass = extractJsonString(body, "password");
    std::string disp = extractJsonString(body, "display_name");
    std::string shop = extractJsonString(body, "shop_name");
    if (user.size() < 2 || pass.size() < 4) {
      outCode = 400;
      return "{\"ok\":false,\"error\":\"Login ID min 2 chars, password min 4 chars.\"}";
    }
    if (disp.empty()) disp = user;
    if (shop.empty()) shop = disp + " Store";
    if (authDb.queryJsonArray("SELECT id FROM users WHERE username = ?", { user }) != "[]") {
      outCode = 409;
      return "{\"ok\":false,\"error\":\"That login ID is already taken. Choose a unique login ID.\"}";
    }
    std::string dbFile = "user_" + sanitizeId(user) + ".db";
    std::string salt = generateToken().substr(0, 16);
    std::string hash = simpleHash(pass, salt);
    authDb.exec(
      "INSERT INTO users (username, display_name, shop_name, auth_provider, password_hash, salt, role, db_file) VALUES ("
      + Database::jsonQuote(user) + "," + Database::jsonQuote(disp) + "," + Database::jsonQuote(shop)
      + ",'local','" + hash + "','" + salt + "','user'," + Database::jsonQuote(dbFile) + ");"
    );
    initUserDb(dbFile);
    std::string tok = generateToken();
    std::string idJson = authDb.queryJsonArray("SELECT id FROM users WHERE username = ?", { user });
    std::string uid = idJson.substr(idJson.find("\"id\":") + 5);
    uid = uid.substr(0, uid.find_first_of(",}"));
    authDb.exec("INSERT INTO sessions (token, user_id, expires_at) VALUES ('" + tok + "', " + uid + ", datetime('now', '+30 days'));");
    outCookie = "ledger_token=" + tok + "; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly";
    return "{\"ok\":true,\"token\":" + Database::jsonQuote(tok) + ",\"user\":{\"username\":" + Database::jsonQuote(user)
           + ",\"display_name\":" + Database::jsonQuote(disp) + ",\"shop_name\":" + Database::jsonQuote(shop)
           + ",\"role\":\"user\",\"db_file\":" + Database::jsonQuote(dbFile) + "}}";
  }

  // Resolve session -> isolated user DB
  if (token.empty()) {
    outCode = 401;
    return "{\"ok\":false,\"error\":\"Authentication required.\"}";
  }
  std::string sess = authDb.queryJsonArray(
    "SELECT u.id, u.username, u.display_name, u.shop_name, u.role, u.db_file "
    "FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?",
    { token }
  );
  if (sess == "[]") {
    outCode = 401;
    return "{\"ok\":false,\"error\":\"Session expired.\"}";
  }
  std::string userDbFile = extractJsonString(sess, "db_file");
  std::string userDbPath = g_usersDbDir + "/" + userDbFile;

  if (method == "POST" && path == "/api/ai/chat") {
    std::string msg = extractJsonString(body, "message");
    std::string key = extractJsonString(body, "api_key");
    return runPythonAiBridge(userDbPath, msg, key);
  }

  if (method == "GET" && path == "/api/admin/users") {
    if (extractJsonString(sess, "role") != "admin") {
      outCode = 403;
      return "{\"ok\":false,\"error\":\"Admin access required.\"}";
    }
    return "{\"ok\":true,\"users\":" + authDb.queryJsonArray(
      "SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users ORDER BY id ASC"
    ) + "}";
  }

  if (method == "GET" && path == "/api/products") {
    Database udb(userDbPath);
    return "{\"ok\":true,\"products\":" + udb.queryJsonArray(
      "SELECT p.*, img.data_uri AS image_data_uri FROM products p LEFT JOIN product_images img ON img.id = p.image_id WHERE p.is_deleted = 0 ORDER BY p.name ASC"
    ) + "}";
  }

  outCode = 404;
  return "{\"ok\":false,\"error\":\"Endpoint handled by full host server or not implemented in standalone C++ build: " + path + "\"}";
}

int main(int argc, char* argv[]) {
  int port = 8080;
  for (int i = 1; i < argc; ++i) {
    std::string a = argv[i];
    if (a == "--port" && i + 1 < argc) port = std::atoi(argv[++i]);
    if (a == "--root" && i + 1 < argc) g_rootDir = argv[++i];
  }
  g_publicDir = g_rootDir + "/public";
  g_authDbPath = g_rootDir + "/data/auth.db";
  g_usersDbDir = g_rootDir + "/data/users";

  initAuthDb();

  WSADATA wsa;
  if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
    std::cerr << "WSAStartup failed\n";
    return 1;
  }

  SOCKET listenSock = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
  if (listenSock == INVALID_SOCKET) {
    std::cerr << "socket() failed\n";
    return 1;
  }
  int opt = 1;
  setsockopt(listenSock, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_port = htons(static_cast<u_short>(port));
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

  if (bind(listenSock, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) == SOCKET_ERROR ||
      listen(listenSock, 32) == SOCKET_ERROR) {
    std::cerr << "Failed to bind port " << port << "\n";
    closesocket(listenSock);
    WSACleanup();
    return 1;
  }

  std::cout << "=====================================================\n"
            << "  OFFLINE BUSINESS LEDGER — C++ Backend Ready\n"
            << "  URL     : http://127.0.0.1:" << port << "/\n"
            << "  Auth DB : " << g_authDbPath << "\n"
            << "  User DBs: " << g_usersDbDir << "/\n"
            << "  Admin ID: Darkness\n"
            << "  SQLite  : " << SqliteDll::instance().libversion() << "\n"
            << "=====================================================\n";

  while (true) {
    SOCKET client = accept(listenSock, nullptr, nullptr);
    if (client == INVALID_SOCKET) continue;
    std::string raw;
    char buf[8192];
    int headerEnd = -1;
    while (headerEnd < 0) {
      int n = recv(client, buf, sizeof(buf), 0);
      if (n <= 0) break;
      raw.append(buf, n);
      size_t pos = raw.find("\r\n\r\n");
      if (pos != std::string::npos) headerEnd = static_cast<int>(pos);
      if (raw.size() > 131072) break;
    }
    if (headerEnd < 0) { closesocket(client); continue; }
    std::string headers = raw.substr(0, headerEnd);
    std::istringstream hss(headers);
    std::string method, target, ver;
    hss >> method >> target >> ver;
    std::string path = target;
    size_t q = path.find('?');
    if (q != std::string::npos) path = path.substr(0, q);

    int contentLen = 0;
    std::string token, line;
    std::getline(hss, line);
    while (std::getline(hss, line)) {
      if (!line.empty() && line.back() == '\r') line.pop_back();
      size_t c = line.find(':');
      if (c == std::string::npos) continue;
      std::string k = line.substr(0, c);
      std::string v = line.substr(c + 1);
      while (!v.empty() && v[0] == ' ') v.erase(v.begin());
      std::transform(k.begin(), k.end(), k.begin(), ::tolower);
      if (k == "content-length") contentLen = std::atoi(v.c_str());
      if (k == "x-ledger-token") token = v;
    }

    std::string body = raw.substr(headerEnd + 4);
    while (static_cast<int>(body.size()) < contentLen) {
      int n = recv(client, buf, sizeof(buf), 0);
      if (n <= 0) break;
      body.append(buf, n);
    }

    if (path.rfind("/api/", 0) == 0) {
      int code = 200;
      std::string cookie;
      std::string resp = handleApiRequest(method, path, body, token, code, cookie);
      sendHttp(client, code, code == 200 ? "OK" : (code == 401 ? "Unauthorized" : (code == 409 ? "Conflict" : "Error")),
               "application/json; charset=utf-8", resp, cookie);
    } else {
      if (path == "/" || path.empty()) path = "/index.html";
      if (path.find("..") != std::string::npos) {
        sendHttp(client, 403, "Forbidden", "text/plain", "Forbidden");
      } else {
        std::string fileBody = readFileBytes(g_publicDir + path);
        if (fileBody.empty()) sendHttp(client, 404, "Not Found", "text/plain", "Not Found");
        else sendHttp(client, 200, "OK", mimeForPath(path), fileBody);
      }
    }
    closesocket(client);
  }
  closesocket(listenSock);
  WSACleanup();
  return 0;
}

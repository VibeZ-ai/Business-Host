using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace BusinessLedger {
  public class ApiResponse {
    public int StatusCode { get; set; }
    public string ContentType { get; set; }
    public string Body { get; set; }
    public string SetCookie { get; set; }
    public string DownloadFileName { get; set; }

    public static ApiResponse Json(int status, string json) {
      return new ApiResponse { StatusCode = status, ContentType = "application/json; charset=utf-8", Body = json };
    }

    public static ApiResponse Text(int status, string contentType, string body, string downloadName) {
      return new ApiResponse { StatusCode = status, ContentType = contentType, Body = body, DownloadFileName = downloadName };
    }
  }

  public class ApiHandler {
    private readonly SqliteDb _authDb;
    private readonly string _rootDir;
    private readonly string _schemaPath;
    private readonly string _usersDir;
    private readonly Dictionary<string, SqliteDb> _userDbs;
    private readonly object _lockObj = new object();
    private readonly JavaScriptSerializer _json;
    // Active per-request user DB reference (serialized under _lockObj)
    private SqliteDb _db;

    private static readonly Dictionary<string, string[]> TableCols = new Dictionary<string, string[]> {
      { "products", new[] { "id", "sku", "name", "category", "unit", "cost_price", "market_price", "store_price", "stock", "min_stock", "description", "image_id", "is_deleted", "created_at", "updated_at" } },
      { "sales", new[] { "id", "sale_date", "product_id", "quantity", "cost_price_snapshot", "regular_price_snapshot", "unit_sale_price", "is_bargain", "note", "is_deleted", "created_at", "updated_at" } },
      { "manage_adjustments", new[] { "id", "adj_date", "kind", "label", "category", "amount", "note", "is_deleted", "created_at" } },
      { "news_messages", new[] { "id", "user_id", "tag", "message", "is_pinned", "is_done", "is_deleted", "created_at" } }
    };

    public ApiHandler(string rootDir) {
      _rootDir = rootDir;
      _schemaPath = Path.Combine(rootDir, "db", "schema.sql");
      string dataDir = Path.Combine(rootDir, "data");
      _usersDir = Path.Combine(dataDir, "users");
      if (!Directory.Exists(dataDir)) Directory.CreateDirectory(dataDir);
      if (!Directory.Exists(_usersDir)) Directory.CreateDirectory(_usersDir);

      _authDb = new SqliteDb(Path.Combine(dataDir, "auth.db"));
      _userDbs = new Dictionary<string, SqliteDb>(StringComparer.OrdinalIgnoreCase);
      _json = new JavaScriptSerializer();
      _json.MaxJsonLength = 64 * 1024 * 1024;
      _json.RecursionLimit = 100;

      InitAuthDatabase();
    }

    public void Dispose() {
      lock (_lockObj) {
        foreach (var kv in _userDbs) {
          try { kv.Value.Dispose(); } catch {}
        }
        _userDbs.Clear();
        if (_authDb != null) _authDb.Dispose();
      }
    }

    private void InitAuthDatabase() {
      _authDb.ExecScript(
        "PRAGMA foreign_keys = ON;" +
        "CREATE TABLE IF NOT EXISTS users (" +
        "  id INTEGER PRIMARY KEY AUTOINCREMENT," +
        "  username TEXT NOT NULL UNIQUE COLLATE NOCASE," +
        "  display_name TEXT NOT NULL," +
        "  shop_name TEXT NOT NULL DEFAULT 'MY SHOP'," +
        "  email TEXT NOT NULL DEFAULT ''," +
        "  auth_provider TEXT NOT NULL DEFAULT 'local'," +
        "  password_hash TEXT NOT NULL," +
        "  salt TEXT NOT NULL," +
        "  role TEXT NOT NULL DEFAULT 'user'," +
        "  db_file TEXT NOT NULL UNIQUE," +
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))" +
        ");" +
        "CREATE TABLE IF NOT EXISTS sessions (" +
        "  token TEXT PRIMARY KEY," +
        "  user_id INTEGER NOT NULL," +
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))," +
        "  expires_at TEXT NOT NULL," +
        "  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE" +
        ");" +
        "CREATE TABLE IF NOT EXISTS app_config (" +
        "  key TEXT PRIMARY KEY," +
        "  value TEXT NOT NULL" +
        ");"
      );

      // Seed required Admin login: ID "Darkness", Password "Password"
      var admin = _authDb.QueryOne("SELECT id, db_file FROM users WHERE username = 'Darkness'");
      if (admin == null) {
        string salt = CryptoUtil.GenerateSalt();
        string hash = CryptoUtil.HashPassword("Password", salt);
        string dbFile = "user_darkness.db";
        _authDb.Insert(
          "INSERT INTO users (username, display_name, shop_name, email, auth_provider, password_hash, salt, role, db_file) " +
          "VALUES ('Darkness', 'Darkness', 'DARKNESS RETAIL', '', 'local', ?, ?, 'admin', ?)",
          hash, salt, dbFile
        );
        // Seed demo workspace inside Darkness's isolated DB only
        var db = OpenOrGetUserDb(dbFile, true);
        EnsureDefaultSettingsOn(db, "DARKNESS RETAIL");
      }
    }

    private string SanitizeDbName(string raw) {
      StringBuilder sb = new StringBuilder();
      foreach (char c in (raw ?? "")) {
        if (char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
        else if (c == '_' || c == '-') sb.Append('_');
      }
      string cleaned = sb.Length > 0 ? sb.ToString() : "user";
      if (cleaned.Length > 36) cleaned = cleaned.Substring(0, 36);
      return "user_" + cleaned + ".db";
    }

    private SqliteDb OpenOrGetUserDb(string dbFile, bool seedIfNew) {
      SqliteDb db;
      if (_userDbs.TryGetValue(dbFile, out db)) return db;

      string fullPath = Path.Combine(_usersDir, dbFile);
      bool existed = File.Exists(fullPath);
      db = new SqliteDb(fullPath);
      if (File.Exists(_schemaPath)) {
        string schema = File.ReadAllText(_schemaPath, Encoding.UTF8);
        db.ExecScript(schema);
      }
      _userDbs[dbFile] = db;

      var prev = _db;
      _db = db;
      try {
        EnsureDefaultSettings();
        if (seedIfNew && !existed) {
          long cnt = ToLong(_db.Scalar("SELECT COUNT(*) FROM products"), 0);
          if (cnt == 0) {
            SeedDemoData();
            SetSetting("initialized", "1");
          }
        }
      } finally {
        _db = prev;
      }
      return db;
    }

    private void EnsureDefaultSettingsOn(SqliteDb db, string shopName) {
      var prev = _db;
      _db = db;
      try {
        EnsureDefaultSettings();
        SetSetting("shop_name", shopName);
      } finally {
        _db = prev;
      }
    }

    private void EnsureDefaultSettings() {
      var defaults = new Dictionary<string, string> {
        { "theme", "ledger-acid" },
        { "accent", "#d7f232" },
        { "currency", "₹" },
        { "shop_name", "MY SHOP" },
        { "show_grid", "1" },
        { "density", "comfortable" },
        { "ticker_dir", "ltr" },
        { "ticker_speed", "slow" },
        { "ticker_enabled", "1" },
        { "allow_negative_stock", "0" },
        { "gemini_api_key", "" },
        { "default_news", "Welcome to your private workspace! Only your account can access this database." }
      };
      foreach (var kv in defaults) {
        _db.Execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", kv.Key, kv.Value);
      }
    }

    private string GetSetting(string key, string fallback) {
      object v = _db.Scalar("SELECT value FROM settings WHERE key = ?", key);
      return v == null ? fallback : Convert.ToString(v, CultureInfo.InvariantCulture);
    }

    private void SetSetting(string key, string value) {
      _db.Execute(
        "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now')) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
        key, value ?? ""
      );
    }

    private Dictionary<string, string> GetAllSettings() {
      var map = new Dictionary<string, string>();
      var rows = _db.Query("SELECT key, value FROM settings");
      foreach (var r in rows) map[AsStr(r["key"])] = AsStr(r["value"]);
      return map;
    }

    private string BuildProductThumbSvg(string code, string bg, string accent, string ink) {
      string svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>"
        + "<rect width='120' height='120' fill='" + bg + "'/>"
        + "<rect x='6' y='6' width='108' height='108' fill='none' stroke='" + ink + "' stroke-width='2' stroke-opacity='0.28'/>"
        + "<rect x='14' y='14' width='36' height='16' fill='" + accent + "'/>"
        + "<text x='32' y='26' text-anchor='middle' font-family='monospace' font-size='9' font-weight='700' fill='#181917'>SKU</text>"
        + "<text x='60' y='71' text-anchor='middle' font-family='monospace' font-size='30' font-weight='700' letter-spacing='1' fill='" + ink + "'>" + code + "</text>"
        + "<rect x='14' y='98' width='92' height='4' fill='" + accent + "'/>"
        + "</svg>";
      return "data:image/svg+xml;base64," + Convert.ToBase64String(Encoding.UTF8.GetBytes(svg));
    }

    private void SeedDemoData() {
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        var items = new object[][] {
          new object[] { "GRC-101", "Basmati Rice 5kg", "Grocery", "bag", 420.0, 560.0, 520.0, 28, 8, "Aged long-grain pack, Shelf A1", "RICE", "#e8e9e3", "#d7f232", "#1e201d" },
          new object[] { "OIL-204", "Sunflower Oil 1L", "Cooking", "bottle", 128.0, 175.0, 160.0, 42, 10, "Refined cooking oil", "OIL", "#1f211d", "#d7f232", "#f3f2ea" },
          new object[] { "TEA-308", "Assam Gold Tea 500g", "Beverage", "pack", 195.0, 270.0, 250.0, 16, 6, "CTC leaf blend, Shelf B2", "TEA", "#d9dfd5", "#d7f232", "#1b241b" },
          new object[] { "SUG-115", "Crystal Sugar 1kg", "Grocery", "pack", 39.0, 52.0, 48.0, 54, 15, "Fine white sugar", "SGR", "#f2f1e8", "#c8e32b", "#1d1f1c" },
          new object[] { "COF-412", "Roast Coffee Jar 200g", "Beverage", "jar", 265.0, 380.0, 345.0, 4, 6, "Reorder soon", "COF", "#2b2926", "#f59e0b", "#f4f1ea" },
          new object[] { "SOP-502", "Herbal Bath Soap 4pk", "Care", "pack", 92.0, 140.0, 128.0, 22, 8, "Neem & aloe pack", "SOP", "#cdd7df", "#d7f232", "#182128" },
          new object[] { "FLR-109", "Whole Wheat Atta 10kg", "Grocery", "bag", 340.0, 440.0, 410.0, 14, 5, "Chakki fresh flour", "ATTA", "#e6e0d2", "#d7f232", "#26231e" },
          new object[] { "BIS-607", "Butter Cookies Box", "Snacks", "box", 68.0, 100.0, 90.0, 31, 10, "Counter display tin", "BKS", "#343732", "#d7f232", "#f2f1e8" },
          new object[] { "DET-520", "Detergent Powder 2kg", "Home", "pack", 165.0, 235.0, 215.0, 3, 6, "Low stock alert", "DET", "#d3d9e2", "#38bdf8", "#17202b" },
          new object[] { "HNY-418", "Wild Forest Honey 500g", "Wellness", "jar", 220.0, 340.0, 305.0, 11, 4, "Raw glass jar", "HNY", "#f0e8d4", "#eab308", "#231f16" }
        };

        var pids = new List<long>();
        var costs = new List<double>();
        var stores = new List<double>();

        for (int i = 0; i < items.Length; i++) {
          var it = items[i];
          string dataUri = BuildProductThumbSvg((string)it[10], (string)it[11], (string)it[12], (string)it[13]);
          long imgId = _db.Insert("INSERT INTO product_images (data_uri, mime_type) VALUES (?, 'image/svg+xml')", dataUri);
          long pid = _db.Insert(
            "INSERT INTO products (sku, name, category, unit, cost_price, market_price, store_price, stock, min_stock, description, image_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            it[0], it[1], it[2], it[3], it[4], it[5], it[6], it[7], it[8], it[9], imgId
          );
          pids.Add(pid);
          costs.Add((double)it[4]);
          stores.Add((double)it[6]);
        }

        DateTime today = DateTime.Today;
        DateTime thisMonthStart = new DateTime(today.Year, today.Month, 1);
        DateTime lastMonthStart = thisMonthStart.AddMonths(-1);
        int daysInLastMonth = DateTime.DaysInMonth(lastMonthStart.Year, lastMonthStart.Month);

        Random rng = new Random(4207);
        for (int d = 0; d < daysInLastMonth; d++) {
          string ds = lastMonthStart.AddDays(d).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
          int entries = 2 + rng.Next(0, 3);
          for (int e = 0; e < entries; e++) {
            int idx = rng.Next(0, pids.Count);
            int qty = 1 + rng.Next(0, 4);
            _db.Insert(
              "INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, ?, ?, ?, ?, 0, '')",
              ds, pids[idx], qty, costs[idx], stores[idx], stores[idx]
            );
          }
        }
        for (int d = 0; d < today.Day - 1; d++) {
          string ds = thisMonthStart.AddDays(d).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
          int entries = 3 + rng.Next(0, 3);
          for (int e = 0; e < entries; e++) {
            int idx = rng.Next(0, pids.Count);
            int qty = 1 + rng.Next(0, 5);
            _db.Insert(
              "INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, ?, ?, ?, ?, 0, '')",
              ds, pids[idx], qty, costs[idx], stores[idx], stores[idx]
            );
          }
        }

        string todayStr = today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        _db.Insert("INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, 4, ?, ?, ?, 0, '')", todayStr, pids[0], costs[0], stores[0], stores[0]);
        _db.Insert("INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, 7, ?, ?, ?, 0, '')", todayStr, pids[1], costs[1], stores[1], stores[1]);
        _db.Insert("INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, 2, ?, ?, ?, 1, 'Loyal buyer discount')", todayStr, pids[2], costs[2], stores[2], 225.0);
        _db.Insert("INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, 9, ?, ?, ?, 0, '')", todayStr, pids[3], costs[3], stores[3], stores[3]);
        _db.Insert("INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, 3, ?, ?, ?, 0, '')", todayStr, pids[7], costs[7], stores[7], stores[7]);

        _db.Insert("INSERT INTO manage_adjustments (adj_date, kind, label, category, amount, note) VALUES (?, 'add', 'Delivery fee', 'Extra Income', 120, 'Home delivery')", todayStr);
        _db.Insert("INSERT INTO manage_adjustments (adj_date, kind, label, category, amount, note) VALUES (?, 'sub', 'Local transport', 'Expense', 85, 'Morning restock')", todayStr);

        _db.Insert("INSERT INTO news_messages (user_id, tag, message, is_pinned, is_done) VALUES (NULL, 'QUEUE', 'Reorder Roast Coffee Jar (4 left) and Detergent Powder (3 left) before weekend rush', 1, 0)");
        _db.Insert("INSERT INTO news_messages (user_id, tag, message, is_pinned, is_done) VALUES (NULL, 'REMINDER', 'Monthly supplier settlement due Friday at 17:00', 1, 0)");

        _db.ExecScript("COMMIT;");
      } catch {
        _db.ExecScript("ROLLBACK;");
        throw;
      }
    }

    public ApiResponse Handle(string method, string path, Dictionary<string, string> query, string body, string authToken) {
      lock (_lockObj) {
        try {
          Dictionary<string, object> req = ParseJsonObj(body);

          if (method == "GET" && path == "/api/health") {
            return OkJson(new Dictionary<string, object> {
              { "ok", true },
              { "engine", "SQLite (Multi-Tenant Isolated DBs)" },
              { "cppBackendReady", File.Exists(Path.Combine(_rootDir, "backend", "cpp", "server.cpp")) },
              { "aiScriptReady", File.Exists(Path.Combine(_rootDir, "ai", "ai_assistant.py")) },
              { "version", SqliteDb.LibVersion() },
              { "time", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) }
            });
          }

          // ---- PUBLIC AUTH ENDPOINTS ----
          if (method == "POST" && path == "/api/auth/signup") return HandleSignup(req);
          if (method == "POST" && path == "/api/auth/login") return HandleLogin(req);
          if (method == "POST" && path == "/api/auth/google") return HandleGoogleLogin(req);
          if (method == "POST" && path == "/api/auth/logout") {
            if (!string.IsNullOrEmpty(authToken)) {
              _authDb.Execute("DELETE FROM sessions WHERE token = ?", authToken);
            }
            var resp = OkJson(new Dictionary<string, object> { { "ok", true } });
            resp.SetCookie = "ledger_token=; Path=/; Max-Age=0; SameSite=Lax";
            return resp;
          }

          // Optional Google OAuth Client ID config (public read)
          if (method == "GET" && path == "/api/config/public") {
            object gcid = _authDb.Scalar("SELECT value FROM app_config WHERE key = 'google_client_id'");
            return OkJson(new Dictionary<string, object> {
              { "ok", true },
              { "google_client_id", gcid == null ? "" : AsStr(gcid) }
            });
          }

          // ---- RESOLVE AUTHENTICATED USER & ISOLATED DB ----
          Dictionary<string, object> user = GetSessionUser(authToken);

          if (method == "GET" && path == "/api/bootstrap") {
            if (user == null) {
              object gcid = _authDb.Scalar("SELECT value FROM app_config WHERE key = 'google_client_id'");
              return OkJson(new Dictionary<string, object> {
                { "ok", true },
                { "authenticated", false },
                { "engine", "SQLite" },
                { "sqliteVersion", SqliteDb.LibVersion() },
                { "user", null },
                { "google_client_id", gcid == null ? "" : AsStr(gcid) },
                { "today", TodayStr() }
              });
            }
            string dbFile = AsStr(user["db_file"]);
            _db = OpenOrGetUserDb(dbFile, AsStr(user["role"]) == "admin");
            string date = ValidateDate(GetQ(query, "date", TodayStr()));
            return OkJson(BuildBootstrap(date, user, dbFile));
          }

          // All data endpoints REQUIRE authentication!
          if (user == null) {
            return ErrJson(401, "Please sign in to access your private database.");
          }

          string activeDbFile = AsStr(user["db_file"]);
          _db = OpenOrGetUserDb(activeDbFile, AsStr(user["role"]) == "admin");

          if (method == "PUT" && path == "/api/auth/profile") {
            string displayName = AsStr(GetVal(req, "display_name")).Trim();
            string shopName = AsStr(GetVal(req, "shop_name")).Trim();
            if (displayName.Length == 0) displayName = AsStr(user["display_name"]);
            if (shopName.Length == 0) shopName = AsStr(user["shop_name"]);
            _authDb.Execute("UPDATE users SET display_name = ?, shop_name = ? WHERE id = ?", displayName, shopName, user["id"]);
            SetSetting("shop_name", shopName);
            var updated = _authDb.QueryOne("SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users WHERE id = ?", user["id"]);
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "user", updated }, { "settings", GetAllSettings() } });
          }

          if (method == "GET" && path == "/api/admin/users") {
            if (AsStr(user["role"]) != "admin") return ErrJson(403, "Admin access required.");
            var allUsers = _authDb.Query("SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users ORDER BY id ASC");
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "users", allUsers } });
          }

          if (method == "PUT" && path == "/api/config/google") {
            string clientId = AsStr(GetVal(req, "google_client_id")).Trim();
            _authDb.Execute(
              "INSERT INTO app_config (key, value) VALUES ('google_client_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
              clientId
            );
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "google_client_id", clientId } });
          }

          if (method == "GET" && path == "/api/summary") {
            string date = ValidateDate(GetQ(query, "date", TodayStr()));
            int days = (int)ClampLong(ToLong(GetQ(query, "days", "60"), 60), 7, 365);
            return OkJson(BuildSummary(date, days));
          }

          // ---- AI CHATBOT & COMMAND ENGINE ----
          if (method == "POST" && path == "/api/ai/chat") {
            return HandleAiChat(req, user, activeDbFile);
          }

          // ---- PRODUCTS ----
          if (method == "POST" && path == "/api/products") return CreateProduct(req);
          if (path.StartsWith("/api/products/", StringComparison.Ordinal)) {
            string rest = path.Substring("/api/products/".Length);
            if (method == "POST" && rest.EndsWith("/stock", StringComparison.Ordinal)) {
              long pid = ToLong(rest.Substring(0, rest.Length - "/stock".Length), 0);
              return AdjustProductStock(pid, req);
            }
            long id = ToLong(rest, 0);
            if (id <= 0) return ErrJson(400, "Invalid product id.");
            if (method == "PUT") return UpdateProduct(id, req);
            if (method == "DELETE") return DeleteProduct(id);
          }

          // ---- SALES ----
          if (method == "POST" && path == "/api/sales") return CreateSale(req);
          if (path.StartsWith("/api/sales/", StringComparison.Ordinal)) {
            string rest = path.Substring("/api/sales/".Length);
            if (method == "POST" && rest.EndsWith("/qty", StringComparison.Ordinal)) {
              long sid = ToLong(rest.Substring(0, rest.Length - "/qty".Length), 0);
              return AdjustSaleQty(sid, req);
            }
            long id = ToLong(rest, 0);
            if (id <= 0) return ErrJson(400, "Invalid sale id.");
            if (method == "PUT") return UpdateSale(id, req);
            if (method == "DELETE") return DeleteSale(id);
          }

          // ---- MANAGE ----
          if (method == "POST" && path == "/api/manage") return CreateAdjustment(req);
          if (path.StartsWith("/api/manage/", StringComparison.Ordinal)) {
            long id = ToLong(path.Substring("/api/manage/".Length), 0);
            if (id <= 0) return ErrJson(400, "Invalid adjustment id.");
            if (method == "PUT") return UpdateAdjustment(id, req);
            if (method == "DELETE") return DeleteAdjustment(id);
          }

          // ---- NEWS ----
          if (method == "POST" && path == "/api/news") return CreateNews(req, user);
          if (path.StartsWith("/api/news/", StringComparison.Ordinal)) {
            long id = ToLong(path.Substring("/api/news/".Length), 0);
            if (id <= 0) return ErrJson(400, "Invalid news id.");
            if (method == "PUT") return UpdateNews(id, req);
            if (method == "DELETE") return DeleteNews(id);
          }

          // ---- CALC HISTORY ----
          if (method == "POST" && path == "/api/calc") {
            string expr = AsStr(GetVal(req, "expression")).Trim();
            string result = AsStr(GetVal(req, "result")).Trim();
            string label = AsStr(GetVal(req, "label")).Trim();
            if (expr.Length > 0 && result.Length > 0) {
              _db.Insert("INSERT INTO calc_history (expression, result, label) VALUES (?, ?, ?)", expr, result, label);
              _db.Execute("DELETE FROM calc_history WHERE id NOT IN (SELECT id FROM calc_history ORDER BY id DESC LIMIT 40)");
            }
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "calc_history", GetCalcHistory() } });
          }
          if (method == "DELETE" && path == "/api/calc") {
            _db.Execute("DELETE FROM calc_history");
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "calc_history", new List<Dictionary<string, object>>() } });
          }

          // ---- SETTINGS ----
          if (method == "PUT" && path == "/api/settings") {
            string[] allowed = { "theme", "accent", "currency", "shop_name", "show_grid", "density", "ticker_dir", "ticker_speed", "ticker_enabled", "allow_negative_stock", "default_news", "gemini_api_key" };
            var allowedSet = new HashSet<string>(allowed, StringComparer.Ordinal);
            foreach (var kv in req) {
              if (allowedSet.Contains(kv.Key)) SetSetting(kv.Key, AsStr(kv.Value));
            }
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "settings", GetAllSettings() } });
          }

          // ---- UNDO / REDO ----
          if (method == "POST" && path == "/api/undo") return PerformUndo();
          if (method == "POST" && path == "/api/redo") return PerformRedo();

          // ---- EXPORT / IMPORT / BACKUP / RESET (strictly user's own DB!) ----
          if (method == "GET" && path == "/api/export/json") {
            return ApiResponse.Text(200, "application/json; charset=utf-8", BuildExportJson(), AsStr(user["username"]) + "-backup-" + TodayStr() + ".json");
          }
          if (method == "GET" && path == "/api/export/csv") {
            string type = GetQ(query, "type", "sales");
            if (type == "products") return ApiResponse.Text(200, "text/csv; charset=utf-8", BuildProductsCsv(), AsStr(user["username"]) + "-products-" + TodayStr() + ".csv");
            return ApiResponse.Text(200, "text/csv; charset=utf-8", BuildSalesCsv(), AsStr(user["username"]) + "-sales-" + TodayStr() + ".csv");
          }
          if (method == "POST" && path == "/api/import/json") return ImportJson(req);
          if (method == "POST" && path == "/api/backup") {
            string bName = AsStr(user["username"]) + "-" + DateTime.Now.ToString("yyyyMMdd-HHmmss", CultureInfo.InvariantCulture) + ".db";
            string bPath = Path.Combine(_rootDir, "data", "backups", bName);
            _db.BackupTo(bPath);
            return OkJson(new Dictionary<string, object> { { "ok", true }, { "file", "data/backups/" + bName } });
          }
          if (method == "POST" && path == "/api/reset") {
            string mode = AsStr(GetVal(req, "mode")).Trim().ToLowerInvariant();
            _db.ExecScript("DELETE FROM sales; DELETE FROM products; DELETE FROM product_images; DELETE FROM manage_adjustments; DELETE FROM news_messages; DELETE FROM calc_history; DELETE FROM history_log;");
            if (mode == "demo") SeedDemoData();
            SetSetting("initialized", "1");
            return OkJson(BuildBootstrap(TodayStr(), user, activeDbFile));
          }

          return ErrJson(404, "Route not found: " + method + " " + path);
        } catch (Exception ex) {
          return ErrJson(500, ex.Message);
        }
      }
    }

    // ---- AUTH HANDLERS ----
    private ApiResponse HandleSignup(Dictionary<string, object> req) {
      string username = AsStr(GetVal(req, "username")).Trim();
      string password = AsStr(GetVal(req, "password"));
      string displayName = AsStr(GetVal(req, "display_name")).Trim();
      string shopName = AsStr(GetVal(req, "shop_name")).Trim();
      string email = AsStr(GetVal(req, "email")).Trim();

      if (username.Length < 2) return ErrJson(400, "Login ID must be at least 2 characters.");
      if (password.Length < 4) return ErrJson(400, "Password must be at least 4 characters.");
      if (displayName.Length == 0) displayName = username;
      if (shopName.Length == 0) shopName = displayName + "'s Shop";

      // Strictly enforce unique login IDs (case-insensitive)
      var existing = _authDb.QueryOne("SELECT id FROM users WHERE username = ?", username);
      if (existing != null) return ErrJson(409, "That login ID is already taken. No two users can share the same login ID.");

      string dbFile = SanitizeDbName(username);
      if (_authDb.QueryOne("SELECT id FROM users WHERE db_file = ?", dbFile) != null) {
        dbFile = SanitizeDbName(username + "_" + CryptoUtil.NewToken().Substring(0, 6));
      }

      string salt = CryptoUtil.GenerateSalt();
      string hash = CryptoUtil.HashPassword(password, salt);
      long uid = _authDb.Insert(
        "INSERT INTO users (username, display_name, shop_name, email, auth_provider, password_hash, salt, role, db_file) VALUES (?, ?, ?, ?, 'local', ?, ?, 'user', ?)",
        username, displayName, shopName, email, hash, salt, dbFile
      );

      // Provision a brand-new EMPTY isolated SQLite DB for this user
      var udb = OpenOrGetUserDb(dbFile, false);
      EnsureDefaultSettingsOn(udb, shopName);

      string token = CreateSession(uid);
      var user = _authDb.QueryOne("SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users WHERE id = ?", uid);
      var resp = OkJson(new Dictionary<string, object> { { "ok", true }, { "token", token }, { "user", user } });
      resp.SetCookie = "ledger_token=" + token + "; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly";
      return resp;
    }

    private ApiResponse HandleLogin(Dictionary<string, object> req) {
      string username = AsStr(GetVal(req, "username")).Trim();
      string password = AsStr(GetVal(req, "password"));
      if (username.Length == 0 || password.Length == 0) return ErrJson(400, "Enter login ID and password.");
      var row = _authDb.QueryOne("SELECT id, username, display_name, shop_name, email, auth_provider, password_hash, salt, role, db_file, created_at FROM users WHERE username = ?", username);
      if (row == null || !CryptoUtil.VerifyPassword(password, AsStr(row["salt"]), AsStr(row["password_hash"]))) {
        return ErrJson(401, "Invalid login ID or password.");
      }
      long uid = ToLong(row["id"], 0);
      string token = CreateSession(uid);
      row.Remove("password_hash");
      row.Remove("salt");
      var resp = OkJson(new Dictionary<string, object> { { "ok", true }, { "token", token }, { "user", row } });
      resp.SetCookie = "ledger_token=" + token + "; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly";
      return resp;
    }

    private ApiResponse HandleGoogleLogin(Dictionary<string, object> req) {
      string idToken = AsStr(GetVal(req, "credential")).Trim();
      string email = AsStr(GetVal(req, "email")).Trim().ToLowerInvariant();
      string name = AsStr(GetVal(req, "name")).Trim();

      // If a Google Identity Services JWT credential is provided, decode its payload claims
      if (idToken.Length > 20 && idToken.Contains(".")) {
        try {
          string[] parts = idToken.Split('.');
          if (parts.Length >= 2) {
            string p = parts[1].Replace('-', '+').Replace('_', '/');
            while (p.Length % 4 != 0) p += "=";
            string payloadJson = Encoding.UTF8.GetString(Convert.FromBase64String(p));
            var claims = ParseJsonObj(payloadJson);
            if (claims.ContainsKey("email")) email = AsStr(claims["email"]).Trim().ToLowerInvariant();
            if (claims.ContainsKey("name")) name = AsStr(claims["name"]).Trim();
          }
        } catch {}
      }

      if (email.Length < 4 || !email.Contains("@")) {
        return ErrJson(400, "Enter a valid Google email address.");
      }
      if (name.Length == 0) name = email.Split('@')[0];

      var existing = _authDb.QueryOne("SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users WHERE email = ? OR username = ?", email, email);
      long uid;
      if (existing != null) {
        uid = ToLong(existing["id"], 0);
      } else {
        string dbFile = SanitizeDbName("g_" + email.Split('@')[0] + "_" + Math.Abs(email.GetHashCode() % 9999));
        string salt = CryptoUtil.GenerateSalt();
        string hash = CryptoUtil.HashPassword(CryptoUtil.NewToken(), salt);
        uid = _authDb.Insert(
          "INSERT INTO users (username, display_name, shop_name, email, auth_provider, password_hash, salt, role, db_file) VALUES (?, ?, ?, ?, 'google', ?, ?, 'user', ?)",
          email, name, name + "'s Shop", email, hash, salt, dbFile
        );
        var udb = OpenOrGetUserDb(dbFile, false);
        EnsureDefaultSettingsOn(udb, name + "'s Shop");
        existing = _authDb.QueryOne("SELECT id, username, display_name, shop_name, email, auth_provider, role, db_file, created_at FROM users WHERE id = ?", uid);
      }

      string token = CreateSession(uid);
      var resp = OkJson(new Dictionary<string, object> { { "ok", true }, { "token", token }, { "user", existing } });
      resp.SetCookie = "ledger_token=" + token + "; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly";
      return resp;
    }

    private string CreateSession(long userId) {
      string token = CryptoUtil.NewToken();
      string expires = DateTime.UtcNow.AddDays(30).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
      _authDb.Insert("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", token, userId, expires);
      return token;
    }

    private Dictionary<string, object> GetSessionUser(string token) {
      if (string.IsNullOrEmpty(token)) return null;
      return _authDb.QueryOne(
        "SELECT u.id, u.username, u.display_name, u.shop_name, u.email, u.auth_provider, u.role, u.db_file, u.created_at " +
        "FROM sessions s JOIN users u ON u.id = s.user_id " +
        "WHERE s.token = ? AND s.expires_at > datetime('now')",
        token
      );
    }

    // ---- AI ASSISTANT (Python/NumPy/Pandas/MATLAB bridge + built-in command engine) ----
    private ApiResponse HandleAiChat(Dictionary<string, object> req, Dictionary<string, object> user, string dbFile) {
      string msg = AsStr(GetVal(req, "message")).Trim();
      string apiKey = AsStr(GetVal(req, "api_key")).Trim();
      if (apiKey.Length == 0) apiKey = GetSetting("gemini_api_key", "");
      if (msg.Length == 0) return ErrJson(400, "Enter a message or command.");

      string userDbPath = Path.Combine(_usersDir, dbFile);
      string pyScript = Path.Combine(_rootDir, "ai", "ai_assistant.py");

      // Attempt real Python/NumPy/Pandas/MATLAB/Gemini script first if installed
      if (File.Exists(pyScript)) {
        try {
          var psi = new ProcessStartInfo();
          psi.FileName = "python";
          psi.Arguments = "\"" + pyScript + "\" --db \"" + userDbPath + "\" --message \"" + msg.Replace("\"", "'") + "\"" + (apiKey.Length > 0 ? " --api-key \"" + apiKey.Replace("\"", "") + "\"" : "");
          psi.RedirectStandardOutput = true;
          psi.RedirectStandardError = true;
          psi.UseShellExecute = false;
          psi.CreateNoWindow = true;
          using (var proc = Process.Start(psi)) {
            string output = proc.StandardOutput.ReadToEnd();
            proc.WaitForExit(12000);
            if (proc.ExitCode == 0 && output.TrimStart().StartsWith("{")) {
              return ApiResponse.Json(200, output.Trim());
            }
          }
        } catch {}
      }

      // Built-in local NLP + statistical linear-regression forecasting + live product commands!
      bool mutated = false;
      string reply = RunBuiltInAi(msg, user, out mutated);
      var today = QueryPeriodTotals(TodayStr(), TodayStr());
      var lowStock = _db.Query("SELECT name, stock FROM products WHERE is_deleted=0 AND stock <= min_stock");
      double forecast7d = Compute7DayProfitForecast();

      return OkJson(new Dictionary<string, object> {
        { "ok", true },
        { "engine", "built-in-ai (install Python+NumPy+Pandas for Gemini/MATLAB bridge)" },
        { "matlab", "script-ready" },
        { "gemini", false },
        { "mutated", mutated },
        { "reply", reply },
        { "analytics", new Dictionary<string, object> {
          { "today_revenue", today["total_revenue"] },
          { "today_profit", today["total_profit"] },
          { "forecast_7d_profit", forecast7d },
          { "low_stock_count", lowStock.Count }
        }}
      });
    }

    private double Compute7DayProfitForecast() {
      var rows = _db.Query(
        "SELECT sale_date, COALESCE(SUM(quantity * (unit_sale_price - cost_price_snapshot)), 0) AS p " +
        "FROM sales WHERE is_deleted = 0 GROUP BY sale_date ORDER BY sale_date ASC"
      );
      if (rows.Count == 0) return 0;
      if (rows.Count == 1) return Math.Round(ToDouble(rows[0]["p"], 0) * 7, 2);
      int n = rows.Count;
      double sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
      for (int i = 0; i < n; i++) {
        double x = i, y = ToDouble(rows[i]["p"], 0);
        sumX += x; sumY += y; sumXY += x * y; sumXX += x * x;
      }
      double denom = (n * sumXX - sumX * sumX);
      double slope = denom != 0 ? (n * sumXY - sumX * sumY) / denom : 0;
      double intercept = (sumY - slope * sumX) / n;
      double total = 0;
      for (int d = 0; d < 7; d++) total += Math.Max(0, slope * (n + d) + intercept);
      return Math.Round(total, 2);
    }

    private string RunBuiltInAi(string msg, Dictionary<string, object> user, out bool mutated) {
      mutated = false;
      string trim = msg.Trim();
      string low = trim.ToLowerInvariant();
      string cur = GetSetting("currency", "₹");

      // 1) ADD PRODUCT: "add product Mango Juice cost 30 market 55 store 45 stock 20"
      Match mAdd = Regex.Match(trim, @"^(?:add|create|new)\s+product\s+(.+)$", RegexOptions.IgnoreCase);
      if (mAdd.Success) {
        string rest = mAdd.Groups[1].Value;
        double cost = ExtractNum(rest, @"cost\s+(\d+(?:\.\d+)?)", 0);
        double market = ExtractNum(rest, @"market\s+(\d+(?:\.\d+)?)", 0);
        double store = ExtractNum(rest, @"(?:store|price|sell)\s+(\d+(?:\.\d+)?)", market > 0 ? market : cost);
        long stock = (long)ExtractNum(rest, @"stock\s+(\d+)", 10);
        string name = Regex.Split(rest, @"\b(?:cost|market|store|price|sell|stock)\b", RegexOptions.IgnoreCase)[0].Trim(' ', ',', ':', '-');
        if (name.Length > 0) {
          var req = new Dictionary<string, object> {
            { "name", name }, { "cost_price", cost }, { "market_price", market },
            { "store_price", store }, { "stock", stock }, { "description", "Added via AI Assistant" }
          };
          CreateProduct(req);
          mutated = true;
          return "Done! Added **" + name + "** to your private inventory (Cost: " + cur + cost + ", Market: " + cur + market + ", Store: " + cur + store + ", Stock: " + stock + ").";
        }
      }

      // 2) REMOVE / DELETE PRODUCT: "remove product Test Pen"
      Match mDel = Regex.Match(trim, @"^(?:remove|delete)\s+product\s+(.+)$", RegexOptions.IgnoreCase);
      if (mDel.Success) {
        string target = mDel.Groups[1].Value.Trim();
        var prod = _db.QueryOne("SELECT id, name FROM products WHERE is_deleted=0 AND lower(name) LIKE ? LIMIT 1", "%" + target.ToLowerInvariant() + "%");
        if (prod != null) {
          DeleteProduct(ToLong(prod["id"], 0));
          mutated = true;
          return "Removed **" + AsStr(prod["name"]) + "** from your inventory (you can click UNDO if accidental).";
        }
        return "I couldn't find an active product matching \"" + target + "\".";
      }

      // 3) STOCK UPDATE: "add stock 10 to Rice" / "increase stock of Rice by 10" / "set stock of Sugar to 40"
      Match mStockSet = Regex.Match(trim, @"set\s+stock\s+(?:of\s+)?(.+?)\s+to\s+(\d+)", RegexOptions.IgnoreCase);
      if (mStockSet.Success) {
        string target = mStockSet.Groups[1].Value.Trim();
        long newVal = (long)ToDouble(mStockSet.Groups[2].Value, 0);
        var prod = _db.QueryOne("SELECT id, name, stock FROM products WHERE is_deleted=0 AND lower(name) LIKE ? LIMIT 1", "%" + target.ToLowerInvariant() + "%");
        if (prod != null) {
          UpdateProduct(ToLong(prod["id"], 0), new Dictionary<string, object> { { "stock", newVal } });
          mutated = true;
          return "Updated stock of **" + AsStr(prod["name"]) + "** from " + prod["stock"] + " to **" + newVal + "**.";
        }
        return "Product \"" + target + "\" not found.";
      }
      Match mStockDelta = Regex.Match(trim, @"(increase|add|decrease|reduce)\s+stock\s+(?:of\s+)?(.+?)\s+(?:by\s+)?(\d+)", RegexOptions.IgnoreCase);
      if (mStockDelta.Success) {
        string verb = mStockDelta.Groups[1].Value.ToLowerInvariant();
        string target = mStockDelta.Groups[2].Value.Trim();
        long delta = (long)ToDouble(mStockDelta.Groups[3].Value, 0);
        if (verb == "decrease" || verb == "reduce") delta = -delta;
        var prod = _db.QueryOne("SELECT id, name, stock FROM products WHERE is_deleted=0 AND lower(name) LIKE ? LIMIT 1", "%" + target.ToLowerInvariant() + "%");
        if (prod != null) {
          AdjustProductStock(ToLong(prod["id"], 0), new Dictionary<string, object> { { "delta", delta } });
          mutated = true;
          return "Stock of **" + AsStr(prod["name"]) + "** changed by " + (delta >= 0 ? "+" : "") + delta + ".";
        }
        return "Product \"" + target + "\" not found.";
      }

      // 4) PRICE UPDATE: "change price of Tea to 270"
      Match mPrice = Regex.Match(trim, @"(?:change|set|update)\s+price\s+(?:of\s+)?(.+?)\s+to\s+(\d+(?:\.\d+)?)", RegexOptions.IgnoreCase);
      if (mPrice.Success) {
        string target = mPrice.Groups[1].Value.Trim();
        double newPrice = ToDouble(mPrice.Groups[2].Value, 0);
        var prod = _db.QueryOne("SELECT id, name FROM products WHERE is_deleted=0 AND lower(name) LIKE ? LIMIT 1", "%" + target.ToLowerInvariant() + "%");
        if (prod != null) {
          UpdateProduct(ToLong(prod["id"], 0), new Dictionary<string, object> { { "store_price", newPrice } });
          mutated = true;
          return "Updated store price of **" + AsStr(prod["name"]) + "** to **" + cur + newPrice + "**.";
        }
        return "Product \"" + target + "\" not found.";
      }

      // 5) POST NEWSLETTER / TICKER: "post: Weekend 10% offer on Rice"
      Match mNews = Regex.Match(trim, @"^(?:post|pin|remind|newsletter|ticker)\s*[:\-]\s*(.+)$", RegexOptions.IgnoreCase);
      if (mNews.Success) {
        string note = mNews.Groups[1].Value.Trim();
        CreateNews(new Dictionary<string, object> { { "tag", "NEWS" }, { "message", note }, { "is_pinned", true } }, user);
        mutated = true;
        return "Pinned to your top ticker queue: \"" + note + "\"";
      }

      // 6) ANALYTICS / NEWSLETTER / FORECAST / HELP
      var td = QueryPeriodTotals(TodayStr(), TodayStr());
      var lowRows = _db.Query("SELECT name, stock FROM products WHERE is_deleted=0 AND stock <= min_stock ORDER BY stock ASC LIMIT 8");
      if (low.Contains("low stock") || low.Contains("reorder")) {
        if (lowRows.Count == 0) return "Great news! All products in your database are stocked above minimum thresholds.";
        List<string> items = new List<string>();
        foreach (var r in lowRows) items.Add(AsStr(r["name"]) + " (" + r["stock"] + " left)");
        return "Low stock items needing reorder: " + string.Join(", ", items.ToArray()) + ".";
      }
      if (low.Contains("newsletter") || low.Contains("write") || low.Contains("draft")) {
        string topName = AsStr(_db.Scalar("SELECT p.name FROM sales s JOIN products p ON p.id=s.product_id WHERE s.is_deleted=0 GROUP BY s.product_id ORDER BY SUM(s.quantity) DESC LIMIT 1"));
        if (topName.Length == 0) topName = "our featured items";
        return "Newsletter draft:\n\"" + GetSetting("shop_name", "Our Store") + " Update — " + TodayStr() + ": Today we sold " + td["total_qty"] + " units! Customer favorite: " + topName + ". Visit us early before popular items sell out!\"\nTip: Reply `post: <your text>` to put it on your top moving ticker.";
      }
      if (low.Contains("forecast") || low.Contains("predict") || low.Contains("next week") || low.Contains("trend")) {
        double f7 = Compute7DayProfitForecast();
        return "7-Day Profit Forecast (linear regression on your sales history): **" + cur + f7 + "**. Today's profit so far is " + cur + td["total_profit"] + " from " + cur + td["total_revenue"] + " in sales.";
      }
      if (low.Contains("summary") || low.Contains("today") || low.Contains("report") || low.Contains("profit") || low.Contains("sales")) {
        double f7 = Compute7DayProfitForecast();
        return "Today's Snapshot (" + TodayStr() + "):\n• Sales: " + cur + td["total_revenue"] + " (" + td["total_qty"] + " units)\n• Net Profit: " + cur + td["total_profit"] + " (" + td["margin_pct"] + "% margin)\n• Low Stock Items: " + lowRows.Count + "\n• 7-Day Profit Forecast: " + cur + f7;
      }

      return "I'm your private AI Business & Newsletter Assistant! Try commands like:\n" +
             "• `add product Mango Juice cost 30 market 55 store 45 stock 20`\n" +
             "• `remove product Mango Juice`\n" +
             "• `increase stock of Basmati Rice by 10`\n" +
             "• `set stock of Sugar to 40`\n" +
             "• `change price of Tea to 260`\n" +
             "• `post: Weekend offer on Rice!` (updates the top ticker)\n" +
             "• `summarize today` / `show low stock` / `forecast next week` / `draft newsletter`";
    }

    private static double ExtractNum(string text, string pattern, double fallback) {
      Match m = Regex.Match(text, pattern, RegexOptions.IgnoreCase);
      return m.Success ? ToDouble(m.Groups[1].Value, fallback) : fallback;
    }

    // ---- PRODUCT CRUD ----
    private object SaveImageIfProvided(string dataUri) {
      if (string.IsNullOrWhiteSpace(dataUri)) return null;
      dataUri = dataUri.Trim();
      string mime = "image/jpeg";
      if (dataUri.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) {
        int semi = dataUri.IndexOf(';');
        if (semi > 5) mime = dataUri.Substring(5, semi - 5);
      } else if (dataUri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || dataUri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) {
        mime = "url";
      } else {
        return null;
      }
      return _db.Insert("INSERT INTO product_images (data_uri, mime_type) VALUES (?, ?)", dataUri, mime);
    }

    private ApiResponse CreateProduct(Dictionary<string, object> req) {
      string name = AsStr(GetVal(req, "name")).Trim();
      if (name.Length == 0) return ErrJson(400, "Product name is required.");

      string sku = AsStr(GetVal(req, "sku")).Trim();
      if (sku.Length == 0) {
        long nextSeq = ToLong(_db.Scalar("SELECT COALESCE(MAX(id), 0) + 1 FROM products"), 1);
        string prefix = name.Length >= 3 ? name.Substring(0, 3).ToUpperInvariant() : "PRD";
        StringBuilder sb = new StringBuilder();
        foreach (char c in prefix) if (char.IsLetterOrDigit(c)) sb.Append(c);
        sku = (sb.Length > 0 ? sb.ToString() : "PRD") + "-" + (100 + nextSeq);
      }
      string category = AsStr(GetVal(req, "category")).Trim();
      if (category.Length == 0) category = "General";
      string unit = AsStr(GetVal(req, "unit")).Trim();
      if (unit.Length == 0) unit = "pcs";
      double cost = Math.Max(0, ToDouble(GetVal(req, "cost_price"), 0));
      double market = Math.Max(0, ToDouble(GetVal(req, "market_price"), 0));
      double store = Math.Max(0, ToDouble(GetVal(req, "store_price"), 0));
      long stock = Math.Max(0, ToLong(GetVal(req, "stock"), 0));
      long minStock = Math.Max(0, ToLong(GetVal(req, "min_stock"), 5));
      string desc = AsStr(GetVal(req, "description")).Trim();
      object imageId = SaveImageIfProvided(AsStr(GetVal(req, "image_data_uri")));

      if (imageId == null) {
        string code = sku.Length >= 3 ? sku.Substring(0, Math.Min(4, sku.IndexOf('-') > 0 ? sku.IndexOf('-') : 3)).ToUpperInvariant() : "PRD";
        string autoSvg = BuildProductThumbSvg(code, "#e4e5df", "#d7f232", "#1c1e1b");
        imageId = _db.Insert("INSERT INTO product_images (data_uri, mime_type) VALUES (?, 'image/svg+xml')", autoSvg);
      }

      long pid = _db.Insert(
        "INSERT INTO products (sku, name, category, unit, cost_price, market_price, store_price, stock, min_stock, description, image_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        sku, name, category, unit, cost, market, store, stock, minStock, desc, imageId
      );
      var after = _db.QueryOne("SELECT * FROM products WHERE id = ?", pid);
      RecordUndo("Add Product \"" + name + "\"", new List<Dictionary<string, object>> { MakeOp("products", null, after) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "product", GetProductWithImage(pid) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse UpdateProduct(long id, Dictionary<string, object> req) {
      var before = _db.QueryOne("SELECT * FROM products WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Product not found.");

      string name = req.ContainsKey("name") ? AsStr(req["name"]).Trim() : AsStr(before["name"]);
      if (name.Length == 0) return ErrJson(400, "Product name cannot be empty.");
      string sku = req.ContainsKey("sku") ? AsStr(req["sku"]).Trim() : AsStr(before["sku"]);
      string category = req.ContainsKey("category") ? AsStr(req["category"]).Trim() : AsStr(before["category"]);
      string unit = req.ContainsKey("unit") ? AsStr(req["unit"]).Trim() : AsStr(before["unit"]);
      double cost = req.ContainsKey("cost_price") ? Math.Max(0, ToDouble(req["cost_price"], 0)) : ToDouble(before["cost_price"], 0);
      double market = req.ContainsKey("market_price") ? Math.Max(0, ToDouble(req["market_price"], 0)) : ToDouble(before["market_price"], 0);
      double store = req.ContainsKey("store_price") ? Math.Max(0, ToDouble(req["store_price"], 0)) : ToDouble(before["store_price"], 0);
      long stock = req.ContainsKey("stock") ? Math.Max(0, ToLong(req["stock"], 0)) : ToLong(before["stock"], 0);
      long minStock = req.ContainsKey("min_stock") ? Math.Max(0, ToLong(req["min_stock"], 0)) : ToLong(before["min_stock"], 0);
      string desc = req.ContainsKey("description") ? AsStr(req["description"]).Trim() : AsStr(before["description"]);
      object imageId = before["image_id"];
      if (req.ContainsKey("image_data_uri")) {
        string uri = AsStr(req["image_data_uri"]);
        if (uri == "__CLEAR__") imageId = null;
        else {
          object saved = SaveImageIfProvided(uri);
          if (saved != null) imageId = saved;
        }
      }

      _db.Execute(
        "UPDATE products SET sku=?, name=?, category=?, unit=?, cost_price=?, market_price=?, store_price=?, stock=?, min_stock=?, description=?, image_id=?, updated_at=datetime('now') WHERE id=?",
        sku, name, category, unit, cost, market, store, stock, minStock, desc, imageId, id
      );
      var after = _db.QueryOne("SELECT * FROM products WHERE id = ?", id);
      RecordUndo("Edit Product \"" + name + "\"", new List<Dictionary<string, object>> { MakeOp("products", before, after) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "product", GetProductWithImage(id) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse AdjustProductStock(long id, Dictionary<string, object> req) {
      var before = _db.QueryOne("SELECT * FROM products WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Product not found.");
      long delta = ToLong(GetVal(req, "delta"), 0);
      if (delta == 0) return OkJson(new Dictionary<string, object> { { "ok", true }, { "product", GetProductWithImage(id) }, { "undo_state", GetUndoState() } });
      long newStock = Math.Max(0, ToLong(before["stock"], 0) + delta);
      _db.Execute("UPDATE products SET stock=?, updated_at=datetime('now') WHERE id=?", newStock, id);
      var after = _db.QueryOne("SELECT * FROM products WHERE id = ?", id);
      RecordUndo("Stock " + (delta > 0 ? "+" : "") + delta + " \"" + AsStr(before["name"]) + "\"", new List<Dictionary<string, object>> { MakeOp("products", before, after) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "product", GetProductWithImage(id) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse DeleteProduct(long id) {
      var before = _db.QueryOne("SELECT * FROM products WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Product not found.");
      _db.Execute("UPDATE products SET is_deleted=1, updated_at=datetime('now') WHERE id=?", id);
      var after = _db.QueryOne("SELECT * FROM products WHERE id = ?", id);
      RecordUndo("Delete Product \"" + AsStr(before["name"]) + "\"", new List<Dictionary<string, object>> { MakeOp("products", before, after) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "undo_state", GetUndoState() } });
    }

    // ---- SALES CRUD ----
    private ApiResponse CreateSale(Dictionary<string, object> req) {
      long pid = ToLong(GetVal(req, "product_id"), 0);
      long qty = ToLong(GetVal(req, "quantity"), 1);
      string saleDate = ValidateDate(AsStr(GetVal(req, "sale_date")));
      string note = AsStr(GetVal(req, "note")).Trim();
      if (pid <= 0) return ErrJson(400, "Select a product.");
      if (qty <= 0) return ErrJson(400, "Quantity must be at least 1.");

      var prodBefore = _db.QueryOne("SELECT * FROM products WHERE id = ? AND is_deleted = 0", pid);
      if (prodBefore == null) return ErrJson(404, "Selected product not found.");

      bool allowNeg = GetSetting("allow_negative_stock", "0") == "1" || AsBool(GetVal(req, "allow_negative"));
      long avail = ToLong(prodBefore["stock"], 0);
      if (!allowNeg && qty > avail) return ErrJson(400, "Only " + avail + " in stock for \"" + AsStr(prodBefore["name"]) + "\".");

      double costSnap = ToDouble(prodBefore["cost_price"], 0);
      double regSnap = ToDouble(prodBefore["store_price"], 0);
      double unitSale = req.ContainsKey("unit_sale_price") && req["unit_sale_price"] != null && AsStr(req["unit_sale_price"]).Trim().Length > 0
        ? Math.Max(0, ToDouble(req["unit_sale_price"], regSnap))
        : regSnap;
      bool isBargain = Math.Abs(unitSale - regSnap) > 0.005;

      var ops = new List<Dictionary<string, object>>();
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        Dictionary<string, object> existingSale = null;
        if (!isBargain && note.Length == 0) {
          existingSale = _db.QueryOne(
            "SELECT * FROM sales WHERE sale_date = ? AND product_id = ? AND is_deleted = 0 AND is_bargain = 0 AND ABS(unit_sale_price - ?) < 0.005 AND note = '' LIMIT 1",
            saleDate, pid, unitSale
          );
        }
        if (existingSale != null) {
          long newQty = ToLong(existingSale["quantity"], 0) + qty;
          _db.Execute("UPDATE sales SET quantity = ?, updated_at = datetime('now') WHERE id = ?", newQty, existingSale["id"]);
          ops.Add(MakeOp("sales", existingSale, _db.QueryOne("SELECT * FROM sales WHERE id = ?", existingSale["id"])));
        } else {
          long sid = _db.Insert(
            "INSERT INTO sales (sale_date, product_id, quantity, cost_price_snapshot, regular_price_snapshot, unit_sale_price, is_bargain, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            saleDate, pid, qty, costSnap, regSnap, unitSale, isBargain ? 1 : 0, note
          );
          ops.Add(MakeOp("sales", null, _db.QueryOne("SELECT * FROM sales WHERE id = ?", sid)));
        }
        _db.Execute("UPDATE products SET stock = ?, updated_at = datetime('now') WHERE id = ?", avail - qty, pid);
        ops.Add(MakeOp("products", prodBefore, _db.QueryOne("SELECT * FROM products WHERE id = ?", pid)));
        _db.ExecScript("COMMIT;");
      } catch {
        _db.ExecScript("ROLLBACK;");
        throw;
      }

      RecordUndo((isBargain ? "Bargain Sale " : "Add Sale ") + qty + "× \"" + AsStr(prodBefore["name"]) + "\"", ops);
      return OkJson(new Dictionary<string, object> {
        { "ok", true }, { "date", saleDate }, { "sales", GetSalesForDate(saleDate) },
        { "products", GetProducts() }, { "summary", BuildSummary(saleDate, 60) }, { "undo_state", GetUndoState() }
      });
    }

    private ApiResponse UpdateSale(long id, Dictionary<string, object> req) {
      var saleBefore = _db.QueryOne("SELECT * FROM sales WHERE id = ? AND is_deleted = 0", id);
      if (saleBefore == null) return ErrJson(404, "Sale record not found.");
      long pid = ToLong(saleBefore["product_id"], 0);
      var prodBefore = _db.QueryOne("SELECT * FROM products WHERE id = ?", pid);

      long oldQty = ToLong(saleBefore["quantity"], 1);
      long newQty = req.ContainsKey("quantity") ? Math.Max(1, ToLong(req["quantity"], oldQty)) : oldQty;
      double regSnap = ToDouble(saleBefore["regular_price_snapshot"], 0);
      double unitSale = req.ContainsKey("unit_sale_price") ? Math.Max(0, ToDouble(req["unit_sale_price"], regSnap)) : ToDouble(saleBefore["unit_sale_price"], regSnap);
      bool isBargain = Math.Abs(unitSale - regSnap) > 0.005;
      string note = req.ContainsKey("note") ? AsStr(req["note"]).Trim() : AsStr(saleBefore["note"]);

      long delta = newQty - oldQty;
      if (prodBefore != null && delta > 0 && GetSetting("allow_negative_stock", "0") != "1" && delta > ToLong(prodBefore["stock"], 0)) {
        return ErrJson(400, "Only " + ToLong(prodBefore["stock"], 0) + " more units available in stock.");
      }

      var ops = new List<Dictionary<string, object>>();
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        _db.Execute("UPDATE sales SET quantity=?, unit_sale_price=?, is_bargain=?, note=?, updated_at=datetime('now') WHERE id=?", newQty, unitSale, isBargain ? 1 : 0, note, id);
        ops.Add(MakeOp("sales", saleBefore, _db.QueryOne("SELECT * FROM sales WHERE id = ?", id)));
        if (prodBefore != null && delta != 0) {
          _db.Execute("UPDATE products SET stock=?, updated_at=datetime('now') WHERE id=?", ToLong(prodBefore["stock"], 0) - delta, pid);
          ops.Add(MakeOp("products", prodBefore, _db.QueryOne("SELECT * FROM products WHERE id = ?", pid)));
        }
        _db.ExecScript("COMMIT;");
      } catch {
        _db.ExecScript("ROLLBACK;");
        throw;
      }

      string pName = prodBefore != null ? AsStr(prodBefore["name"]) : ("#" + pid);
      RecordUndo("Edit Sale \"" + pName + "\"", ops);
      string d = AsStr(saleBefore["sale_date"]);
      return OkJson(new Dictionary<string, object> {
        { "ok", true }, { "sales", GetSalesForDate(d) }, { "products", GetProducts() },
        { "summary", BuildSummary(d, 60) }, { "undo_state", GetUndoState() }
      });
    }

    private ApiResponse AdjustSaleQty(long id, Dictionary<string, object> req) {
      var saleBefore = _db.QueryOne("SELECT * FROM sales WHERE id = ? AND is_deleted = 0", id);
      if (saleBefore == null) return ErrJson(404, "Sale record not found.");
      long delta = ToLong(GetVal(req, "delta"), 0);
      if (delta == 0) return ErrJson(400, "Delta cannot be 0.");
      long newQty = ToLong(saleBefore["quantity"], 1) + delta;
      if (newQty <= 0) return DeleteSale(id);
      return UpdateSale(id, new Dictionary<string, object> { { "quantity", newQty } });
    }

    private ApiResponse DeleteSale(long id) {
      var saleBefore = _db.QueryOne("SELECT * FROM sales WHERE id = ? AND is_deleted = 0", id);
      if (saleBefore == null) return ErrJson(404, "Sale record not found.");
      long pid = ToLong(saleBefore["product_id"], 0);
      long qty = ToLong(saleBefore["quantity"], 0);
      var prodBefore = _db.QueryOne("SELECT * FROM products WHERE id = ?", pid);
      var ops = new List<Dictionary<string, object>>();

      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        _db.Execute("UPDATE sales SET is_deleted=1, updated_at=datetime('now') WHERE id=?", id);
        ops.Add(MakeOp("sales", saleBefore, _db.QueryOne("SELECT * FROM sales WHERE id = ?", id)));
        if (prodBefore != null && qty > 0) {
          _db.Execute("UPDATE products SET stock=?, updated_at=datetime('now') WHERE id=?", ToLong(prodBefore["stock"], 0) + qty, pid);
          ops.Add(MakeOp("products", prodBefore, _db.QueryOne("SELECT * FROM products WHERE id = ?", pid)));
        }
        _db.ExecScript("COMMIT;");
      } catch {
        _db.ExecScript("ROLLBACK;");
        throw;
      }

      string pName = prodBefore != null ? AsStr(prodBefore["name"]) : ("#" + pid);
      RecordUndo("Delete Sale \"" + pName + "\"", ops);
      string d = AsStr(saleBefore["sale_date"]);
      return OkJson(new Dictionary<string, object> {
        { "ok", true }, { "sales", GetSalesForDate(d) }, { "products", GetProducts() },
        { "summary", BuildSummary(d, 60) }, { "undo_state", GetUndoState() }
      });
    }

    // ---- MANAGE ADJUSTMENTS ----
    private ApiResponse CreateAdjustment(Dictionary<string, object> req) {
      string adjDate = ValidateDate(AsStr(GetVal(req, "adj_date")));
      string kind = AsStr(GetVal(req, "kind")).Trim().ToLowerInvariant() == "sub" ? "sub" : "add";
      string label = AsStr(GetVal(req, "label")).Trim();
      if (label.Length == 0) label = kind == "add" ? "Manual Addition" : "Manual Deduction";
      string category = AsStr(GetVal(req, "category")).Trim();
      if (category.Length == 0) category = kind == "add" ? "Adjustment +" : "Expense -";
      double amount = Math.Max(0, ToDouble(GetVal(req, "amount"), 0));
      if (amount <= 0) return ErrJson(400, "Amount must be greater than 0.");
      string note = AsStr(GetVal(req, "note")).Trim();

      long id = _db.Insert("INSERT INTO manage_adjustments (adj_date, kind, label, category, amount, note) VALUES (?, ?, ?, ?, ?, ?)", adjDate, kind, label, category, amount, note);
      RecordUndo((kind == "add" ? "Add +" : "Deduct -") + amount + " (" + label + ")", new List<Dictionary<string, object>> { MakeOp("manage_adjustments", null, _db.QueryOne("SELECT * FROM manage_adjustments WHERE id = ?", id)) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "adjustments", GetAdjustmentsForDate(adjDate) }, { "summary", BuildSummary(adjDate, 60) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse UpdateAdjustment(long id, Dictionary<string, object> req) {
      var before = _db.QueryOne("SELECT * FROM manage_adjustments WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Adjustment not found.");
      string kind = req.ContainsKey("kind") ? (AsStr(req["kind"]).ToLowerInvariant() == "sub" ? "sub" : "add") : AsStr(before["kind"]);
      string label = req.ContainsKey("label") ? AsStr(req["label"]).Trim() : AsStr(before["label"]);
      string category = req.ContainsKey("category") ? AsStr(req["category"]).Trim() : AsStr(before["category"]);
      double amount = req.ContainsKey("amount") ? Math.Max(0, ToDouble(req["amount"], 0)) : ToDouble(before["amount"], 0);
      string note = req.ContainsKey("note") ? AsStr(req["note"]).Trim() : AsStr(before["note"]);
      _db.Execute("UPDATE manage_adjustments SET kind=?, label=?, category=?, amount=?, note=? WHERE id=?", kind, label, category, amount, note, id);
      RecordUndo("Edit Adjustment \"" + label + "\"", new List<Dictionary<string, object>> { MakeOp("manage_adjustments", before, _db.QueryOne("SELECT * FROM manage_adjustments WHERE id = ?", id)) });
      string d = AsStr(before["adj_date"]);
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "adjustments", GetAdjustmentsForDate(d) }, { "summary", BuildSummary(d, 60) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse DeleteAdjustment(long id) {
      var before = _db.QueryOne("SELECT * FROM manage_adjustments WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Adjustment not found.");
      _db.Execute("UPDATE manage_adjustments SET is_deleted=1 WHERE id=?", id);
      RecordUndo("Delete Adjustment \"" + AsStr(before["label"]) + "\"", new List<Dictionary<string, object>> { MakeOp("manage_adjustments", before, _db.QueryOne("SELECT * FROM manage_adjustments WHERE id = ?", id)) });
      string d = AsStr(before["adj_date"]);
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "adjustments", GetAdjustmentsForDate(d) }, { "summary", BuildSummary(d, 60) }, { "undo_state", GetUndoState() } });
    }

    // ---- NEWS CRUD ----
    private ApiResponse CreateNews(Dictionary<string, object> req, Dictionary<string, object> user) {
      string msg = AsStr(GetVal(req, "message")).Trim();
      if (msg.Length == 0) return ErrJson(400, "Message cannot be empty.");
      string tag = AsStr(GetVal(req, "tag")).Trim().ToUpperInvariant();
      if (tag.Length == 0) tag = "NOTE";
      int pinned = req.ContainsKey("is_pinned") ? (AsBool(req["is_pinned"]) ? 1 : 0) : 1;
      object uid = user != null ? user["id"] : null;
      long id = _db.Insert("INSERT INTO news_messages (user_id, tag, message, is_pinned, is_done) VALUES (?, ?, ?, ?, 0)", uid, tag, msg, pinned);
      RecordUndo("Post Note \"" + Trunc(msg, 28) + "\"", new List<Dictionary<string, object>> { MakeOp("news_messages", null, _db.QueryOne("SELECT * FROM news_messages WHERE id = ?", id)) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "news", GetNews() }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse UpdateNews(long id, Dictionary<string, object> req) {
      var before = _db.QueryOne("SELECT * FROM news_messages WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Note not found.");
      string msg = req.ContainsKey("message") ? AsStr(req["message"]).Trim() : AsStr(before["message"]);
      if (msg.Length == 0) return ErrJson(400, "Message cannot be empty.");
      string tag = req.ContainsKey("tag") ? AsStr(req["tag"]).Trim().ToUpperInvariant() : AsStr(before["tag"]);
      int pinned = req.ContainsKey("is_pinned") ? (AsBool(req["is_pinned"]) ? 1 : 0) : (int)ToLong(before["is_pinned"], 1);
      int done = req.ContainsKey("is_done") ? (AsBool(req["is_done"]) ? 1 : 0) : (int)ToLong(before["is_done"], 0);
      _db.Execute("UPDATE news_messages SET tag=?, message=?, is_pinned=?, is_done=? WHERE id=?", tag, msg, pinned, done, id);
      RecordUndo("Update Note \"" + Trunc(msg, 24) + "\"", new List<Dictionary<string, object>> { MakeOp("news_messages", before, _db.QueryOne("SELECT * FROM news_messages WHERE id = ?", id)) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "news", GetNews() }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse DeleteNews(long id) {
      var before = _db.QueryOne("SELECT * FROM news_messages WHERE id = ? AND is_deleted = 0", id);
      if (before == null) return ErrJson(404, "Note not found.");
      _db.Execute("UPDATE news_messages SET is_deleted=1 WHERE id=?", id);
      RecordUndo("Delete Note \"" + Trunc(AsStr(before["message"]), 24) + "\"", new List<Dictionary<string, object>> { MakeOp("news_messages", before, _db.QueryOne("SELECT * FROM news_messages WHERE id = ?", id)) });
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "news", GetNews() }, { "undo_state", GetUndoState() } });
    }

    // ---- UNDO / REDO ----
    private Dictionary<string, object> MakeOp(string table, Dictionary<string, object> before, Dictionary<string, object> after) {
      return new Dictionary<string, object> { { "table", table }, { "before", before }, { "after", after } };
    }

    private void RecordUndo(string label, List<Dictionary<string, object>> ops) {
      _db.Execute("DELETE FROM history_log WHERE undone = 1");
      _db.Insert("INSERT INTO history_log (action_label, ops_json, undone) VALUES (?, ?, 0)", label, _json.Serialize(ops));
      _db.Execute("DELETE FROM history_log WHERE id NOT IN (SELECT id FROM history_log ORDER BY id DESC LIMIT 60)");
    }

    private Dictionary<string, object> GetUndoState() {
      var u = _db.QueryOne("SELECT action_label FROM history_log WHERE undone = 0 ORDER BY id DESC LIMIT 1");
      var r = _db.QueryOne("SELECT action_label FROM history_log WHERE undone = 1 ORDER BY id ASC LIMIT 1");
      return new Dictionary<string, object> {
        { "canUndo", u != null }, { "undoLabel", u != null ? AsStr(u["action_label"]) : "" },
        { "canRedo", r != null }, { "redoLabel", r != null ? AsStr(r["action_label"]) : "" }
      };
    }

    private void ApplyRowSnapshot(string table, Dictionary<string, object> row) {
      string[] cols;
      if (!TableCols.TryGetValue(table, out cols)) throw new Exception("Unknown table: " + table);
      StringBuilder cNames = new StringBuilder(), pHold = new StringBuilder();
      object[] vals = new object[cols.Length];
      for (int i = 0; i < cols.Length; i++) {
        if (i > 0) { cNames.Append(","); pHold.Append(","); }
        cNames.Append(cols[i]); pHold.Append("?");
        vals[i] = row.ContainsKey(cols[i]) ? row[cols[i]] : null;
      }
      _db.Execute("INSERT OR REPLACE INTO " + table + " (" + cNames + ") VALUES (" + pHold + ")", vals);
    }

    private ApiResponse PerformUndo() {
      var entry = _db.QueryOne("SELECT * FROM history_log WHERE undone = 0 ORDER BY id DESC LIMIT 1");
      if (entry == null) return ErrJson(400, "Nothing to undo.");
      var ops = _json.Deserialize<List<Dictionary<string, object>>>(AsStr(entry["ops_json"]));
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        for (int i = ops.Count - 1; i >= 0; i--) {
          string tbl = AsStr(ops[i]["table"]);
          var before = ops[i]["before"] as Dictionary<string, object>;
          var after = ops[i]["after"] as Dictionary<string, object>;
          if (before == null && after != null) _db.Execute("DELETE FROM " + tbl + " WHERE id = ?", ToLong(after["id"], 0));
          else if (before != null) ApplyRowSnapshot(tbl, before);
        }
        _db.Execute("UPDATE history_log SET undone = 1 WHERE id = ?", entry["id"]);
        _db.ExecScript("COMMIT;");
      } catch { _db.ExecScript("ROLLBACK;"); throw; }
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "label", AsStr(entry["action_label"]) }, { "undo_state", GetUndoState() } });
    }

    private ApiResponse PerformRedo() {
      var entry = _db.QueryOne("SELECT * FROM history_log WHERE undone = 1 ORDER BY id ASC LIMIT 1");
      if (entry == null) return ErrJson(400, "Nothing to redo.");
      var ops = _json.Deserialize<List<Dictionary<string, object>>>(AsStr(entry["ops_json"]));
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        for (int i = 0; i < ops.Count; i++) {
          string tbl = AsStr(ops[i]["table"]);
          var before = ops[i]["before"] as Dictionary<string, object>;
          var after = ops[i]["after"] as Dictionary<string, object>;
          if (after == null && before != null) _db.Execute("DELETE FROM " + tbl + " WHERE id = ?", ToLong(before["id"], 0));
          else if (after != null) ApplyRowSnapshot(tbl, after);
        }
        _db.Execute("UPDATE history_log SET undone = 0 WHERE id = ?", entry["id"]);
        _db.ExecScript("COMMIT;");
      } catch { _db.ExecScript("ROLLBACK;"); throw; }
      return OkJson(new Dictionary<string, object> { { "ok", true }, { "label", AsStr(entry["action_label"]) }, { "undo_state", GetUndoState() } });
    }

    // ---- QUERIES ----
    private Dictionary<string, object> GetProductWithImage(long id) {
      return _db.QueryOne("SELECT p.*, img.data_uri AS image_data_uri FROM products p LEFT JOIN product_images img ON img.id = p.image_id WHERE p.id = ? AND p.is_deleted = 0", id);
    }

    private List<Dictionary<string, object>> GetProducts() {
      return _db.Query("SELECT p.*, img.data_uri AS image_data_uri FROM products p LEFT JOIN product_images img ON img.id = p.image_id WHERE p.is_deleted = 0 ORDER BY p.name COLLATE NOCASE ASC, p.id ASC");
    }

    private List<Dictionary<string, object>> GetSalesForDate(string date) {
      return _db.Query(
        "SELECT s.*, p.name AS product_name, p.sku AS product_sku, p.category AS product_category, " +
        "p.unit AS product_unit, p.stock AS current_stock, p.store_price AS master_store_price, p.is_deleted AS product_deleted, " +
        "img.data_uri AS image_data_uri, " +
        "ROUND(s.quantity * s.cost_price_snapshot, 2) AS total_cost, " +
        "ROUND(s.quantity * s.regular_price_snapshot, 2) AS total_regular, " +
        "ROUND(s.quantity * s.unit_sale_price, 2) AS total_sale, " +
        "ROUND(s.quantity * (s.unit_sale_price - s.cost_price_snapshot), 2) AS total_gain, " +
        "ROUND(s.quantity * (s.regular_price_snapshot - s.unit_sale_price), 2) AS bargain_diff " +
        "FROM sales s LEFT JOIN products p ON p.id = s.product_id LEFT JOIN product_images img ON img.id = p.image_id " +
        "WHERE s.sale_date = ? AND s.is_deleted = 0 ORDER BY s.id DESC", date
      );
    }

    private List<Dictionary<string, object>> GetAdjustmentsForDate(string date) {
      return _db.Query("SELECT * FROM manage_adjustments WHERE adj_date = ? AND is_deleted = 0 ORDER BY id DESC", date);
    }

    private List<Dictionary<string, object>> GetNews() {
      return _db.Query("SELECT * FROM news_messages WHERE is_deleted = 0 ORDER BY is_pinned DESC, id DESC LIMIT 40");
    }

    private List<Dictionary<string, object>> GetCalcHistory() {
      return _db.Query("SELECT * FROM calc_history ORDER BY id DESC LIMIT 30");
    }

    private Dictionary<string, object> BuildBootstrap(string date, Dictionary<string, object> user, string dbFile) {
      object gcid = _authDb.Scalar("SELECT value FROM app_config WHERE key = 'google_client_id'");
      return new Dictionary<string, object> {
        { "ok", true },
        { "authenticated", true },
        { "engine", "SQLite (Isolated DB)" },
        { "sqliteVersion", SqliteDb.LibVersion() },
        { "dbPath", "data/users/" + dbFile },
        { "google_client_id", gcid == null ? "" : AsStr(gcid) },
        { "today", TodayStr() },
        { "date", date },
        { "user", user },
        { "settings", GetAllSettings() },
        { "products", GetProducts() },
        { "sales", GetSalesForDate(date) },
        { "adjustments", GetAdjustmentsForDate(date) },
        { "news", GetNews() },
        { "calc_history", GetCalcHistory() },
        { "summary", BuildSummary(date, 60) },
        { "undo_state", GetUndoState() }
      };
    }

    private Dictionary<string, object> QueryPeriodTotals(string fromDate, string toDate) {
      var row = _db.QueryOne(
        "SELECT COUNT(*) AS entries, COUNT(DISTINCT product_id) AS distinct_products, COALESCE(SUM(quantity), 0) AS total_qty, " +
        "COALESCE(SUM(quantity * cost_price_snapshot), 0) AS total_cost, COALESCE(SUM(quantity * regular_price_snapshot), 0) AS total_regular, " +
        "COALESCE(SUM(quantity * unit_sale_price), 0) AS total_revenue, " +
        "COALESCE(SUM(quantity * (unit_sale_price - cost_price_snapshot)), 0) AS total_profit, " +
        "COALESCE(SUM(CASE WHEN is_bargain = 1 THEN quantity * (regular_price_snapshot - unit_sale_price) ELSE 0 END), 0) AS bargain_discount, " +
        "COALESCE(SUM(CASE WHEN is_bargain = 1 THEN 1 ELSE 0 END), 0) AS bargain_count " +
        "FROM sales WHERE is_deleted = 0 AND sale_date >= ? AND sale_date <= ?", fromDate, toDate
      );
      double rev = ToDouble(row["total_revenue"], 0), profit = ToDouble(row["total_profit"], 0);
      row["margin_pct"] = rev > 0 ? Math.Round((profit / rev) * 100.0, 1) : 0.0;
      var adjRow = _db.QueryOne(
        "SELECT COALESCE(SUM(CASE WHEN kind = 'add' THEN amount ELSE 0 END), 0) AS total_add, " +
        "COALESCE(SUM(CASE WHEN kind = 'sub' THEN amount ELSE 0 END), 0) AS total_sub " +
        "FROM manage_adjustments WHERE is_deleted = 0 AND adj_date >= ? AND adj_date <= ?", fromDate, toDate
      );
      double tAdd = ToDouble(adjRow["total_add"], 0), tSub = ToDouble(adjRow["total_sub"], 0);
      row["manage_add"] = Math.Round(tAdd, 2);
      row["manage_sub"] = Math.Round(tSub, 2);
      row["adjusted_profit"] = Math.Round(profit + tAdd - tSub, 2);
      return row;
    }

    private Dictionary<string, object> BuildSummary(string date, int historyDays) {
      DateTime dt;
      if (!DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out dt)) {
        dt = DateTime.Today; date = FmtDate(dt);
      }
      DateTime tmStart = new DateTime(dt.Year, dt.Month, 1);
      int tmDays = DateTime.DaysInMonth(dt.Year, dt.Month);
      DateTime tmEnd = new DateTime(dt.Year, dt.Month, tmDays);
      DateTime lmStart = tmStart.AddMonths(-1);
      int lmDays = DateTime.DaysInMonth(lmStart.Year, lmStart.Month);
      DateTime lmEnd = new DateTime(lmStart.Year, lmStart.Month, lmDays);
      DateTime lmSame = new DateTime(lmStart.Year, lmStart.Month, Math.Min(dt.Day, lmDays));

      var todayTotals = QueryPeriodTotals(date, date);
      var tmTotals = QueryPeriodTotals(FmtDate(tmStart), FmtDate(tmEnd));
      var lmTotals = QueryPeriodTotals(FmtDate(lmStart), FmtDate(lmEnd));
      var lmMtd = QueryPeriodTotals(FmtDate(lmStart), FmtDate(lmSame));

      double tmP = ToDouble(tmTotals["total_profit"], 0), lmP = ToDouble(lmTotals["total_profit"], 0), lmMtdP = ToDouble(lmMtd["total_profit"], 0);
      double tmR = ToDouble(tmTotals["total_revenue"], 0), lmR = ToDouble(lmTotals["total_revenue"], 0);

      var comparison = new Dictionary<string, object> {
        { "this_month_label", tmStart.ToString("MMM yyyy", CultureInfo.InvariantCulture) },
        { "last_month_label", lmStart.ToString("MMM yyyy", CultureInfo.InvariantCulture) },
        { "profit_delta_full", Math.Round(tmP - lmP, 2) },
        { "profit_pct_full", lmP != 0 ? Math.Round(((tmP - lmP) / Math.Abs(lmP)) * 100.0, 1) : (tmP > 0 ? 100.0 : 0.0) },
        { "revenue_delta_full", Math.Round(tmR - lmR, 2) },
        { "revenue_pct_full", lmR != 0 ? Math.Round(((tmR - lmR) / Math.Abs(lmR)) * 100.0, 1) : (tmR > 0 ? 100.0 : 0.0) },
        { "profit_delta_mtd", Math.Round(tmP - lmMtdP, 2) },
        { "profit_pct_mtd", lmMtdP != 0 ? Math.Round(((tmP - lmMtdP) / Math.Abs(lmMtdP)) * 100.0, 1) : (tmP > 0 ? 100.0 : 0.0) },
        { "last_month_mtd_profit", Math.Round(lmMtdP, 2) },
        { "last_month_mtd_revenue", Math.Round(ToDouble(lmMtd["total_revenue"], 0), 2) }
      };

      var tmRows = _db.Query("SELECT CAST(substr(sale_date,9,2) AS INTEGER) AS d, COALESCE(SUM(quantity*unit_sale_price),0) AS rev, COALESCE(SUM(quantity*(unit_sale_price-cost_price_snapshot)),0) AS profit FROM sales WHERE is_deleted=0 AND sale_date>=? AND sale_date<=? GROUP BY d", FmtDate(tmStart), FmtDate(tmEnd));
      var lmRows = _db.Query("SELECT CAST(substr(sale_date,9,2) AS INTEGER) AS d, COALESCE(SUM(quantity*unit_sale_price),0) AS rev, COALESCE(SUM(quantity*(unit_sale_price-cost_price_snapshot)),0) AS profit FROM sales WHERE is_deleted=0 AND sale_date>=? AND sale_date<=? GROUP BY d", FmtDate(lmStart), FmtDate(lmEnd));
      var tmMap = new Dictionary<int, Dictionary<string, object>>(); foreach (var r in tmRows) tmMap[(int)ToLong(r["d"], 0)] = r;
      var lmMap = new Dictionary<int, Dictionary<string, object>>(); foreach (var r in lmRows) lmMap[(int)ToLong(r["d"], 0)] = r;

      var momSeries = new List<Dictionary<string, object>>();
      double cTmP = 0, cLmP = 0, cTmR = 0, cLmR = 0;
      for (int day = 1; day <= Math.Max(tmDays, lmDays); day++) {
        double tR = tmMap.ContainsKey(day) ? ToDouble(tmMap[day]["rev"], 0) : 0;
        double tP = tmMap.ContainsKey(day) ? ToDouble(tmMap[day]["profit"], 0) : 0;
        double lR = lmMap.ContainsKey(day) ? ToDouble(lmMap[day]["rev"], 0) : 0;
        double lP = lmMap.ContainsKey(day) ? ToDouble(lmMap[day]["profit"], 0) : 0;
        cTmR += tR; cTmP += tP; cLmR += lR; cLmP += lP;
        momSeries.Add(new Dictionary<string, object> {
          { "day", day }, { "tm_rev", Math.Round(tR, 2) }, { "tm_profit", Math.Round(tP, 2) },
          { "tm_cum_rev", Math.Round(cTmR, 2) }, { "tm_cum_profit", Math.Round(cTmP, 2) },
          { "lm_rev", Math.Round(lR, 2) }, { "lm_profit", Math.Round(lP, 2) },
          { "lm_cum_rev", Math.Round(cLmR, 2) }, { "lm_cum_profit", Math.Round(cLmP, 2) },
          { "has_tm", day <= dt.Day }
        });
      }

      return new Dictionary<string, object> {
        { "date", date }, { "today", todayTotals }, { "this_month", tmTotals }, { "last_month", lmTotals },
        { "comparison", comparison }, { "mom_series", momSeries },
        { "top_today", _db.Query("SELECT s.product_id, COALESCE(p.name,'Deleted') AS name, COALESCE(p.sku,'') AS sku, COALESCE(p.unit,'pcs') AS unit, img.data_uri AS image_data_uri, SUM(s.quantity) AS qty, ROUND(SUM(s.quantity*s.cost_price_snapshot),2) AS total_cost, ROUND(SUM(s.quantity*s.unit_sale_price),2) AS total_sale, ROUND(SUM(s.quantity*(s.unit_sale_price-s.cost_price_snapshot)),2) AS total_gain FROM sales s LEFT JOIN products p ON p.id=s.product_id LEFT JOIN product_images img ON img.id=p.image_id WHERE s.sale_date=? AND s.is_deleted=0 GROUP BY s.product_id ORDER BY qty DESC, total_sale DESC", date) },
        { "low_stock", _db.Query("SELECT id, sku, name, stock, min_stock, unit, store_price FROM products WHERE is_deleted=0 AND stock <= min_stock ORDER BY stock ASC, name ASC LIMIT 12") },
        { "inventory", _db.QueryOne("SELECT COUNT(*) AS product_count, COALESCE(SUM(stock),0) AS total_units, ROUND(COALESCE(SUM(stock*cost_price),0),2) AS stock_cost_value, ROUND(COALESCE(SUM(stock*store_price),0),2) AS stock_retail_value, COALESCE(SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END),0) AS low_stock_count FROM products WHERE is_deleted=0") },
        { "daily_ledger", _db.Query("SELECT s.sale_date AS date, COUNT(*) AS rows_count, COUNT(DISTINCT s.product_id) AS products_sold, SUM(s.quantity) AS total_qty, ROUND(SUM(s.quantity*s.cost_price_snapshot),2) AS total_cost, ROUND(SUM(s.quantity*s.unit_sale_price),2) AS total_revenue, ROUND(SUM(s.quantity*(s.unit_sale_price-s.cost_price_snapshot)),2) AS total_profit, ROUND(SUM(CASE WHEN s.is_bargain=1 THEN s.quantity*(s.regular_price_snapshot-s.unit_sale_price) ELSE 0 END),2) AS bargain_discount FROM sales s WHERE s.is_deleted=0 AND s.sale_date>=? AND s.sale_date<=? GROUP BY s.sale_date ORDER BY s.sale_date DESC", FmtDate(dt.AddDays(-historyDays + 1)), date) },
        { "bargains", _db.Query("SELECT s.id, s.sale_date, s.quantity, s.regular_price_snapshot, s.unit_sale_price, s.note, COALESCE(p.name,'Deleted') AS product_name, ROUND(s.quantity*(s.regular_price_snapshot-s.unit_sale_price),2) AS diff_total FROM sales s LEFT JOIN products p ON p.id=s.product_id WHERE s.is_deleted=0 AND s.is_bargain=1 ORDER BY s.sale_date DESC, s.id DESC LIMIT 50") }
      };
    }

    // ---- EXPORT / IMPORT ----
    private string BuildExportJson() {
      return _json.Serialize(new Dictionary<string, object> {
        { "app", "Offline Business Ledger" }, { "exported_at", NowStr() }, { "settings", GetAllSettings() },
        { "product_images", _db.Query("SELECT * FROM product_images") },
        { "products", _db.Query("SELECT * FROM products WHERE is_deleted = 0") },
        { "sales", _db.Query("SELECT * FROM sales WHERE is_deleted = 0") },
        { "manage_adjustments", _db.Query("SELECT * FROM manage_adjustments WHERE is_deleted = 0") },
        { "news_messages", _db.Query("SELECT * FROM news_messages WHERE is_deleted = 0") },
        { "calc_history", _db.Query("SELECT * FROM calc_history") }
      });
    }

    private string CsvEsc(object val) {
      string s = AsStr(val);
      return (s.Contains(",") || s.Contains("\"") || s.Contains("\n") || s.Contains("\r")) ? "\"" + s.Replace("\"", "\"\"") + "\"" : s;
    }

    private string BuildProductsCsv() {
      StringBuilder sb = new StringBuilder();
      sb.AppendLine("ID,SKU,Name,Category,Unit,CostPrice,MarketPrice,StorePrice,Stock,MinStock,Description");
      foreach (var r in _db.Query("SELECT * FROM products WHERE is_deleted = 0 ORDER BY name ASC")) {
        sb.AppendLine(string.Join(",", new[] { CsvEsc(r["id"]), CsvEsc(r["sku"]), CsvEsc(r["name"]), CsvEsc(r["category"]), CsvEsc(r["unit"]), CsvEsc(r["cost_price"]), CsvEsc(r["market_price"]), CsvEsc(r["store_price"]), CsvEsc(r["stock"]), CsvEsc(r["min_stock"]), CsvEsc(r["description"]) }));
      }
      return sb.ToString();
    }

    private string BuildSalesCsv() {
      StringBuilder sb = new StringBuilder();
      sb.AppendLine("ID,Date,Product,SKU,Quantity,CostPrice,RegularPrice,UnitSalePrice,IsBargain,TotalCost,TotalRevenue,TotalGain,Note");
      foreach (var r in _db.Query("SELECT s.*, COALESCE(p.name,'Deleted') AS product_name, COALESCE(p.sku,'') AS sku, ROUND(s.quantity*s.cost_price_snapshot,2) AS tc, ROUND(s.quantity*s.unit_sale_price,2) AS tr, ROUND(s.quantity*(s.unit_sale_price-s.cost_price_snapshot),2) AS tg FROM sales s LEFT JOIN products p ON p.id=s.product_id WHERE s.is_deleted=0 ORDER BY s.sale_date DESC, s.id DESC")) {
        sb.AppendLine(string.Join(",", new[] { CsvEsc(r["id"]), CsvEsc(r["sale_date"]), CsvEsc(r["product_name"]), CsvEsc(r["sku"]), CsvEsc(r["quantity"]), CsvEsc(r["cost_price_snapshot"]), CsvEsc(r["regular_price_snapshot"]), CsvEsc(r["unit_sale_price"]), CsvEsc(r["is_bargain"]), CsvEsc(r["tc"]), CsvEsc(r["tr"]), CsvEsc(r["tg"]), CsvEsc(r["note"]) }));
      }
      return sb.ToString();
    }

    private ApiResponse ImportJson(Dictionary<string, object> req) {
      if (!req.ContainsKey("products") || !req.ContainsKey("sales")) return ErrJson(400, "Invalid backup JSON file.");
      _db.ExecScript("BEGIN IMMEDIATE;");
      try {
        _db.ExecScript("DELETE FROM sales; DELETE FROM products; DELETE FROM product_images; DELETE FROM manage_adjustments; DELETE FROM news_messages; DELETE FROM calc_history; DELETE FROM history_log;");
        if (req.ContainsKey("product_images")) {
          var imgs = req["product_images"] as ArrayList;
          if (imgs != null) foreach (object o in imgs) { var r = o as Dictionary<string, object>; if (r != null) _db.Execute("INSERT OR REPLACE INTO product_images (id, data_uri, mime_type, created_at) VALUES (?, ?, ?, ?)", ToLong(r["id"], 0), AsStr(r["data_uri"]), AsStr(GetVal(r, "mime_type", "image/jpeg")), AsStr(GetVal(r, "created_at", NowStr()))); }
        }
        var prods = req["products"] as ArrayList; if (prods != null) foreach (object o in prods) { var r = o as Dictionary<string, object>; if (r != null) ApplyRowSnapshot("products", r); }
        var sales = req["sales"] as ArrayList; if (sales != null) foreach (object o in sales) { var r = o as Dictionary<string, object>; if (r != null) ApplyRowSnapshot("sales", r); }
        if (req.ContainsKey("manage_adjustments")) { var adjs = req["manage_adjustments"] as ArrayList; if (adjs != null) foreach (object o in adjs) { var r = o as Dictionary<string, object>; if (r != null) ApplyRowSnapshot("manage_adjustments", r); } }
        if (req.ContainsKey("news_messages")) { var news = req["news_messages"] as ArrayList; if (news != null) foreach (object o in news) { var r = o as Dictionary<string, object>; if (r != null) ApplyRowSnapshot("news_messages", r); } }
        if (req.ContainsKey("settings")) { var st = req["settings"] as Dictionary<string, object>; if (st != null) foreach (var kv in st) SetSetting(kv.Key, AsStr(kv.Value)); }
        _db.ExecScript("COMMIT;");
      } catch { _db.ExecScript("ROLLBACK;"); throw; }
      return OkJson(new Dictionary<string, object> { { "ok", true } });
    }

    // ---- HELPERS ----
    private ApiResponse OkJson(object obj) { return ApiResponse.Json(200, _json.Serialize(obj)); }
    private ApiResponse ErrJson(int status, string msg) { return ApiResponse.Json(status, _json.Serialize(new Dictionary<string, object> { { "ok", false }, { "error", msg } })); }
    private Dictionary<string, object> ParseJsonObj(string body) {
      if (string.IsNullOrWhiteSpace(body)) return new Dictionary<string, object>();
      try { var d = _json.Deserialize<Dictionary<string, object>>(body); return d ?? new Dictionary<string, object>(); } catch { return new Dictionary<string, object>(); }
    }
    private static object GetVal(Dictionary<string, object> d, string key, object fallback = null) { return (d == null || !d.ContainsKey(key) || d[key] == null) ? fallback : d[key]; }
    private static string GetQ(Dictionary<string, string> q, string key, string fallback) { string v; return (q != null && q.TryGetValue(key, out v) && !string.IsNullOrEmpty(v)) ? v : fallback; }
    private static string AsStr(object v) { return v == null ? "" : Convert.ToString(v, CultureInfo.InvariantCulture); }
    private static long ToLong(object v, long fallback) {
      if (v == null) return fallback;
      try {
        if (v is long) return (long)v; if (v is int) return (int)v;
        if (v is double) return (long)Math.Round((double)v);
        if (v is decimal) return (long)Math.Round((decimal)v);
        double d; if (double.TryParse(AsStr(v), NumberStyles.Any, CultureInfo.InvariantCulture, out d)) return (long)Math.Round(d);
        return fallback;
      } catch { return fallback; }
    }
    private static double ToDouble(object v, double fallback) {
      if (v == null) return fallback;
      try { double d; return double.TryParse(AsStr(v), NumberStyles.Any, CultureInfo.InvariantCulture, out d) ? d : fallback; } catch { return fallback; }
    }
    private static bool AsBool(object v) { if (v == null) return false; if (v is bool) return (bool)v; string s = AsStr(v).ToLowerInvariant(); return s == "1" || s == "true" || s == "yes"; }
    private static long ClampLong(long v, long min, long max) { return v < min ? min : (v > max ? max : v); }
    private static string TodayStr() { return DateTime.Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); }
    private static string NowStr() { return DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture); }
    private static string FmtDate(DateTime dt) { return dt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); }
    private static string ValidateDate(string s) {
      DateTime dt;
      if (!string.IsNullOrWhiteSpace(s) && DateTime.TryParseExact(s.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out dt)) return FmtDate(dt);
      return TodayStr();
    }
    private static string Trunc(string s, int max) { return string.IsNullOrEmpty(s) ? "" : (s.Length <= max ? s : s.Substring(0, max - 1) + "…"); }
  }
}

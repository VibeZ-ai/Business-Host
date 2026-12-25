using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace BusinessLedger {
  public class SqliteException : Exception {
    public int Code { get; private set; }
    public SqliteException(int code, string msg) : base(msg) { Code = code; }
  }

  public class SqliteDb : IDisposable {
    private const int SQLITE_OK = 0;
    private const int SQLITE_ROW = 100;
    private const int SQLITE_DONE = 101;
    private const int SQLITE_INTEGER = 1;
    private const int SQLITE_FLOAT = 2;
    private const int SQLITE_TEXT = 3;
    private const int SQLITE_BLOB = 4;
    private const int SQLITE_NULL = 5;
    private static readonly IntPtr SQLITE_TRANSIENT = new IntPtr(-1);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr sqlite3_libversion();

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_open16([MarshalAs(UnmanagedType.LPWStr)] string filename, out IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_close(IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr sqlite3_errmsg(IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_exec(IntPtr db, byte[] sqlUtf8, IntPtr callback, IntPtr arg, out IntPtr errmsg);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void sqlite3_free(IntPtr ptr);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_prepare_v2(IntPtr db, byte[] sqlUtf8, int nByte, out IntPtr stmt, IntPtr pzTail);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_step(IntPtr stmt);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_finalize(IntPtr stmt);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_bind_null(IntPtr stmt, int index);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_bind_int64(IntPtr stmt, int index, long value);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_bind_double(IntPtr stmt, int index, double value);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_bind_text(IntPtr stmt, int index, byte[] valUtf8, int nBytes, IntPtr destructor);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_column_count(IntPtr stmt);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr sqlite3_column_name(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_column_type(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern long sqlite3_column_int64(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern double sqlite3_column_double(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr sqlite3_column_text(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_column_bytes(IntPtr stmt, int col);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern long sqlite3_last_insert_rowid(IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_changes(IntPtr db);

    [DllImport("winsqlite3.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int sqlite3_busy_timeout(IntPtr db, int ms);

    private IntPtr _db = IntPtr.Zero;
    public string DbPath { get; private set; }

    public static string LibVersion() {
      return Marshal.PtrToStringAnsi(sqlite3_libversion()) ?? "unknown";
    }

    public SqliteDb(string path) {
      DbPath = path;
      string dir = Path.GetDirectoryName(path);
      if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) {
        Directory.CreateDirectory(dir);
      }
      int rc = sqlite3_open16(path, out _db);
      if (rc != SQLITE_OK) {
        string msg = _db != IntPtr.Zero ? ReadUtf8NullTerminated(sqlite3_errmsg(_db)) : "Failed to open DB";
        if (_db != IntPtr.Zero) { sqlite3_close(_db); _db = IntPtr.Zero; }
        throw new SqliteException(rc, msg);
      }
      sqlite3_busy_timeout(_db, 5000);
    }

    private static string ReadUtf8NullTerminated(IntPtr ptr) {
      if (ptr == IntPtr.Zero) return "";
      int len = 0;
      while (Marshal.ReadByte(ptr, len) != 0) len++;
      if (len == 0) return "";
      byte[] buf = new byte[len];
      Marshal.Copy(ptr, buf, 0, len);
      return Encoding.UTF8.GetString(buf);
    }

    private static string ReadUtf8Bytes(IntPtr ptr, int len) {
      if (ptr == IntPtr.Zero || len <= 0) return "";
      byte[] buf = new byte[len];
      Marshal.Copy(ptr, buf, 0, len);
      return Encoding.UTF8.GetString(buf);
    }

    private string LastError() {
      return ReadUtf8NullTerminated(sqlite3_errmsg(_db));
    }

    public void ExecScript(string sql) {
      byte[] utf8 = Encoding.UTF8.GetBytes(sql + "\0");
      IntPtr errmsg;
      int rc = sqlite3_exec(_db, utf8, IntPtr.Zero, IntPtr.Zero, out errmsg);
      if (rc != SQLITE_OK) {
        string msg = errmsg != IntPtr.Zero ? ReadUtf8NullTerminated(errmsg) : LastError();
        if (errmsg != IntPtr.Zero) sqlite3_free(errmsg);
        throw new SqliteException(rc, msg);
      }
    }

    private IntPtr PrepareAndBind(string sql, object[] parameters) {
      byte[] sqlBytes = Encoding.UTF8.GetBytes(sql);
      byte[] sqlZ = new byte[sqlBytes.Length + 1];
      Buffer.BlockCopy(sqlBytes, 0, sqlZ, 0, sqlBytes.Length);
      IntPtr stmt;
      int rc = sqlite3_prepare_v2(_db, sqlZ, sqlZ.Length, out stmt, IntPtr.Zero);
      if (rc != SQLITE_OK) {
        throw new SqliteException(rc, "SQL prepare failed: " + LastError() + " | SQL: " + sql);
      }
      if (parameters != null) {
        for (int i = 0; i < parameters.Length; i++) {
          int idx = i + 1;
          object val = parameters[i];
          if (val == null || val is DBNull) {
            rc = sqlite3_bind_null(stmt, idx);
          } else if (val is bool) {
            rc = sqlite3_bind_int64(stmt, idx, ((bool)val) ? 1L : 0L);
          } else if (val is sbyte || val is byte || val is short || val is ushort || val is int || val is uint || val is long) {
            rc = sqlite3_bind_int64(stmt, idx, Convert.ToInt64(val, CultureInfo.InvariantCulture));
          } else if (val is float || val is double || val is decimal) {
            rc = sqlite3_bind_double(stmt, idx, Convert.ToDouble(val, CultureInfo.InvariantCulture));
          } else {
            string s = Convert.ToString(val, CultureInfo.InvariantCulture);
            byte[] b = Encoding.UTF8.GetBytes(s);
            rc = sqlite3_bind_text(stmt, idx, b, b.Length, SQLITE_TRANSIENT);
          }
          if (rc != SQLITE_OK) {
            sqlite3_finalize(stmt);
            throw new SqliteException(rc, "SQL bind failed at " + idx + ": " + LastError());
          }
        }
      }
      return stmt;
    }

    public int Execute(string sql, params object[] parameters) {
      IntPtr stmt = PrepareAndBind(sql, parameters);
      try {
        int rc = sqlite3_step(stmt);
        if (rc != SQLITE_DONE && rc != SQLITE_ROW) {
          throw new SqliteException(rc, "SQL step failed: " + LastError() + " | SQL: " + sql);
        }
        return sqlite3_changes(_db);
      } finally {
        sqlite3_finalize(stmt);
      }
    }

    public long Insert(string sql, params object[] parameters) {
      Execute(sql, parameters);
      return sqlite3_last_insert_rowid(_db);
    }

    public List<Dictionary<string, object>> Query(string sql, params object[] parameters) {
      IntPtr stmt = PrepareAndBind(sql, parameters);
      List<Dictionary<string, object>> rows = new List<Dictionary<string, object>>();
      try {
        int colCount = sqlite3_column_count(stmt);
        string[] names = new string[colCount];
        for (int c = 0; c < colCount; c++) {
          names[c] = ReadUtf8NullTerminated(sqlite3_column_name(stmt, c));
        }
        while (true) {
          int rc = sqlite3_step(stmt);
          if (rc == SQLITE_DONE) break;
          if (rc != SQLITE_ROW) {
            throw new SqliteException(rc, "SQL query step failed: " + LastError() + " | SQL: " + sql);
          }
          Dictionary<string, object> row = new Dictionary<string, object>(colCount, StringComparer.Ordinal);
          for (int c = 0; c < colCount; c++) {
            int t = sqlite3_column_type(stmt, c);
            if (t == SQLITE_NULL) {
              row[names[c]] = null;
            } else if (t == SQLITE_INTEGER) {
              row[names[c]] = sqlite3_column_int64(stmt, c);
            } else if (t == SQLITE_FLOAT) {
              row[names[c]] = sqlite3_column_double(stmt, c);
            } else if (t == SQLITE_TEXT) {
              IntPtr ptr = sqlite3_column_text(stmt, c);
              int bytes = sqlite3_column_bytes(stmt, c);
              row[names[c]] = ReadUtf8Bytes(ptr, bytes);
            } else {
              row[names[c]] = null;
            }
          }
          rows.Add(row);
        }
        return rows;
      } finally {
        sqlite3_finalize(stmt);
      }
    }

    public Dictionary<string, object> QueryOne(string sql, params object[] parameters) {
      List<Dictionary<string, object>> rows = Query(sql, parameters);
      return rows.Count > 0 ? rows[0] : null;
    }

    public object Scalar(string sql, params object[] parameters) {
      Dictionary<string, object> row = QueryOne(sql, parameters);
      if (row == null) return null;
      foreach (var kv in row) return kv.Value;
      return null;
    }

    public void BackupTo(string destPath) {
      string dir = Path.GetDirectoryName(destPath);
      if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) {
        Directory.CreateDirectory(dir);
      }
      string escaped = destPath.Replace("'", "''");
      ExecScript("VACUUM INTO '" + escaped + "';");
    }

    public void Dispose() {
      if (_db != IntPtr.Zero) {
        sqlite3_close(_db);
        _db = IntPtr.Zero;
      }
    }
  }

  public static class CryptoUtil {
    public static string GenerateSalt() {
      byte[] salt = new byte[16];
      using (var rng = RandomNumberGenerator.Create()) {
        rng.GetBytes(salt);
      }
      return Convert.ToBase64String(salt);
    }

    public static string HashPassword(string password, string saltBase64) {
      byte[] salt = Convert.FromBase64String(saltBase64);
      using (var pbkdf2 = new Rfc2898DeriveBytes(password ?? "", salt, 12000)) {
        return Convert.ToBase64String(pbkdf2.GetBytes(32));
      }
    }

    public static bool VerifyPassword(string password, string saltBase64, string expectedHash) {
      string actual = HashPassword(password, saltBase64);
      if (actual.Length != expectedHash.Length) return false;
      int diff = 0;
      for (int i = 0; i < actual.Length; i++) diff |= actual[i] ^ expectedHash[i];
      return diff == 0;
    }

    public static string NewToken() {
      byte[] bytes = new byte[32];
      using (var rng = RandomNumberGenerator.Create()) {
        rng.GetBytes(bytes);
      }
      StringBuilder sb = new StringBuilder(64);
      foreach (byte b in bytes) sb.Append(b.ToString("x2"));
      return sb.ToString();
    }
  }
}

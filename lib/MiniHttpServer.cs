using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;

namespace BusinessLedger {
  public class MiniHttpServer {
    private readonly ApiHandler _api;
    private readonly string _publicDir;
    private TcpListener _listener;
    public int Port { get; private set; }
    private volatile bool _running;

    private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
      { ".html", "text/html; charset=utf-8" },
      { ".htm",  "text/html; charset=utf-8" },
      { ".css",  "text/css; charset=utf-8" },
      { ".js",   "application/javascript; charset=utf-8" },
      { ".json", "application/json; charset=utf-8" },
      { ".svg",  "image/svg+xml" },
      { ".png",  "image/png" },
      { ".jpg",  "image/jpeg" },
      { ".jpeg", "image/jpeg" },
      { ".webp", "image/webp" },
      { ".ico",  "image/x-icon" },
      { ".woff2","font/woff2" }
    };

    public MiniHttpServer(ApiHandler api, string publicDir) {
      _api = api;
      _publicDir = Path.GetFullPath(publicDir);
    }

    public int Start(int startPort, int tries) {
      Exception lastErr = null;
      for (int i = 0; i < tries; i++) {
        int p = startPort + i;
        try {
          var l = new TcpListener(IPAddress.Loopback, p);
          l.Start(32);
          _listener = l;
          Port = p;
          _running = true;
          return p;
        } catch (Exception ex) {
          lastErr = ex;
        }
      }
      throw new Exception("Unable to bind port starting at " + startPort + ": " + (lastErr != null ? lastErr.Message : "unknown"));
    }

    public void Stop() {
      _running = false;
      try { if (_listener != null) _listener.Stop(); } catch {}
    }

    public void StartBackground() {
      System.Threading.Thread t = new System.Threading.Thread(RunLoop);
      t.IsBackground = true;
      t.Start();
    }

    public void RunLoop() {
      while (_running) {
        TcpClient client = null;
        try {
          client = _listener.AcceptTcpClient();
          client.ReceiveTimeout = 15000;
          client.SendTimeout = 15000;
          HandleClient(client);
        } catch (SocketException) {
          if (!_running) break;
        } catch {
          // keep server alive on malformed client connections
        } finally {
          if (client != null) { try { client.Close(); } catch {} }
        }
      }
    }

    private static int IndexOfHeaderEnd(byte[] buf, int len) {
      for (int i = 0; i <= len - 4; i++) {
        if (buf[i] == 13 && buf[i + 1] == 10 && buf[i + 2] == 13 && buf[i + 3] == 10) return i;
      }
      return -1;
    }

    private void HandleClient(TcpClient client) {
      using (NetworkStream ns = client.GetStream()) {
        MemoryStream headerBuf = new MemoryStream();
        byte[] tmp = new byte[8192];
        int headerEnd = -1;
        while (headerEnd < 0) {
          int read = ns.Read(tmp, 0, tmp.Length);
          if (read <= 0) return;
          headerBuf.Write(tmp, 0, read);
          if (headerBuf.Length > 131072) { WriteSimple(ns, 431, "Header Too Large", "text/plain", Encoding.UTF8.GetBytes("Header too large"), null, null); return; }
          headerEnd = IndexOfHeaderEnd(headerBuf.GetBuffer(), (int)headerBuf.Length);
        }

        byte[] allBytes = headerBuf.ToArray();
        string headerText = Encoding.ASCII.GetString(allBytes, 0, headerEnd);
        string[] lines = headerText.Split(new[] { "\r\n" }, StringSplitOptions.None);
        if (lines.Length == 0) return;

        string[] reqLine = lines[0].Split(' ');
        if (reqLine.Length < 2) return;
        string method = reqLine[0].ToUpperInvariant();
        string rawTarget = reqLine[1];

        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (int i = 1; i < lines.Length; i++) {
          int colon = lines[i].IndexOf(':');
          if (colon > 0) {
            headers[lines[i].Substring(0, colon).Trim()] = lines[i].Substring(colon + 1).Trim();
          }
        }

        int contentLen = 0;
        string clStr;
        if (headers.TryGetValue("Content-Length", out clStr)) {
          int.TryParse(clStr, out contentLen);
        }
        if (contentLen > 48 * 1024 * 1024) {
          WriteSimple(ns, 413, "Payload Too Large", "application/json", Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"Body too large\"}"), null, null);
          return;
        }

        int bodyStart = headerEnd + 4;
        int alreadyHave = allBytes.Length - bodyStart;
        byte[] bodyBytes = new byte[Math.Max(0, contentLen)];
        int copied = Math.Min(alreadyHave, contentLen);
        if (copied > 0) Buffer.BlockCopy(allBytes, bodyStart, bodyBytes, 0, copied);
        int offset = copied;
        while (offset < contentLen) {
          int n = ns.Read(bodyBytes, offset, contentLen - offset);
          if (n <= 0) break;
          offset += n;
        }
        string body = offset > 0 ? Encoding.UTF8.GetString(bodyBytes, 0, offset) : "";

        // Split path & query
        string path = rawTarget;
        string rawQuery = "";
        int qIdx = rawTarget.IndexOf('?');
        if (qIdx >= 0) {
          path = rawTarget.Substring(0, qIdx);
          rawQuery = rawTarget.Substring(qIdx + 1);
        }
        try { path = Uri.UnescapeDataString(path); } catch {}

        if (method == "OPTIONS") {
          WriteSimple(ns, 204, "No Content", "text/plain", new byte[0], null, null);
          return;
        }

        if (path.StartsWith("/api/", StringComparison.Ordinal)) {
          var query = ParseQuery(rawQuery);
          string token = ExtractToken(headers);
          ApiResponse ar = _api.Handle(method, path, query, body, token);
          byte[] payload = Encoding.UTF8.GetBytes(ar.Body ?? "");
          WriteSimple(ns, ar.StatusCode, StatusText(ar.StatusCode), ar.ContentType ?? "application/json; charset=utf-8", payload, ar.SetCookie, ar.DownloadFileName);
          return;
        }

        // Static file serving
        if (path == "/" || string.IsNullOrEmpty(path)) path = "/index.html";
        string rel = path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        string full = Path.GetFullPath(Path.Combine(_publicDir, rel));
        if (!full.StartsWith(_publicDir, StringComparison.OrdinalIgnoreCase)) {
          WriteSimple(ns, 403, "Forbidden", "text/plain", Encoding.UTF8.GetBytes("Forbidden"), null, null);
          return;
        }
        if (!File.Exists(full)) {
          WriteSimple(ns, 404, "Not Found", "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("404 Not Found: " + path), null, null);
          return;
        }
        string ext = Path.GetExtension(full);
        string mime;
        if (!MimeTypes.TryGetValue(ext, out mime)) mime = "application/octet-stream";
        byte[] fileBytes = File.ReadAllBytes(full);
        WriteSimple(ns, 200, "OK", mime, fileBytes, null, null);
      }
    }

    private static string ExtractToken(Dictionary<string, string> headers) {
      string tok;
      if (headers.TryGetValue("X-Ledger-Token", out tok) && !string.IsNullOrEmpty(tok)) return tok;
      string cookie;
      if (headers.TryGetValue("Cookie", out cookie) && !string.IsNullOrEmpty(cookie)) {
        string[] parts = cookie.Split(';');
        foreach (string p in parts) {
          string trimmed = p.Trim();
          if (trimmed.StartsWith("ledger_token=", StringComparison.Ordinal)) {
            return trimmed.Substring("ledger_token=".Length).Trim();
          }
        }
      }
      return null;
    }

    private static Dictionary<string, string> ParseQuery(string rawQuery) {
      var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
      if (string.IsNullOrEmpty(rawQuery)) return dict;
      foreach (string part in rawQuery.Split('&')) {
        if (string.IsNullOrEmpty(part)) continue;
        int eq = part.IndexOf('=');
        string k = eq >= 0 ? part.Substring(0, eq) : part;
        string v = eq >= 0 ? part.Substring(eq + 1) : "";
        try {
          dict[Uri.UnescapeDataString(k.Replace('+', ' '))] = Uri.UnescapeDataString(v.Replace('+', ' '));
        } catch {}
      }
      return dict;
    }

    private static string StatusText(int code) {
      if (code == 200) return "OK";
      if (code == 204) return "No Content";
      if (code == 400) return "Bad Request";
      if (code == 401) return "Unauthorized";
      if (code == 403) return "Forbidden";
      if (code == 404) return "Not Found";
      if (code == 409) return "Conflict";
      return "Internal Server Error";
    }

    private static void WriteSimple(NetworkStream ns, int code, string reason, string contentType, byte[] body, string setCookie, string downloadName) {
      StringBuilder sb = new StringBuilder();
      sb.Append("HTTP/1.1 ").Append(code).Append(' ').Append(reason).Append("\r\n");
      sb.Append("Content-Type: ").Append(contentType).Append("\r\n");
      sb.Append("Content-Length: ").Append(body.Length).Append("\r\n");
      sb.Append("Cache-Control: no-store\r\n");
      sb.Append("X-Content-Type-Options: nosniff\r\n");
      if (!string.IsNullOrEmpty(setCookie)) {
        sb.Append("Set-Cookie: ").Append(setCookie).Append("\r\n");
      }
      if (!string.IsNullOrEmpty(downloadName)) {
        sb.Append("Content-Disposition: attachment; filename=\"").Append(downloadName.Replace("\"", "")).Append("\"\r\n");
      }
      sb.Append("Connection: close\r\n\r\n");
      byte[] hdr = Encoding.ASCII.GetBytes(sb.ToString());
      ns.Write(hdr, 0, hdr.Length);
      if (body.Length > 0) ns.Write(body, 0, body.Length);
      ns.Flush();
    }
  }
}

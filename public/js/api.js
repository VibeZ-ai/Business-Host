/* =====================================================================
   API Client: Talks to local SQLite HTTP server (server.ps1).
   Includes automatic localStorage fallback if opened directly via file://
   ===================================================================== */
(function () {
  const TOKEN_KEY = "ledger_auth_token";
  const FALLBACK_KEY = "ledger_offline_fallback_v1";

  let mode = "sqlite"; // "sqlite" | "local"
  let baseUrl = window.location.protocol.startsWith("http") ? "" : "http://127.0.0.1:8080";

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
  }
  function setToken(t) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  async function req(method, path, bodyObj) {
    const headers = { "Content-Type": "application/json" };
    const tok = getToken();
    if (tok) headers["X-Ledger-Token"] = tok;
    const opts = { method, headers, credentials: "same-origin" };
    if (bodyObj !== undefined) opts.body = JSON.stringify(bodyObj);

    const res = await fetch(baseUrl + path, opts);
    const data = await res.json().catch(() => ({ ok: false, error: "Invalid server response" }));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || ("HTTP " + res.status));
    }
    return data;
  }

  /* ---- Minimal localStorage fallback when server.ps1 isn't running ---- */
  function loadLocalDb() {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const today = localDateStr(new Date());
    const db = {
      nextId: 20,
      settings: {
        theme: "ledger-acid", accent: "#d7f232", currency: "₹", shop_name: "ASHBORN RETAIL",
        show_grid: "1", density: "comfortable", ticker_dir: "ltr", ticker_speed: "normal",
        ticker_enabled: "1", allow_negative_stock: "0"
      },
      user: null,
      products: [
        { id: 1, sku: "GRC-101", name: "Basmati Rice 5kg", category: "Grocery", unit: "bag", cost_price: 420, market_price: 560, store_price: 520, stock: 28, min_stock: 8, description: "Aged long-grain", image_data_uri: "" },
        { id: 2, sku: "OIL-204", name: "Sunflower Oil 1L", category: "Cooking", unit: "bottle", cost_price: 128, market_price: 175, store_price: 160, stock: 42, min_stock: 10, description: "Refined cooking oil", image_data_uri: "" },
        { id: 3, sku: "TEA-308", name: "Assam Gold Tea 500g", category: "Beverage", unit: "pack", cost_price: 195, market_price: 270, store_price: 250, stock: 4, min_stock: 6, description: "Strong CTC leaf blend", image_data_uri: "" }
      ],
      sales: [
        { id: 10, sale_date: today, product_id: 1, quantity: 3, cost_price_snapshot: 420, regular_price_snapshot: 520, unit_sale_price: 520, is_bargain: 0, note: "" },
        { id: 11, sale_date: today, product_id: 3, quantity: 2, cost_price_snapshot: 195, regular_price_snapshot: 250, unit_sale_price: 225, is_bargain: 1, note: "Bargain demo" }
      ],
      adjustments: [],
      news: [
        { id: 1, tag: "NOTE", message: "Running in Browser Local Mode (GitHub Pages / offline) — all changes auto-save in this browser!", is_pinned: 1, is_done: 0 }
      ],
      calc_history: [],
      undo: [],
      redo: []
    };
    saveLocalDb(db);
    return db;
  }
  function saveLocalDb(db) {
    try { localStorage.setItem(FALLBACK_KEY, JSON.stringify(db)); } catch {}
  }
  function localDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  function snapLocal(db, label) {
    db.undo.push({
      label,
      state: JSON.stringify({ products: db.products, sales: db.sales, adjustments: db.adjustments, news: db.news })
    });
    if (db.undo.length > 40) db.undo.shift();
    db.redo = [];
  }
  function hydrateLocal(db, date) {
    const pMap = new Map(db.products.map(p => [p.id, p]));
    const sales = db.sales.filter(s => s.sale_date === date).map(s => {
      const p = pMap.get(s.product_id) || {};
      return Object.assign({}, s, {
        product_name: p.name || "Deleted", product_sku: p.sku || "", product_category: p.category || "",
        product_unit: p.unit || "pcs", current_stock: p.stock || 0, master_store_price: p.store_price || s.regular_price_snapshot,
        image_data_uri: p.image_data_uri || "",
        total_cost: +(s.quantity * s.cost_price_snapshot).toFixed(2),
        total_regular: +(s.quantity * s.regular_price_snapshot).toFixed(2),
        total_sale: +(s.quantity * s.unit_sale_price).toFixed(2),
        total_gain: +(s.quantity * (s.unit_sale_price - s.cost_price_snapshot)).toFixed(2),
        bargain_diff: +(s.quantity * (s.regular_price_snapshot - s.unit_sale_price)).toFixed(2)
      });
    });
    const adjustments = db.adjustments.filter(a => a.adj_date === date);
    const rev = sales.reduce((a, b) => a + b.total_sale, 0);
    const cost = sales.reduce((a, b) => a + b.total_cost, 0);
    const prof = rev - cost;
    const tAdd = adjustments.filter(a => a.kind === "add").reduce((s, a) => s + a.amount, 0);
    const tSub = adjustments.filter(a => a.kind === "sub").reduce((s, a) => s + a.amount, 0);
    const todayTotals = {
      entries: sales.length, distinct_products: new Set(sales.map(s => s.product_id)).size,
      total_qty: sales.reduce((a, b) => a + b.quantity, 0), total_cost: cost, total_revenue: rev,
      total_regular: sales.reduce((a, b) => a + b.total_regular, 0),
      total_profit: prof, margin_pct: rev > 0 ? +(prof / rev * 100).toFixed(1) : 0,
      bargain_discount: sales.filter(s => s.is_bargain).reduce((a, b) => a + b.bargain_diff, 0),
      bargain_count: sales.filter(s => s.is_bargain).length,
      manage_add: tAdd, manage_sub: tSub, adjusted_profit: prof + tAdd - tSub
    };
    const lowStock = db.products.filter(p => p.stock <= p.min_stock);
    const topMap = new Map();
    for (const s of sales) {
      const cur = topMap.get(s.product_id) || { product_id: s.product_id, name: s.product_name, sku: s.product_sku, unit: s.product_unit, qty: 0, total_cost: 0, total_sale: 0, total_gain: 0 };
      cur.qty += s.quantity; cur.total_cost += s.total_cost; cur.total_sale += s.total_sale; cur.total_gain += s.total_gain;
      topMap.set(s.product_id, cur);
    }
    return {
      ok: true, engine: "Browser Cache (Local Mode)", sqliteVersion: "localStorage", dbPath: "Browser localStorage",
      today: localDateStr(new Date()), date,
      user: db.user || { username: "local", display_name: "Demo User", shop_name: db.settings.shop_name || "ASHBORN RETAIL", role: "user" },
      settings: db.settings,
      products: db.products, sales, adjustments, news: db.news, calc_history: db.calc_history,
      undo_state: {
        canUndo: db.undo.length > 0, undoLabel: db.undo.length ? db.undo[db.undo.length - 1].label : "",
        canRedo: db.redo.length > 0, redoLabel: db.redo.length ? db.redo[db.redo.length - 1].label : ""
      },
      summary: {
        date, today: todayTotals, this_month: todayTotals,
        last_month: { total_revenue: 0, total_profit: 0, margin_pct: 0, total_qty: 0 },
        comparison: { this_month_label: "This Month", last_month_label: "Last Month", profit_delta_full: prof, profit_pct_full: 0, revenue_delta_full: rev, revenue_pct_full: 0, profit_delta_mtd: prof, profit_pct_mtd: 0, last_month_mtd_profit: 0, last_month_mtd_revenue: 0 },
        mom_series: [], top_today: Array.from(topMap.values()), low_stock: lowStock,
        inventory: { product_count: db.products.length, total_units: db.products.reduce((s, p) => s + p.stock, 0), low_stock_count: lowStock.length },
        daily_ledger: [], bargains: sales.filter(s => s.is_bargain)
      }
    };
  }

  window.Api = {
    getMode: () => mode,
    getBaseUrl: () => baseUrl,
    setToken,

    async bootstrap(date) {
      try {
        const data = await req("GET", "/api/bootstrap?date=" + encodeURIComponent(date));
        mode = "sqlite";
        return data;
      } catch (err) {
        // Gracefully fall back to browser localStorage on file:// or static hosts (e.g. GitHub Pages)
        mode = "local";
        return hydrateLocal(loadLocalDb(), date);
      }
    },

    async createProduct(p) {
      if (mode === "sqlite") return req("POST", "/api/products", p);
      const db = loadLocalDb(); snapLocal(db, `Add Product "${p.name}"`);
      const np = Object.assign({ id: ++db.nextId, sku: "PRD-" + db.nextId, category: "General", unit: "pcs", cost_price: 0, market_price: 0, store_price: 0, stock: 0, min_stock: 5, description: "", image_data_uri: "" }, p);
      db.products.push(np); saveLocalDb(db); return { ok: true, product: np };
    },
    async updateProduct(id, patch) {
      if (mode === "sqlite") return req("PUT", `/api/products/${id}`, patch);
      const db = loadLocalDb(); const t = db.products.find(x => x.id === id);
      if (t) { snapLocal(db, `Edit "${t.name}"`); Object.assign(t, patch); saveLocalDb(db); }
      return { ok: true };
    },
    async adjustStock(id, delta) {
      if (mode === "sqlite") return req("POST", `/api/products/${id}/stock`, { delta });
      const db = loadLocalDb(); const t = db.products.find(x => x.id === id);
      if (t) { snapLocal(db, `Stock ${delta > 0 ? "+" : ""}${delta} "${t.name}"`); t.stock = Math.max(0, t.stock + delta); saveLocalDb(db); }
      return { ok: true };
    },
    async deleteProduct(id) {
      if (mode === "sqlite") return req("DELETE", `/api/products/${id}`);
      const db = loadLocalDb(); const t = db.products.find(x => x.id === id);
      if (t) { snapLocal(db, `Delete "${t.name}"`); db.products = db.products.filter(x => x.id !== id); saveLocalDb(db); }
      return { ok: true };
    },

    async createSale(s) {
      if (mode === "sqlite") return req("POST", "/api/sales", s);
      const db = loadLocalDb(); const p = db.products.find(x => x.id === s.product_id);
      if (!p) throw new Error("Product not found");
      if (s.quantity > p.stock && db.settings.allow_negative_stock !== "1") throw new Error(`Only ${p.stock} in stock.`);
      snapLocal(db, `Add Sale ${s.quantity}× "${p.name}"`);
      const up = s.unit_sale_price !== undefined ? +s.unit_sale_price : p.store_price;
      const isBarg = Math.abs(up - p.store_price) > 0.005;
      p.stock -= s.quantity;
      db.sales.push({ id: ++db.nextId, sale_date: s.sale_date, product_id: p.id, quantity: s.quantity, cost_price_snapshot: p.cost_price, regular_price_snapshot: p.store_price, unit_sale_price: up, is_bargain: isBarg ? 1 : 0, note: s.note || "" });
      saveLocalDb(db); return { ok: true };
    },
    async updateSale(id, patch) {
      if (mode === "sqlite") return req("PUT", `/api/sales/${id}`, patch);
      const db = loadLocalDb(); const s = db.sales.find(x => x.id === id);
      if (s) {
        snapLocal(db, "Edit Sale");
        const p = db.products.find(x => x.id === s.product_id);
        if (patch.quantity !== undefined && p) { p.stock -= (patch.quantity - s.quantity); s.quantity = Math.max(1, patch.quantity); }
        if (patch.unit_sale_price !== undefined) { s.unit_sale_price = +patch.unit_sale_price; s.is_bargain = Math.abs(s.unit_sale_price - s.regular_price_snapshot) > 0.005 ? 1 : 0; }
        if (patch.note !== undefined) s.note = patch.note;
        saveLocalDb(db);
      }
      return { ok: true };
    },
    async adjustSaleQty(id, delta) {
      if (mode === "sqlite") return req("POST", `/api/sales/${id}/qty`, { delta });
      const db = loadLocalDb(); const s = db.sales.find(x => x.id === id);
      if (!s) return { ok: true };
      if (s.quantity + delta <= 0) return this.deleteSale(id);
      return this.updateSale(id, { quantity: s.quantity + delta });
    },
    async deleteSale(id) {
      if (mode === "sqlite") return req("DELETE", `/api/sales/${id}`);
      const db = loadLocalDb(); const s = db.sales.find(x => x.id === id);
      if (s) {
        snapLocal(db, "Delete Sale");
        const p = db.products.find(x => x.id === s.product_id);
        if (p) p.stock += s.quantity;
        db.sales = db.sales.filter(x => x.id !== id);
        saveLocalDb(db);
      }
      return { ok: true };
    },

    async createAdjustment(a) {
      if (mode === "sqlite") return req("POST", "/api/manage", a);
      const db = loadLocalDb(); snapLocal(db, `Adjustment "${a.label}"`);
      db.adjustments.push(Object.assign({ id: ++db.nextId }, a)); saveLocalDb(db); return { ok: true };
    },
    async updateAdjustment(id, patch) {
      if (mode === "sqlite") return req("PUT", `/api/manage/${id}`, patch);
      const db = loadLocalDb(); const a = db.adjustments.find(x => x.id === id);
      if (a) { snapLocal(db, "Edit Adjustment"); Object.assign(a, patch); saveLocalDb(db); }
      return { ok: true };
    },
    async deleteAdjustment(id) {
      if (mode === "sqlite") return req("DELETE", `/api/manage/${id}`);
      const db = loadLocalDb(); snapLocal(db, "Delete Adjustment");
      db.adjustments = db.adjustments.filter(x => x.id !== id); saveLocalDb(db); return { ok: true };
    },

    async createNews(n) {
      if (mode === "sqlite") return req("POST", "/api/news", n);
      const db = loadLocalDb(); snapLocal(db, "Post Note");
      db.news.unshift(Object.assign({ id: ++db.nextId, is_pinned: 1, is_done: 0 }, n)); saveLocalDb(db); return { ok: true };
    },
    async updateNews(id, patch) {
      if (mode === "sqlite") return req("PUT", `/api/news/${id}`, patch);
      const db = loadLocalDb(); const n = db.news.find(x => x.id === id);
      if (n) { snapLocal(db, "Update Note"); Object.assign(n, patch); saveLocalDb(db); }
      return { ok: true };
    },
    async deleteNews(id) {
      if (mode === "sqlite") return req("DELETE", `/api/news/${id}`);
      const db = loadLocalDb(); snapLocal(db, "Delete Note");
      db.news = db.news.filter(x => x.id !== id); saveLocalDb(db); return { ok: true };
    },

    async addCalc(entry) {
      if (mode === "sqlite") return req("POST", "/api/calc", entry);
      const db = loadLocalDb(); db.calc_history.unshift(Object.assign({ id: ++db.nextId }, entry)); db.calc_history = db.calc_history.slice(0, 30); saveLocalDb(db); return { ok: true, calc_history: db.calc_history };
    },
    async clearCalc() {
      if (mode === "sqlite") return req("DELETE", "/api/calc");
      const db = loadLocalDb(); db.calc_history = []; saveLocalDb(db); return { ok: true, calc_history: [] };
    },

    async saveSettings(patch) {
      if (mode === "sqlite") return req("PUT", "/api/settings", patch);
      const db = loadLocalDb(); Object.assign(db.settings, patch); saveLocalDb(db); return { ok: true, settings: db.settings };
    },

    async undo() {
      if (mode === "sqlite") return req("POST", "/api/undo", {});
      const db = loadLocalDb(); if (!db.undo.length) throw new Error("Nothing to undo.");
      const cur = JSON.stringify({ products: db.products, sales: db.sales, adjustments: db.adjustments, news: db.news });
      const prev = db.undo.pop(); db.redo.push({ label: prev.label, state: cur });
      Object.assign(db, JSON.parse(prev.state)); saveLocalDb(db); return { ok: true, label: prev.label };
    },
    async redo() {
      if (mode === "sqlite") return req("POST", "/api/redo", {});
      const db = loadLocalDb(); if (!db.redo.length) throw new Error("Nothing to redo.");
      const cur = JSON.stringify({ products: db.products, sales: db.sales, adjustments: db.adjustments, news: db.news });
      const nxt = db.redo.pop(); db.undo.push({ label: nxt.label, state: cur });
      Object.assign(db, JSON.parse(nxt.state)); saveLocalDb(db); return { ok: true, label: nxt.label };
    },

    async signup(payload) {
      if (mode !== "sqlite") throw new Error("Run start.bat (SQLite server) for multi-account login.");
      const r = await req("POST", "/api/auth/signup", payload);
      if (r.token) setToken(r.token);
      return r;
    },
    async login(payload) {
      if (mode !== "sqlite") throw new Error("Run start.bat (SQLite server) for multi-account login.");
      const r = await req("POST", "/api/auth/login", payload);
      if (r.token) setToken(r.token);
      return r;
    },
    async logout() {
      if (mode === "sqlite") await req("POST", "/api/auth/logout", {});
      setToken("");
      return { ok: true };
    },
    async updateProfile(payload) {
      if (mode !== "sqlite") {
        const db = loadLocalDb();
        db.user = Object.assign({ username: "local", role: "user" }, db.user || {}, payload);
        if (payload.shop_name) db.settings.shop_name = payload.shop_name;
        saveLocalDb(db);
        return { ok: true, user: db.user };
      }
      return req("PUT", "/api/auth/profile", payload);
    },
    async googleLogin(payload) {
      const r = await req("POST", "/api/auth/google", payload);
      if (r.token) setToken(r.token);
      return r;
    },
    async getAdminUsers() {
      return req("GET", "/api/admin/users");
    },
    async saveGoogleClientId(clientId) {
      return req("PUT", "/api/config/google", { google_client_id: clientId });
    },
    async aiChat(message, apiKey) {
      if (mode === "sqlite") return req("POST", "/api/ai/chat", { message, api_key: apiKey || "" });
      const db = loadLocalDb();
      const q = String(message || "").trim();
      const lower = q.toLowerCase();
      const cur = (db.settings && db.settings.currency) || "₹";
      const today = localDateStr(new Date());
      const todaySales = db.sales.filter(s => s.sale_date === today);
      const rev = todaySales.reduce((a, s) => a + s.quantity * s.unit_sale_price, 0);
      const cost = todaySales.reduce((a, s) => a + s.quantity * s.cost_price_snapshot, 0);
      const prof = rev - cost;

      if (lower.startsWith("post:")) {
        const msg = q.slice(5).trim();
        if (msg) {
          snapLocal(db, "AI Post Note");
          db.news.unshift({ id: ++db.nextId, tag: "NEWS", message: msg, is_pinned: 1, is_done: 0 });
          saveLocalDb(db);
          return { ok: true, engine: "local-ai", mutated: true, reply: `Pinned to ticker: **${msg}**` };
        }
      }
      if (lower.includes("low stock")) {
        const low = db.products.filter(p => p.stock <= p.min_stock);
        if (!low.length) return { ok: true, engine: "local-ai", reply: "All products are well stocked!" };
        return { ok: true, engine: "local-ai", reply: "**Low Stock Items:**\n" + low.map(p => `• ${p.name} — **${p.stock}** left (min ${p.min_stock})`).join("\n") };
      }
      if (lower.includes("summar") || lower.includes("today")) {
        return { ok: true, engine: "local-ai", reply: `**Today (${today}):**\n• Entries: ${todaySales.length}\n• Revenue: **${cur}${rev.toFixed(2)}**\n• Cost: ${cur}${cost.toFixed(2)}\n• Profit: **${cur}${prof.toFixed(2)}**\n• Products in catalog: ${db.products.length}` };
      }
      if (lower.includes("newsletter") || lower.includes("draft")) {
        const top = db.products.slice(0, 3).map(p => `• ${p.name} — ${cur}${p.store_price}`).join("\n");
        return { ok: true, engine: "local-ai", reply: `**Draft Newsletter (${db.settings.shop_name || "Store"}):**\nFresh picks available today:\n${top}\nVisit us for exclusive in-store deals!` };
      }
      if (lower.includes("forecast")) {
        return { ok: true, engine: "local-ai", reply: `At today's pace (**${cur}${rev.toFixed(2)}/day**), projected 7-day revenue is **${cur}${(rev * 7).toFixed(2)}** with ~**${cur}${(prof * 7).toFixed(2)}** profit.\n\n*(Run \`start.bat\` with Python for full NumPy/Pandas/Gemini regression forecasting.)*` };
      }
      return {
        ok: true,
        engine: "local-ai",
        reply: "You're running in **Browser Local Mode** (GitHub Pages). I can answer:\n• `summarize today`\n• `show low stock`\n• `forecast next week`\n• `draft newsletter`\n• `post: Your ticker message`\n\nFor full SQLite + Python/NumPy/Gemini AI commands, run `start.bat` locally."
      };
    },

    exportLocalData(type) {
      const db = loadLocalDb();
      if (type === "sales") {
        const headers = ["id", "sale_date", "product_id", "quantity", "cost_price_snapshot", "regular_price_snapshot", "unit_sale_price", "is_bargain", "note"];
        const rows = db.sales.map(s => headers.map(h => JSON.stringify(s[h] ?? "")).join(","));
        return { filename: "sales-export.csv", mime: "text/csv;charset=utf-8", content: [headers.join(","), ...rows].join("\n") };
      }
      if (type === "products") {
        const headers = ["id", "sku", "name", "category", "unit", "cost_price", "market_price", "store_price", "stock", "min_stock", "description"];
        const rows = db.products.map(p => headers.map(h => JSON.stringify(p[h] ?? "")).join(","));
        return { filename: "products-export.csv", mime: "text/csv;charset=utf-8", content: [headers.join(","), ...rows].join("\n") };
      }
      return { filename: "business-ledger-backup.json", mime: "application/json;charset=utf-8", content: JSON.stringify(db, null, 2) };
    },

    async backupDb() {
      if (mode !== "sqlite") throw new Error("Use 'Export Full JSON Backup' in browser mode (SQLite .db requires start.bat).");
      return req("POST", "/api/backup", {});
    },
    async importJson(obj) {
      if (mode === "sqlite") return req("POST", "/api/import/json", obj);
      const db = loadLocalDb();
      if (Array.isArray(obj.products)) db.products = obj.products;
      if (Array.isArray(obj.sales)) db.sales = obj.sales;
      if (Array.isArray(obj.adjustments)) db.adjustments = obj.adjustments;
      if (Array.isArray(obj.news)) db.news = obj.news;
      if (Array.isArray(obj.calc_history)) db.calc_history = obj.calc_history;
      if (obj.settings && typeof obj.settings === "object") db.settings = Object.assign({}, db.settings, obj.settings);
      saveLocalDb(db);
      return { ok: true };
    },
    async resetData(resetMode) {
      if (mode === "sqlite") return req("POST", "/api/reset", { mode: resetMode });
      if (resetMode === "empty") {
        const cur = loadLocalDb();
        saveLocalDb({
          nextId: 1,
          settings: cur.settings,
          user: cur.user,
          products: [],
          sales: [],
          adjustments: [],
          news: [],
          calc_history: [],
          undo: [],
          redo: []
        });
      } else {
        localStorage.removeItem(FALLBACK_KEY);
      }
      return hydrateLocal(loadLocalDb(), localDateStr(new Date()));
    },
    downloadUrl(path) {
      return baseUrl + path;
    }
  };
})();

/* =====================================================================
   API Client: Talks to local SQLite HTTP server (server.ps1).
   Includes full multi-account isolated localStorage engine + local AI
   command processor when hosted statically (e.g. GitHub Pages) or file://
   ===================================================================== */
(function () {
  const TOKEN_KEY = "ledger_auth_token";
  const ACCOUNTS_KEY = "ledger_local_accounts_v1";
  const SESSION_KEY = "ledger_local_session_v1";
  const USER_DB_PREFIX = "ledger_offline_user_";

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

  /* ===================================================================
     Multi-Account Isolated localStorage Engine (Static / GitHub Pages)
     =================================================================== */
  function localDateStr(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function normUser(u) {
    return String(u || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  }

  // Deterministic lightweight hash for browser-local password checks
  function hashPass(pw, salt) {
    const str = String(salt || "") + "::" + String(pw || "");
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }

  function loadAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.length) return list;
      }
    } catch {}
    const seeded = [{
      username: "demo",
      display_name: "Demo User",
      shop_name: "ASHBORN RETAIL",
      role: "admin",
      salt: "seed-demo",
      pass_hash: hashPass("demo", "seed-demo"),
      created_at: new Date().toISOString()
    }];
    saveAccounts(seeded);
    return seeded;
  }

  function saveAccounts(list) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch {}
  }

  function getActiveSessionUser() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw === null) {
        // First-time visitor lands cleanly in demo account so live link works immediately
        setActiveSessionUser("demo");
        return "demo";
      }
      return raw; // "" means explicitly logged out
    } catch {
      return "demo";
    }
  }

  function setActiveSessionUser(username) {
    try { localStorage.setItem(SESSION_KEY, username || ""); } catch {}
  }

  function getUserDbKey(username) {
    return USER_DB_PREFIX + (normUser(username) || "demo") + "_v1";
  }

  function getActiveAccount() {
    const u = getActiveSessionUser();
    if (!u) return null;
    const acc = loadAccounts().find(a => a.username === normUser(u));
    return acc || null;
  }

  function defaultUserDb(account, withDemoData) {
    const today = localDateStr(new Date());
    const shopName = (account && account.shop_name) || "MY STORE";
    if (!withDemoData) {
      return {
        nextId: 1,
        settings: {
          theme: "ledger-acid", accent: "#d7f232", currency: "₹", shop_name: shopName,
          show_grid: "1", density: "comfortable", ticker_dir: "ltr", ticker_speed: "normal",
          ticker_enabled: "1", allow_negative_stock: "0"
        },
        products: [],
        sales: [],
        adjustments: [],
        news: [
          { id: 1, tag: "WELCOME", message: `Welcome ${account.display_name}! Add your first product or ask AI Chat to get started.`, is_pinned: 1, is_done: 0 }
        ],
        calc_history: [],
        undo: [],
        redo: []
      };
    }
    return {
      nextId: 20,
      settings: {
        theme: "ledger-acid", accent: "#d7f232", currency: "₹", shop_name: shopName,
        show_grid: "1", density: "comfortable", ticker_dir: "ltr", ticker_speed: "normal",
        ticker_enabled: "1", allow_negative_stock: "0"
      },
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
        { id: 1, tag: "NOTE", message: "Demo workspace active — sign out anytime to create your own private account!", is_pinned: 1, is_done: 0 }
      ],
      calc_history: [],
      undo: [],
      redo: []
    };
  }

  function loadLocalDb(forUsername) {
    const uname = normUser(forUsername || getActiveSessionUser() || "demo") || "demo";
    const key = getUserDbKey(uname);
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch {}
    const acc = loadAccounts().find(a => a.username === uname) || { username: uname, display_name: uname, shop_name: "MY STORE", role: "user" };
    const db = defaultUserDb(acc, uname === "demo");
    saveLocalDb(db, uname);
    return db;
  }

  function saveLocalDb(db, forUsername) {
    const uname = normUser(forUsername || getActiveSessionUser() || "demo") || "demo";
    try { localStorage.setItem(getUserDbKey(uname), JSON.stringify(db)); } catch {}
  }

  function snapLocal(db, label) {
    db.undo.push({
      label,
      state: JSON.stringify({ products: db.products, sales: db.sales, adjustments: db.adjustments, news: db.news })
    });
    if (db.undo.length > 40) db.undo.shift();
    db.redo = [];
  }

  function publicUser(acc) {
    if (!acc) return null;
    return {
      username: acc.username,
      display_name: acc.display_name || acc.username,
      shop_name: acc.shop_name || "MY STORE",
      role: acc.role || "user"
    };
  }

  function hydrateLocal(date) {
    const acc = getActiveAccount();
    if (!acc) {
      return {
        ok: true,
        authenticated: false,
        engine: "Browser Accounts",
        sqliteVersion: "localStorage",
        dbPath: "Not signed in",
        today: localDateStr(new Date()),
        date,
        user: null,
        settings: { theme: "ledger-acid", accent: "#d7f232", currency: "₹", shop_name: "ASHBORN RETAIL" },
        products: [], sales: [], adjustments: [], news: [], calc_history: [],
        undo_state: { canUndo: false, canRedo: false, undoLabel: "", redoLabel: "" },
        summary: null
      };
    }

    const db = loadLocalDb(acc.username);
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
    const tAdd = adjustments.filter(a => a.kind === "add").reduce((s, a) => s + Number(a.amount || 0), 0);
    const tSub = adjustments.filter(a => a.kind === "sub").reduce((s, a) => s + Number(a.amount || 0), 0);
    const todayTotals = {
      entries: sales.length, distinct_products: new Set(sales.map(s => s.product_id)).size,
      total_qty: sales.reduce((a, b) => a + b.quantity, 0), total_cost: cost, total_revenue: rev,
      total_regular: sales.reduce((a, b) => a + b.total_regular, 0),
      total_profit: prof, margin_pct: rev > 0 ? +(prof / rev * 100).toFixed(1) : 0,
      bargain_discount: sales.filter(s => s.is_bargain).reduce((a, b) => a + b.bargain_diff, 0),
      bargain_count: sales.filter(s => s.is_bargain).length,
      manage_add: tAdd, manage_sub: tSub, adjusted_profit: prof + tAdd - tSub
    };

    // Build month totals for this month vs last month
    const curMonth = date.slice(0, 7);
    const [cy, cm] = curMonth.split("-").map(Number);
    const prevDate = new Date(cy, cm - 2, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

    function calcMonthTotals(ym) {
      const ms = db.sales.filter(s => String(s.sale_date || "").startsWith(ym));
      const mRev = ms.reduce((a, s) => a + s.quantity * s.unit_sale_price, 0);
      const mCost = ms.reduce((a, s) => a + s.quantity * s.cost_price_snapshot, 0);
      const mProf = mRev - mCost;
      return {
        total_revenue: +mRev.toFixed(2),
        total_cost: +mCost.toFixed(2),
        total_profit: +mProf.toFixed(2),
        margin_pct: mRev > 0 ? +(mProf / mRev * 100).toFixed(1) : 0,
        total_qty: ms.reduce((a, s) => a + s.quantity, 0)
      };
    }

    const thisMonth = calcMonthTotals(curMonth);
    const lastMonth = calcMonthTotals(prevMonth);

    const lowStock = db.products.filter(p => p.stock <= p.min_stock);
    const topMap = new Map();
    for (const s of sales) {
      const cur = topMap.get(s.product_id) || { product_id: s.product_id, name: s.product_name, sku: s.product_sku, unit: s.product_unit, qty: 0, total_cost: 0, total_sale: 0, total_gain: 0 };
      cur.qty += s.quantity; cur.total_cost += s.total_cost; cur.total_sale += s.total_sale; cur.total_gain += s.total_gain;
      topMap.set(s.product_id, cur);
    }

    const dayBuckets = new Map();
    for (const s of db.sales) {
      const cur = dayBuckets.get(s.sale_date) || { date: s.sale_date, revenue: 0, cost: 0, profit: 0, qty: 0, entries: 0 };
      const sr = s.quantity * s.unit_sale_price;
      const sc = s.quantity * s.cost_price_snapshot;
      cur.revenue += sr; cur.cost += sc; cur.profit += (sr - sc); cur.qty += s.quantity; cur.entries += 1;
      dayBuckets.set(s.sale_date, cur);
    }

    const momSeries = [];
    const activeDayNum = Number(date.slice(8, 10)) || 1;
    let tmCumProf = 0;
    let lmCumProf = 0;
    let lmMtdProf = 0;
    let lmMtdRev = 0;
    const maxDaysInMonth = new Date(cy, cm, 0).getDate();
    for (let d = 1; d <= maxDaysInMonth; d++) {
      const dd = String(d).padStart(2, "0");
      const tm = dayBuckets.get(`${curMonth}-${dd}`);
      const lm = dayBuckets.get(`${prevMonth}-${dd}`);
      const hasTm = d <= activeDayNum || !!tm;
      const tmProfit = tm ? +tm.profit.toFixed(2) : 0;
      const tmRev = tm ? +tm.revenue.toFixed(2) : 0;
      const lmProfit = lm ? +lm.profit.toFixed(2) : 0;
      const lmRev = lm ? +lm.revenue.toFixed(2) : 0;
      if (hasTm) tmCumProf += tmProfit;
      lmCumProf += lmProfit;
      if (d <= activeDayNum) { lmMtdProf += lmProfit; lmMtdRev += lmRev; }
      momSeries.push({
        day: d,
        has_tm: hasTm,
        tm_profit: tmProfit,
        tm_rev: tmRev,
        tm_cum_profit: +tmCumProf.toFixed(2),
        lm_profit: lmProfit,
        lm_rev: lmRev,
        lm_cum_profit: +lmCumProf.toFixed(2)
      });
    }

    const profitDeltaMtd = +(thisMonth.total_profit - lmMtdProf).toFixed(2);
    const profitPctMtd = lmMtdProf ? +((thisMonth.total_profit - lmMtdProf) / Math.abs(lmMtdProf) * 100).toFixed(1) : (thisMonth.total_profit > 0 ? 100 : 0);

    return {
      ok: true,
      authenticated: true,
      engine: "Browser Storage",
      sqliteVersion: "localStorage",
      dbPath: `local:${acc.username}`,
      today: localDateStr(new Date()),
      date,
      user: publicUser(acc),
      settings: db.settings,
      products: db.products,
      sales,
      adjustments,
      news: db.news,
      calc_history: db.calc_history,
      undo_state: {
        canUndo: db.undo.length > 0, undoLabel: db.undo.length ? db.undo[db.undo.length - 1].label : "",
        canRedo: db.redo.length > 0, redoLabel: db.redo.length ? db.redo[db.redo.length - 1].label : ""
      },
      summary: {
        date,
        today: todayTotals,
        this_month: thisMonth,
        last_month: lastMonth,
        comparison: {
          this_month_label: curMonth,
          last_month_label: prevMonth,
          profit_delta_full: +(thisMonth.total_profit - lastMonth.total_profit).toFixed(2),
          profit_pct_full: lastMonth.total_profit ? +((thisMonth.total_profit - lastMonth.total_profit) / Math.abs(lastMonth.total_profit) * 100).toFixed(1) : 0,
          revenue_delta_full: +(thisMonth.total_revenue - lastMonth.total_revenue).toFixed(2),
          revenue_pct_full: lastMonth.total_revenue ? +((thisMonth.total_revenue - lastMonth.total_revenue) / Math.abs(lastMonth.total_revenue) * 100).toFixed(1) : 0,
          profit_delta_mtd: profitDeltaMtd,
          profit_pct_mtd: profitPctMtd,
          last_month_mtd_profit: +lmMtdProf.toFixed(2),
          last_month_mtd_revenue: +lmMtdRev.toFixed(2)
        },
        mom_series: momSeries,
        top_today: Array.from(topMap.values()),
        low_stock: lowStock,
        inventory: {
          product_count: db.products.length,
          total_units: db.products.reduce((s, p) => s + Number(p.stock || 0), 0),
          low_stock_count: lowStock.length
        },
        daily_ledger: Array.from(dayBuckets.values()).sort((a, b) => b.date.localeCompare(a.date)),
        bargains: sales.filter(s => s.is_bargain)
      }
    };
  }

  /* ===================================================================
     Smart Local AI Command Engine (handles queries & real DB mutations)
     =================================================================== */
  function findProduct(db, rawName) {
    const q = String(rawName || "").trim().toLowerCase();
    if (!q) return null;
    return (
      db.products.find(p => p.name.toLowerCase() === q) ||
      db.products.find(p => p.sku && p.sku.toLowerCase() === q) ||
      db.products.find(p => p.name.toLowerCase().includes(q)) ||
      db.products.find(p => q.includes(p.name.toLowerCase())) ||
      null
    );
  }

  function safeMathEval(expr) {
    const clean = String(expr || "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").trim();
    const pctMatch = clean.match(/^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/i);
    if (pctMatch) return +(parseFloat(pctMatch[1]) / 100 * parseFloat(pctMatch[2])).toFixed(4);
    if (!/^[0-9+\-*/().\s]+$/.test(clean) || !/\d/.test(clean)) return null;
    try {
      // eslint-disable-next-line no-new-func
      const val = Function(`"use strict"; return (${clean});`)();
      if (typeof val === "number" && isFinite(val)) return +val.toFixed(4);
    } catch {}
    return null;
  }

  function runLocalAi(message) {
    const db = loadLocalDb();
    const cur = (db.settings && db.settings.currency) || "₹";
    const today = localDateStr(new Date());
    const q = String(message || "").trim();
    const lower = q.toLowerCase();
    const fmt = (n) => `${cur}${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: Number(n || 0) % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

    const todaySales = db.sales.filter(s => s.sale_date === today);
    const rev = todaySales.reduce((a, s) => a + s.quantity * s.unit_sale_price, 0);
    const cost = todaySales.reduce((a, s) => a + s.quantity * s.cost_price_snapshot, 0);
    const prof = rev - cost;
    const totalQty = todaySales.reduce((a, s) => a + s.quantity, 0);
    const adj = db.adjustments.filter(a => a.adj_date === today);
    const adjAdd = adj.filter(a => a.kind === "add").reduce((s, a) => s + Number(a.amount || 0), 0);
    const adjSub = adj.filter(a => a.kind === "sub").reduce((s, a) => s + Number(a.amount || 0), 0);

    // 1. Help
    if (/^(help|commands|\?)$/.test(lower) || lower.includes("what can you do")) {
      return {
        ok: true, engine: "ai",
        reply: [
          "**Commands I can run:**",
          "• **Summary:** `summarize today`, `profit`, `show sales`, `bargains`",
          "• **Inventory:** `list products`, `show low stock`, `price of <item>`, `stock of <item>`",
          "• **Add Product:** `add product Mango Juice cost 30 market 55 store 45 stock 20`",
          "• **Edit Product:** `change price of Tea to 260`, `increase stock of Rice by 10`, `decrease stock of Rice by 3`, `set stock of Rice to 50`, `remove product Mango Juice`",
          "• **Sales:** `sell 2 Basmati Rice`, `sell 3 Tea at 240`",
          "• **Manage:** `add expense 150 for delivery`, `add income 500 for bonus`",
          "• **Ticker Note:** `post: Weekend 10% offer!`",
          "• **Planning:** `forecast next week`, `draft newsletter`, `calc 15% of 1200`"
        ].join("\n")
      };
    }

    // 2. Post / remind / news / pin to ticker
    const postMatch = q.match(/^(?:post|remind|reminder|news|pin|note)\s*[:\-]\s*(.+)$/i);
    if (postMatch) {
      const msg = postMatch[1].trim();
      const tag = /^remind/i.test(q) ? "REMINDER" : (/^note/i.test(q) ? "NOTE" : "NEWS");
      snapLocal(db, "AI Post Note");
      db.news.unshift({ id: ++db.nextId, tag, message: msg, is_pinned: 1, is_done: 0 });
      saveLocalDb(db);
      return { ok: true, engine: "ai", mutated: true, reply: `Pinned **${tag}** to ticker: "${msg}"` };
    }

    // 3. Add product
    const addProdMatch = q.match(/^(?:add|create|new)\s+product\s+(.+)$/i);
    if (addProdMatch) {
      const body = addProdMatch[1].trim();
      const numField = (regex) => {
        const m = body.match(regex);
        return m ? parseFloat(m[1]) : undefined;
      };
      const strField = (regex) => {
        const m = body.match(regex);
        return m ? m[1].trim() : undefined;
      };
      const costP = numField(/\bcost(?:\s+price)?\s*[:=]?\s*(\d+(?:\.\d+)?)/i) ?? 0;
      const marketP = numField(/\b(?:market|mrp)(?:\s+price)?\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
      const storeP = numField(/\b(?:store|sell|sale|my|price)(?:\s+price)?\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
      const stockQ = numField(/\b(?:stock|qty|quantity)\s*[:=]?\s*(\d+(?:\.\d+)?)/i) ?? 0;
      const minStock = numField(/\b(?:min|min_stock|reorder)\s*[:=]?\s*(\d+(?:\.\d+)?)/i) ?? 5;
      const unit = strField(/\bunit\s+([a-zA-Z]+)/i) || "pcs";
      const category = strField(/\b(?:category|cat)\s+([a-zA-Z0-9 &_-]+?)(?=\s+(?:cost|market|mrp|store|price|stock|qty|min|unit)\b|$)/i) || "General";

      let name = body
        .replace(/\b(?:cost|market|mrp|store|sell|sale|my|price|stock|qty|quantity|min|min_stock|reorder)(?:\s+price)?\s*[:=]?\s*\d+(?:\.\d+)?/gi, "")
        .replace(/\b(?:unit)\s+[a-zA-Z]+/gi, "")
        .replace(/\b(?:category|cat)\s+[a-zA-Z0-9 &_-]+/gi, "")
        .replace(/\s+/g, " ")
        .trim();

      if (!name) {
        return { ok: true, engine: "ai", reply: "Please include a product name. Example: `add product Mango Juice cost 30 market 55 store 45 stock 20`" };
      }

      const finalStore = storeP !== undefined ? storeP : (marketP !== undefined ? marketP : costP);
      const finalMarket = marketP !== undefined ? marketP : finalStore;
      const existing = findProduct(db, name);
      if (existing && existing.name.toLowerCase() === name.toLowerCase()) {
        return { ok: true, engine: "ai", reply: `Product **${existing.name}** already exists (${fmt(existing.store_price)}, stock ${existing.stock}). Try \`change price of ${existing.name} to ${finalStore}\` or \`increase stock of ${existing.name} by ${stockQ || 10}\`.` };
      }

      snapLocal(db, `AI Add Product "${name}"`);
      const skuPrefix = name.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "PRD";
      const np = {
        id: ++db.nextId, sku: `${skuPrefix}-${db.nextId}`, name, category, unit,
        cost_price: costP, market_price: finalMarket, store_price: finalStore,
        stock: stockQ, min_stock: minStock, description: "", image_data_uri: ""
      };
      db.products.push(np);
      saveLocalDb(db);
      return {
        ok: true, engine: "ai", mutated: true,
        reply: `Added **${np.name}** (\`${np.sku}\`)\n• Cost: ${fmt(np.cost_price)} | MRP: ${fmt(np.market_price)} | Store: **${fmt(np.store_price)}**\n• Stock: **${np.stock}** ${np.unit}`
      };
    }

    // 4. Remove / delete product
    const delMatch = q.match(/^(?:remove|delete|drop)\s+product\s+(.+)$/i);
    if (delMatch) {
      const target = findProduct(db, delMatch[1]);
      if (!target) return { ok: true, engine: "ai", reply: `Could not find a product matching **${delMatch[1].trim()}**.` };
      snapLocal(db, `AI Delete "${target.name}"`);
      db.products = db.products.filter(p => p.id !== target.id);
      saveLocalDb(db);
      return { ok: true, engine: "ai", mutated: true, reply: `Deleted product **${target.name}** (\`${target.sku}\`). You can press **UNDO** to restore it.` };
    }

    // 5. Adjust or set stock
    const stockAdjMatch = q.match(/^(increase|add|restock|decrease|reduce|subtract|set)\s+stock\s+(?:of\s+|for\s+)?(.+?)\s+(?:by|to)\s+(-?\d+(?:\.\d+)?)$/i);
    if (stockAdjMatch) {
      const verb = stockAdjMatch[1].toLowerCase();
      const target = findProduct(db, stockAdjMatch[2]);
      const val = parseFloat(stockAdjMatch[3]);
      if (!target) return { ok: true, engine: "ai", reply: `Could not find a product matching **${stockAdjMatch[2].trim()}**.` };
      const oldStock = Number(target.stock || 0);
      let newStock = oldStock;
      if (verb === "set") newStock = Math.max(0, val);
      else if (verb === "decrease" || verb === "reduce" || verb === "subtract") newStock = Math.max(0, oldStock - val);
      else newStock = Math.max(0, oldStock + val);
      snapLocal(db, `AI Stock "${target.name}"`);
      target.stock = newStock;
      saveLocalDb(db);
      return { ok: true, engine: "ai", mutated: true, reply: `Updated stock for **${target.name}**: ${oldStock} → **${newStock}** ${target.unit}` };
    }

    // 6. Change price (store / cost / market / mrp)
    const priceMatch = q.match(/^(?:change|set|update)\s+(cost|market|mrp|store|sell|sale)?\s*price\s+(?:of\s+|for\s+)?(.+?)\s+to\s+₹?\$?(\d+(?:\.\d+)?)$/i);
    if (priceMatch) {
      const kind = (priceMatch[1] || "store").toLowerCase();
      const target = findProduct(db, priceMatch[2]);
      const newVal = parseFloat(priceMatch[3]);
      if (!target) return { ok: true, engine: "ai", reply: `Could not find a product matching **${priceMatch[2].trim()}**.` };
      const field = kind === "cost" ? "cost_price" : (kind === "market" || kind === "mrp" ? "market_price" : "store_price");
      const label = field === "cost_price" ? "Cost Price" : (field === "market_price" ? "Market Price (MRP)" : "Store Price");
      const oldVal = target[field];
      snapLocal(db, `AI Price "${target.name}"`);
      target[field] = newVal;
      saveLocalDb(db);
      return { ok: true, engine: "ai", mutated: true, reply: `Updated **${label}** of **${target.name}**: ${fmt(oldVal)} → **${fmt(newVal)}**` };
    }

    // 7. Record a sale (e.g. "sell 2 Basmati Rice at 500" or "add sale 3 Tea")
    const sellMatch = q.match(/^(?:sell|add\s+sale|record\s+sale)\s+(\d+(?:\.\d+)?)\s*(?:x|×)?\s+(.+?)(?:\s+(?:at|for|@)\s+₹?\$?(\d+(?:\.\d+)?))?$/i);
    if (sellMatch) {
      const qty = parseFloat(sellMatch[1]);
      const target = findProduct(db, sellMatch[2]);
      if (!target) return { ok: true, engine: "ai", reply: `Could not find a product matching **${sellMatch[2].trim()}**.` };
      if (qty > target.stock && db.settings.allow_negative_stock !== "1") {
        return { ok: true, engine: "ai", reply: `Not enough stock for **${target.name}**: only **${target.stock}** ${target.unit} available.` };
      }
      const unitPrice = sellMatch[3] !== undefined ? parseFloat(sellMatch[3]) : Number(target.store_price);
      const isBargain = Math.abs(unitPrice - target.store_price) > 0.005;
      snapLocal(db, `AI Sale ${qty}× "${target.name}"`);
      target.stock = +(target.stock - qty).toFixed(2);
      db.sales.push({
        id: ++db.nextId, sale_date: today, product_id: target.id, quantity: qty,
        cost_price_snapshot: target.cost_price, regular_price_snapshot: target.store_price,
        unit_sale_price: unitPrice, is_bargain: isBargain ? 1 : 0, note: "Added via AI Chat"
      });
      saveLocalDb(db);
      const gain = qty * (unitPrice - target.cost_price);
      return {
        ok: true, engine: "ai", mutated: true,
        reply: `Recorded sale: **${qty} × ${target.name}** at **${fmt(unitPrice)}**${isBargain ? " (bargain)" : ""}\n• Revenue: ${fmt(qty * unitPrice)} | Profit: **${fmt(gain)}**\n• Remaining stock: ${target.stock} ${target.unit}`
      };
    }

    // 8. Manage adjustments (expense / deduct / income / bonus)
    const adjMatch = q.match(/^(?:add\s+)?(expense|deduct|subtract|minus|income|bonus|plus|earning)\s+₹?\$?(\d+(?:\.\d+)?)(?:\s+(?:for|note|on|:)\s+(.+))?$/i);
    if (adjMatch) {
      const isSub = /expense|deduct|subtract|minus/i.test(adjMatch[1]);
      const amount = parseFloat(adjMatch[2]);
      const label = (adjMatch[3] || (isSub ? "AI Expense" : "AI Income")).trim();
      snapLocal(db, `AI Adjustment "${label}"`);
      db.adjustments.push({ id: ++db.nextId, adj_date: today, kind: isSub ? "sub" : "add", amount, label });
      saveLocalDb(db);
      return {
        ok: true, engine: "ai", mutated: true,
        reply: `Logged daily ${isSub ? "deduction (−)" : "addition (+)"}: **${fmt(amount)}** for "${label}".`
      };
    }

    // 9. Query price/stock/info of a specific product
    const infoMatch = q.match(/^(?:what(?:'s| is) the )?(price|cost|stock|qty|info|details|find|search)(?: of| for)?\s+(.+?)[\?]*$/i);
    if (infoMatch && !/low stock|products|sales/.test(lower)) {
      const target = findProduct(db, infoMatch[2]);
      if (target) {
        const margin = target.store_price - target.cost_price;
        return {
          ok: true, engine: "ai",
          reply: `**${target.name}** (\`${target.sku}\`)\n• Cost: ${fmt(target.cost_price)} | MRP: ${fmt(target.market_price)} | Store: **${fmt(target.store_price)}** (margin ${fmt(margin)})\n• Stock: **${target.stock}** ${target.unit}${target.stock <= target.min_stock ? " ⚠ LOW" : ""}`
        };
      }
      return { ok: true, engine: "ai", reply: `No product found matching **${infoMatch[2].trim()}**.` };
    }

    // 10. Low stock
    if (lower.includes("low stock") || lower.includes("restock") || lower.includes("out of stock")) {
      const low = db.products.filter(p => p.stock <= p.min_stock);
      if (!low.length) return { ok: true, engine: "ai", reply: "All products are comfortably above their minimum stock level!" };
      return {
        ok: true, engine: "ai",
        reply: `**Low Stock Queue (${low.length}):**\n` + low.map(p => `• **${p.name}** — ${p.stock} ${p.unit} left (min ${p.min_stock})`).join("\n")
      };
    }

    // 11. List products / inventory
    if (/list\s+product|show\s+product|inventory|catalog|all\s+product/.test(lower)) {
      if (!db.products.length) return { ok: true, engine: "ai", reply: "Your inventory is empty. Try: `add product Sugar 1kg cost 38 market 50 store 46 stock 25`" };
      const totalUnits = db.products.reduce((s, p) => s + Number(p.stock || 0), 0);
      const totalVal = db.products.reduce((s, p) => s + Number(p.stock || 0) * Number(p.cost_price || 0), 0);
      return {
        ok: true, engine: "ai",
        reply: `**Inventory (${db.products.length} SKUs · ${totalUnits} units · Cost value ${fmt(totalVal)}):**\n` +
          db.products.slice(0, 20).map(p => `• **${p.name}** — ${fmt(p.store_price)} (stock: ${p.stock}${p.stock <= p.min_stock ? " ⚠" : ""})`).join("\n") +
          (db.products.length > 20 ? `\n…and ${db.products.length - 20} more.` : "")
      };
    }

    // 12. Today's sales / bargains
    if (/bargain|discount/.test(lower)) {
      const b = todaySales.filter(s => s.is_bargain);
      if (!b.length) return { ok: true, engine: "ai", reply: "No bargained sales recorded today!" };
      const pMap = new Map(db.products.map(p => [p.id, p]));
      const totDisc = b.reduce((a, s) => a + s.quantity * (s.regular_price_snapshot - s.unit_sale_price), 0);
      return {
        ok: true, engine: "ai",
        reply: `**Today's Bargains (${b.length} · Total discount ${fmt(totDisc)}):**\n` +
          b.map(s => `• ${s.quantity}× **${(pMap.get(s.product_id) || {}).name || "Item"}** — sold at ${fmt(s.unit_sale_price)} (reg ${fmt(s.regular_price_snapshot)})`).join("\n")
      };
    }

    if (/show\s+sales|today'?s?\s+sales|what\s+sold/.test(lower)) {
      if (!todaySales.length) return { ok: true, engine: "ai", reply: `No sales recorded for **${today}** yet.` };
      const pMap = new Map(db.products.map(p => [p.id, p]));
      return {
        ok: true, engine: "ai",
        reply: `**Sales on ${today} (${todaySales.length} entries · ${totalQty} units):**\n` +
          todaySales.map(s => `• ${s.quantity}× **${(pMap.get(s.product_id) || {}).name || "Item"}** — ${fmt(s.quantity * s.unit_sale_price)} (profit ${fmt(s.quantity * (s.unit_sale_price - s.cost_price_snapshot))})`).join("\n")
      };
    }

    // 13. Summary / profit / revenue
    if (/summar|report|today|profit|revenue|margin|stats|overview|how.*doing/.test(lower)) {
      const marginPct = rev > 0 ? (prof / rev * 100).toFixed(1) : "0.0";
      const adjusted = prof + adjAdd - adjSub;
      const lowCount = db.products.filter(p => p.stock <= p.min_stock).length;
      return {
        ok: true, engine: "ai",
        reply: [
          `**Daily Summary (${today}):**`,
          `• Units Sold: **${totalQty}** (${todaySales.length} entries)`,
          `• Revenue: **${fmt(rev)}** | Cost: ${fmt(cost)}`,
          `• Gross Profit: **${fmt(prof)}** (${marginPct}% margin)`,
          adj.length ? `• Adjusted Profit: **${fmt(adjusted)}** (+${fmt(adjAdd)} / −${fmt(adjSub)})` : `• Adjustments: none today`,
          `• Catalog: ${db.products.length} products (${lowCount} low stock)`
        ].join("\n")
      };
    }

    // 14. Forecast
    if (/forecast|predict|next\s+week|projection|estimate/.test(lower)) {
      const allDays = new Set(db.sales.map(s => s.sale_date));
      const dayCount = Math.max(1, allDays.size);
      const totalAllRev = db.sales.reduce((a, s) => a + s.quantity * s.unit_sale_price, 0);
      const totalAllProf = db.sales.reduce((a, s) => a + s.quantity * (s.unit_sale_price - s.cost_price_snapshot), 0);
      const avgRev = totalAllRev / dayCount;
      const avgProf = totalAllProf / dayCount;
      return {
        ok: true, engine: "ai",
        reply: [
          `**Forecast (based on ${dayCount} active day${dayCount > 1 ? "s" : ""}):**`,
          `• Daily Average: Revenue **${fmt(avgRev)}** | Profit **${fmt(avgProf)}**`,
          `• Next 7 Days: Revenue **${fmt(avgRev * 7)}** | Profit **${fmt(avgProf * 7)}**`,
          `• Next 30 Days: Revenue **${fmt(avgRev * 30)}** | Profit **${fmt(avgProf * 30)}**`
        ].join("\n")
      };
    }

    // 15. Draft newsletter / promo
    if (/newsletter|draft|promo|offer|message|whatsapp|announcement/.test(lower)) {
      const shop = (db.settings && db.settings.shop_name) || "Our Store";
      const picks = db.products.filter(p => p.stock > 0).slice(0, 4);
      const lines = picks.length
        ? picks.map(p => `• **${p.name}** — ${fmt(p.store_price)}${p.market_price > p.store_price ? ` (MRP ${fmt(p.market_price)})` : ""}`).join("\n")
        : "• Fresh stock arriving soon!";
      return {
        ok: true, engine: "ai",
        reply: `**${shop} — Daily Update**\nHello! Here are today's top picks in stock:\n${lines}\nVisit us today for the best local prices!`
      };
    }

    // 16. Math / calc
    const mathExpr = q.replace(/^(?:calc|calculate|compute|what is|what's)\s+/i, "").replace(/\?+$/, "").trim();
    const mathVal = safeMathEval(mathExpr);
    if (mathVal !== null) {
      return { ok: true, engine: "ai", reply: `\`${mathExpr}\` = **${mathVal.toLocaleString("en-IN")}**` };
    }

    // 17. Fuzzy product match fallback (if user just types a product name)
    const fuzzy = q.length >= 3 ? findProduct(db, q) : null;
    if (fuzzy) {
      return {
        ok: true, engine: "ai",
        reply: `**${fuzzy.name}** (\`${fuzzy.sku}\`)\n• Cost: ${fmt(fuzzy.cost_price)} | MRP: ${fmt(fuzzy.market_price)} | Store: **${fmt(fuzzy.store_price)}**\n• Stock: **${fuzzy.stock}** ${fuzzy.unit}`
      };
    }

    return {
      ok: true, engine: "ai",
      reply: "I didn't recognize that command yet. Type **`help`** to see everything I can do (add/edit/delete products, record sales, expenses, ticker notes, summaries, forecasts, newsletters, and quick math)."
    };
  }

  /* ===================================================================
     Public API Surface
     =================================================================== */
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
        mode = "local";
        return hydrateLocal(date);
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

    /* ---- Multi-Account Auth (works in BOTH SQLite & Browser modes) ---- */
    async signup(payload) {
      if (mode === "sqlite") {
        const r = await req("POST", "/api/auth/signup", payload);
        if (r.token) setToken(r.token);
        return r;
      }
      const uname = normUser(payload.username);
      if (!uname || uname.length < 2) throw new Error("Login ID must be at least 2 letters/numbers.");
      if (!payload.password || String(payload.password).length < 3) throw new Error("Password must be at least 3 characters.");
      const accounts = loadAccounts();
      if (accounts.some(a => a.username === uname)) {
        throw new Error(`Account "${uname}" already exists. Try signing in instead.`);
      }
      const salt = "s_" + Math.random().toString(36).slice(2, 10);
      const acc = {
        username: uname,
        display_name: String(payload.display_name || uname).trim(),
        shop_name: String(payload.shop_name || "MY STORE").trim(),
        role: "user",
        salt,
        pass_hash: hashPass(payload.password, salt),
        created_at: new Date().toISOString()
      };
      accounts.push(acc);
      saveAccounts(accounts);
      saveLocalDb(defaultUserDb(acc, false), uname);
      setActiveSessionUser(uname);
      return { ok: true, user: publicUser(acc) };
    },
    async login(payload) {
      if (mode === "sqlite") {
        const r = await req("POST", "/api/auth/login", payload);
        if (r.token) setToken(r.token);
        return r;
      }
      const uname = normUser(payload.username);
      const acc = loadAccounts().find(a => a.username === uname);
      if (!acc) throw new Error(`Account "${uname}" not found. Create it with Sign Up.`);
      if (hashPass(payload.password, acc.salt) !== acc.pass_hash) {
        throw new Error("Incorrect password.");
      }
      setActiveSessionUser(uname);
      return { ok: true, user: publicUser(acc) };
    },
    async loginDemo() {
      setActiveSessionUser("demo");
      return { ok: true, user: publicUser(getActiveAccount()) };
    },
    async logout() {
      if (mode === "sqlite") {
        await req("POST", "/api/auth/logout", {});
        setToken("");
        return { ok: true };
      }
      setActiveSessionUser("");
      setToken("");
      return { ok: true };
    },
    async updateProfile(payload) {
      if (mode !== "sqlite") {
        const cur = getActiveAccount();
        if (!cur) throw new Error("Not signed in.");
        const accounts = loadAccounts();
        const idx = accounts.findIndex(a => a.username === cur.username);
        if (idx >= 0) {
          if (payload.display_name) accounts[idx].display_name = payload.display_name;
          if (payload.shop_name) accounts[idx].shop_name = payload.shop_name;
          saveAccounts(accounts);
        }
        const db = loadLocalDb(cur.username);
        if (payload.shop_name) db.settings.shop_name = payload.shop_name;
        saveLocalDb(db, cur.username);
        return { ok: true, user: publicUser(accounts[idx] || cur) };
      }
      return req("PUT", "/api/auth/profile", payload);
    },
    async googleLogin(payload) {
      if (mode === "sqlite") {
        const r = await req("POST", "/api/auth/google", payload);
        if (r.token) setToken(r.token);
        return r;
      }
      const email = String(payload.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) throw new Error("Please enter a valid email address.");
      const uname = normUser(email.split("@")[0] + "_" + hashPass(email, "g").slice(0, 4));
      const accounts = loadAccounts();
      let acc = accounts.find(a => a.username === uname);
      if (!acc) {
        acc = {
          username: uname,
          display_name: String(payload.name || email.split("@")[0]).trim(),
          shop_name: String(payload.name || "MY") + " STORE",
          role: "user",
          salt: "google",
          pass_hash: hashPass(email, "google"),
          created_at: new Date().toISOString()
        };
        accounts.push(acc);
        saveAccounts(accounts);
        saveLocalDb(defaultUserDb(acc, false), uname);
      }
      setActiveSessionUser(uname);
      return { ok: true, user: publicUser(acc) };
    },
    async getAdminUsers() {
      if (mode === "sqlite") return req("GET", "/api/admin/users");
      return {
        ok: true,
        users: loadAccounts().map(a => ({ username: a.username, role: a.role, db_file: getUserDbKey(a.username) }))
      };
    },
    async saveGoogleClientId(clientId) {
      return req("PUT", "/api/config/google", { google_client_id: clientId });
    },
    async aiChat(message, apiKey) {
      if (mode === "sqlite") return req("POST", "/api/ai/chat", { message, api_key: apiKey || "" });
      return runLocalAi(message);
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
      const acc = getActiveAccount() || { username: "demo", display_name: "Demo User", shop_name: "ASHBORN RETAIL" };
      const fresh = defaultUserDb(acc, resetMode !== "empty");
      saveLocalDb(fresh, acc.username);
      return hydrateLocal(localDateStr(new Date()));
    },
    downloadUrl(path) {
      return baseUrl + path;
    }
  };
})();

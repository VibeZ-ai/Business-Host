/* Main app bootstrap, tab router, File menu, Ticker, Undo/Redo & Auth modal */
(function () {
  const { state, esc, money, shiftDate, toast, flashSaved, openModal, closeModal, openPopover, closePopover, confirmDialog, contrastInk, hexToSoft } = window.Store;

  const TAB_META = {
    homepage:   { title: "HOMEPAGE",   hint: "Today's summary, news board & profit comparison", view: () => window.HomepageView },
    sales:      { title: "SALES",      hint: "Products sold, bargain prices, +/- qty & Cost vs Gain chart", view: () => window.SalesView },
    product:    { title: "PRODUCT",    hint: "Editable retail prices, market price, photos & stock", view: () => window.ProductView },
    manage:     { title: "MANAGE",     hint: "Today's calculated tally with manual + / − adjustments", view: () => window.ManageView },
    calculator: { title: "CALCULATOR", hint: "Smooth calculator with margin/discount helpers & tape", view: () => window.CalculatorView },
    ai:         { title: "AI CHAT",    hint: "Private AI business & newsletter chatbot + product commands", view: () => window.AiView },
    themes:     { title: "THEMES",     hint: "Switch visual presets, accent, ticker & currency", view: () => window.ThemesView },
    app:        { title: "MOBILE APP", hint: "Download the mobile app", view: () => window.AppDownloadView }
  };

  function injectChromeIcons() {
    document.getElementById("icon-file").innerHTML = Icons.get("file");
    document.getElementById("icon-undo").innerHTML = Icons.get("undo");
    document.getElementById("icon-redo").innerHTML = Icons.get("redo");
    document.querySelectorAll("[data-icon]").forEach(el => {
      el.innerHTML = Icons.get(el.dataset.icon);
    });
  }

  function applyThemeSettings() {
    const st = state.settings || {};
    const html = document.documentElement;
    html.setAttribute("data-theme", st.theme || "ledger-acid");
    html.setAttribute("data-grid", st.show_grid === "0" ? "0" : "1");
    html.setAttribute("data-density", st.density === "compact" ? "compact" : "comfortable");

    if (st.accent) {
      html.style.setProperty("--accent", st.accent);
      html.style.setProperty("--accent-ink", contrastInk(st.accent));
      html.style.setProperty("--accent-soft", hexToSoft(st.accent, 0.28));
    } else {
      html.style.removeProperty("--accent");
      html.style.removeProperty("--accent-ink");
      html.style.removeProperty("--accent-soft");
    }

    const speeds = { slow: "110s", normal: "75s", fast: "45s", paused: "110s" };
    html.style.setProperty("--ticker-duration", speeds[st.ticker_speed || "slow"] || "110s");
    const track = document.getElementById("ticker-track");
    if (track) {
      track.classList.toggle("rtl", st.ticker_dir === "rtl");
      track.classList.toggle("paused", st.ticker_speed === "paused");
    }
    const shopBadge = document.getElementById("shop-badge");
    if (shopBadge) shopBadge.textContent = (st.shop_name || "ASHBORN RETAIL").toUpperCase();
  }

  function updateTicker() {
    const active = (state.news || []).filter(n => !n.is_done);
    const topItem = active.find(n => n.is_pinned) || active[0] || null;
    const tagEl = document.getElementById("ticker-tag");
    const track = document.getElementById("ticker-track");
    if (!track || !tagEl) return;

    // Display ONLY the single top queue message, scrolling calmly
    if (topItem) {
      tagEl.textContent = "QUEUE";
      const text = `${topItem.message}   ·   `;
      track.innerHTML = `<span class="ticker-text">${esc(text)}</span><span class="ticker-text" aria-hidden="true">${esc(text)}</span><span class="ticker-text" aria-hidden="true">${esc(text)}</span><span class="ticker-text" aria-hidden="true">${esc(text)}</span>`;
    } else {
      const td = (state.summary || {}).today || {};
      tagEl.textContent = state.user ? esc(state.user.display_name).toUpperCase().slice(0, 8) : "LIVE";
      const fallback = `Today: ${td.total_qty || 0} units sold · Profit ${money(td.total_profit)} · Click to add a top queue reminder   ·   `;
      track.innerHTML = `<span class="ticker-text">${esc(fallback)}</span><span class="ticker-text" aria-hidden="true">${esc(fallback)}</span><span class="ticker-text" aria-hidden="true">${esc(fallback)}</span><span class="ticker-text" aria-hidden="true">${esc(fallback)}</span>`;
    }
  }

  function updateChrome() {
    // DB pill
    const dbText = document.getElementById("db-pill-text");
    const dot = document.querySelector("#db-pill .status-dot");
    const isSqlite = window.Api.getMode() === "sqlite";
    if (dbText) dbText.textContent = isSqlite ? `SQLITE ${state.sqliteVersion || ""} · LIVE` : "LOCAL MODE · BROWSER STORAGE";
    if (dot) dot.classList.toggle("warn", !isSqlite);

    // Undo / Redo buttons
    const uBtn = document.getElementById("btn-undo");
    const rBtn = document.getElementById("btn-redo");
    const us = state.undo_state || {};
    uBtn.disabled = !us.canUndo;
    rBtn.disabled = !us.canRedo;
    uBtn.title = us.canUndo ? `Undo: ${us.undoLabel} (Ctrl+Z)` : "Nothing to undo (Ctrl+Z)";
    rBtn.title = us.canRedo ? `Redo: ${us.redoLabel} (Ctrl+Y)` : "Nothing to redo (Ctrl+Y)";

    // Account button
    const accLabel = document.getElementById("account-label");
    const accAv = document.getElementById("account-avatar");
    if (state.user) {
      accLabel.textContent = state.user.display_name.toUpperCase();
      accAv.textContent = state.user.display_name.trim().charAt(0).toUpperCase() || "U";
      accAv.style.background = "var(--accent)";
      accAv.style.color = "var(--accent-ink)";
    } else {
      accLabel.textContent = "LOGIN / SIGN UP";
      accAv.textContent = "?";
      accAv.style.background = "var(--bg-dark-card)";
      accAv.style.color = "var(--accent)";
    }

    // Sidebar badges
    const td = (state.summary || {}).today || {};
    const inv = (state.summary || {}).inventory || {};
    const lowCount = Number(inv.low_stock_count || 0);
    document.getElementById("side-sub-sales").textContent = `${td.total_qty || 0} sold · ${money(td.total_revenue)}`;
    document.getElementById("side-sub-product").textContent = `${state.products.length} SKUs`;
    document.getElementById("side-sub-manage").textContent = money(td.adjusted_profit, true);
    document.getElementById("side-profit").textContent = money(td.total_profit, true);
    const lowBadge = document.getElementById("side-low-stock");
    lowBadge.textContent = String(lowCount);
    lowBadge.classList.toggle("warn", lowCount > 0);

    // Date input
    document.getElementById("active-date-input").value = state.date;
    const scheme = window.Api.getMode() === "sqlite" ? "offline" : "local";
    document.getElementById("window-url-label").textContent = `${scheme}://business-host/${state.activeTab}?date=${state.date}`;

    updateTicker();
    applyThemeSettings();
  }

  function renderActiveTab() {
    const meta = TAB_META[state.activeTab] || TAB_META.homepage;
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === state.activeTab));

    const root = document.getElementById("view-root");
    // Detached container keeps legacy views that assign contextActions.innerHTML working cleanly
    const actions = document.createElement("div");
    // Restart smooth view animation
    root.style.animation = "none";
    void root.offsetWidth;
    root.style.animation = "";

    const view = meta.view();
    if (view && view.render) view.render(root, actions);
  }

  function renderAuthGate() {
    const gate = document.getElementById("auth-gate");
    if (!gate) return;
    if (state.user) { gate.hidden = true; gate.innerHTML = ""; return; }
    let mode = "login";
    const isLocal = window.Api.getMode() !== "sqlite";

    function draw() {
      gate.hidden = false;
      gate.innerHTML = `
        <div class="modal-dialog" style="width:430px">
          <div class="receipt-header">
            <div>
              <div class="micro-label" style="color:var(--ink-muted-dark)">${isLocal ? "PRIVATE BROWSER WORKSPACE" : "ISOLATED PER-USER SQLITE WORKSPACE"}</div>
              <div style="font-size:18px;font-weight:800;font-family:var(--font-mono)">${mode === "login" ? "Sign In to Your Account" : (mode === "google" ? "Continue with Google" : "Create Private Account")}</div>
            </div>
            <span class="badge badge-accent">PRIVATE</span>
          </div>
          <div style="padding:10px 14px 0;display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap">
            <div class="seg-group">
              <button type="button" class="seg-btn ${mode === "login" ? "active" : ""}" data-gm="login">LOGIN</button>
              <button type="button" class="seg-btn ${mode === "signup" ? "active" : ""}" data-gm="signup">SIGN UP</button>
            </div>
            <div style="display:flex;gap:6px">
              ${isLocal ? `<button type="button" class="btn btn-sm" id="gate-demo-btn">DEMO</button>` : ""}
              <button type="button" class="btn btn-sm" id="gate-google-btn" style="gap:6px;background:#fff;color:#1f2937;border-color:#9ca3af">
                <svg viewBox="0 0 24 24" style="width:14px;height:14px"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.4H12v4.6h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.2 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.2a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9z"/></svg>
                Google
              </button>
            </div>
          </div>
          <form id="gate-form">
            <div class="popover-body">
              ${mode === "google" ? `
                <div class="field"><label>Google Email *</label><input class="input" id="gg-email" type="email" required placeholder="you@gmail.com" /></div>
                <div class="field"><label>Display Name</label><input class="input" id="gg-name" placeholder="Your Name" /></div>
                <div style="font-size:10.5px;color:var(--ink-muted)">Creates or opens a private workspace linked exclusively to your email.</div>
              ` : `
                ${mode === "signup" ? `
                  <div class="form-grid-2">
                    <div class="field"><label>Display Name *</label><input class="input" id="gt-disp" required placeholder="Your Name" /></div>
                    <div class="field"><label>Shop Name</label><input class="input" id="gt-shop" placeholder="My Store" /></div>
                  </div>` : ""}
                <div class="field"><label>Unique Login ID *</label><input class="input" id="gt-user" required autocomplete="username" placeholder="${isLocal ? "demo" : "Darkness"}" /></div>
                <div class="field"><label>Password *</label><input class="input" id="gt-pass" type="password" required autocomplete="current-password" placeholder="${isLocal ? "demo" : "••••••"}" /></div>
                <div style="font-size:10.5px;color:var(--ink-muted)">${isLocal ? "Each account has its own isolated data inside this browser. Default demo login: <strong>demo</strong> / <strong>demo</strong>." : "Every account has its own completely isolated SQLite file. No two accounts can share the same login ID."}</div>
              `}
            </div>
            <div class="popover-foot">
              ${mode === "google" ? `<button type="button" class="btn" id="gg-back">BACK</button>` : ""}
              <button type="submit" class="btn btn-accent" style="flex:1">${mode === "login" ? "SIGN IN" : (mode === "google" ? "CONTINUE WITH GOOGLE" : "CREATE PRIVATE ACCOUNT")}</button>
            </div>
          </form>
        </div>
      `;
      gate.querySelectorAll("[data-gm]").forEach(b => b.onclick = () => { mode = b.dataset.gm; draw(); });
      const dBtn = gate.querySelector("#gate-demo-btn");
      if (dBtn) dBtn.onclick = async () => {
        await window.Api.loginDemo();
        gate.hidden = true;
        toast("Opened Demo workspace", "good");
        await reload(true);
      };
      const gBtn = gate.querySelector("#gate-google-btn");
      if (gBtn) gBtn.onclick = () => { mode = "google"; draw(); };
      const gb = gate.querySelector("#gg-back");
      if (gb) gb.onclick = () => { mode = "login"; draw(); };

      gate.querySelector("#gate-form").onsubmit = async (e) => {
        e.preventDefault();
        try {
          if (mode === "google") {
            await window.Api.googleLogin({
              email: gate.querySelector("#gg-email").value.trim(),
              name: gate.querySelector("#gg-name").value.trim()
            });
            toast("Signed in with Google!", "good");
          } else if (mode === "login") {
            await window.Api.login({
              username: gate.querySelector("#gt-user").value.trim(),
              password: gate.querySelector("#gt-pass").value
            });
            toast("Signed in to your private database!", "good");
          } else {
            await window.Api.signup({
              username: gate.querySelector("#gt-user").value.trim(),
              password: gate.querySelector("#gt-pass").value,
              display_name: gate.querySelector("#gt-disp").value.trim(),
              shop_name: gate.querySelector("#gt-shop").value.trim()
            });
            toast("Private isolated database created!", "good");
          }
          gate.hidden = true;
          await reload(true);
        } catch (err) { toast(err.message, "error"); }
      };
    }
    draw();
  }

  async function reload(renderView = true) {
    try {
      const data = await window.Api.bootstrap(state.date);
      state.engine = data.engine || "SQLite";
      state.sqliteVersion = data.sqliteVersion || "";
      state.dbPath = data.dbPath || "";
      state.today = data.today || state.today;
      state.user = data.user || null;

      if (data.authenticated === false || !state.user) {
        updateChrome();
        renderAuthGate();
        return;
      }

      const gate = document.getElementById("auth-gate");
      if (gate) { gate.hidden = true; gate.innerHTML = ""; }

      state.settings = Object.assign({}, state.settings, data.settings || {});
      state.products = data.products || [];
      state.sales = data.sales || [];
      state.adjustments = data.adjustments || [];
      state.news = data.news || [];
      state.calc_history = data.calc_history || [];
      state.summary = data.summary || null;
      state.undo_state = data.undo_state || { canUndo: false, canRedo: false, undoLabel: "", redoLabel: "" };

      updateChrome();
      if (renderView) renderActiveTab();
    } catch (err) {
      toast("Database load error: " + err.message, "error");
    }
  }

  function switchTab(tab) {
    if (!TAB_META[tab]) return;
    closePopover();
    state.activeTab = tab;
    updateChrome();
    renderActiveTab();
  }

  async function setDate(newDate, switchToTab) {
    if (!newDate) return;
    state.date = newDate;
    if (switchToTab) state.activeTab = switchToTab;
    await reload(true);
  }

  async function doUndo() {
    if (!state.undo_state.canUndo) return;
    try {
      const r = await window.Api.undo();
      flashSaved("UNDONE");
      toast(`Undid: ${r.label || "last change"}`, "good");
      await reload(true);
    } catch (err) { toast(err.message, "error"); }
  }

  async function doRedo() {
    if (!state.undo_state.canRedo) return;
    try {
      const r = await window.Api.redo();
      flashSaved("REDONE");
      toast(`Redid: ${r.label || "action"}`, "good");
      await reload(true);
    } catch (err) { toast(err.message, "error"); }
  }

  /* Quick News Ticker Edit Popover */
  function openNewsPopover(anchorEl) {
    openPopover(anchorEl, `
      <div class="popover-head">
        <div>
          <div class="micro-label">${state.user ? ("CUSTOM FEED · " + esc(state.user.display_name).toUpperCase()) : "TOP TICKER MESSAGE"}</div>
          <strong style="font-size:14px">Post News / Reminder</strong>
        </div>
        <button class="btn-icon" id="np-close">×</button>
      </div>
      <form id="np-form">
        <div class="popover-body">
          <div class="field">
            <label>Tag</label>
            <select class="select" id="np-tag">
              <option value="NEWS">NEWS</option>
              <option value="REMINDER">REMINDER</option>
              <option value="CHAT">CHAT</option>
              <option value="URGENT">URGENT</option>
            </select>
          </div>
          <div class="field">
            <label>Scrolling Message (bold italic)</label>
            <textarea class="textarea" id="np-msg" placeholder="Write a reminder, offer, or note for the scrolling bar…" required maxlength="220"></textarea>
          </div>
        </div>
        <div class="popover-foot">
          <button class="btn" type="button" id="np-manage">OPEN BOARD</button>
          <button class="btn btn-accent" type="submit">PIN TO TICKER</button>
        </div>
      </form>
    `, (card) => {
      card.querySelector("#np-close").onclick = closePopover;
      card.querySelector("#np-manage").onclick = () => { closePopover(); switchTab("homepage"); };
      card.querySelector("#np-msg").focus();
      card.querySelector("#np-form").onsubmit = async (e) => {
        e.preventDefault();
        try {
          await window.Api.createNews({
            tag: card.querySelector("#np-tag").value,
            message: card.querySelector("#np-msg").value.trim(),
            is_pinned: true
          });
          closePopover();
          flashSaved();
          toast("Pinned to top ticker!", "good", true);
          await reload(true);
        } catch (err) { toast(err.message, "error"); }
      };
    }, 390);
  }

  /* Account / Login / Sign Up Modal */
  function openAuthModal() {
    if (state.user) {
      openModal(`
        <div class="receipt-header">
          <div>
            <div class="micro-label" style="color:var(--ink-muted-dark)">SIGNED IN ACCOUNT</div>
            <div style="font-size:17px;font-weight:800;font-family:var(--font-mono)">${esc(state.user.display_name)}</div>
            <div style="font-size:11px;color:var(--ink-muted-dark)">@${esc(state.user.username)} · ${esc(state.user.shop_name)}</div>
          </div>
          <span class="badge badge-accent">ACTIVE</span>
        </div>
        <form id="prof-form">
          <div class="popover-body">
            <div class="field"><label>Display Name</label><input class="input" id="prof-name" value="${esc(state.user.display_name)}" required /></div>
            <div class="field"><label>Shop / Business Name</label><input class="input" id="prof-shop" value="${esc(state.user.shop_name)}" required /></div>
            <div style="font-size:11px;color:var(--ink-muted)">Private DB: <code>${esc(state.dbPath)}</code> · Role: <strong>${esc(state.user.role || "user").toUpperCase()}</strong></div>
            ${state.user.role === "admin" ? `<div id="admin-users-slot" style="margin-top:6px"><button type="button" class="btn btn-sm" id="btn-load-users">VIEW REGISTERED ACCOUNTS (ADMIN)</button></div>` : ""}
          </div>
          <div class="popover-foot" style="justify-content:space-between">
            <button type="button" class="btn btn-danger" id="btn-logout">SIGN OUT</button>
            <div style="display:flex;gap:6px">
              <button type="button" class="btn" id="prof-close">CLOSE</button>
              <button type="submit" class="btn btn-accent">SAVE PROFILE</button>
            </div>
          </div>
        </form>
      `, (dlg) => {
        dlg.querySelector("#prof-close").onclick = closeModal;
        const auBtn = dlg.querySelector("#btn-load-users");
        if (auBtn) {
          auBtn.onclick = async () => {
            try {
              const res = await window.Api.getAdminUsers();
              const slot = dlg.querySelector("#admin-users-slot");
              slot.innerHTML = `<div style="max-height:140px;overflow-y:auto;border:1px solid var(--border);font-family:var(--font-mono);font-size:10.5px;padding:6px;background:var(--bg-paper-2)">`
                + (res.users || []).map(u => `<div style="padding:3px 0;border-bottom:1px dashed var(--border-soft)"><strong>${esc(u.username)}</strong> (${esc(u.role)}) · <code>${esc(u.db_file)}</code></div>`).join("")
                + `</div>`;
            } catch (err) { toast(err.message, "error"); }
          };
        }
        dlg.querySelector("#btn-logout").onclick = async () => {
          try { await window.Api.logout(); closeModal(); toast("Signed out"); await reload(true); }
          catch (err) { toast(err.message, "error"); }
        };
        dlg.querySelector("#prof-form").onsubmit = async (e) => {
          e.preventDefault();
          try {
            await window.Api.updateProfile({
              display_name: dlg.querySelector("#prof-name").value.trim(),
              shop_name: dlg.querySelector("#prof-shop").value.trim()
            });
            closeModal();
            flashSaved();
            toast("Profile updated!", "good");
            await reload(true);
          } catch (err) { toast(err.message, "error"); }
        };
      });
      return;
    }

    let mode = "login";
    function drawAuth(dlg) {
      dlg.innerHTML = `
        <div class="receipt-header">
          <div>
            <div class="micro-label" style="color:var(--ink-muted-dark)">OFFLINE SQLITE ACCOUNT</div>
            <div style="font-size:16px;font-weight:800;font-family:var(--font-mono)">${mode === "login" ? "Sign In" : "Create Account"}</div>
          </div>
          <button class="btn-icon" id="auth-close" style="background:transparent;color:#fff;border-color:rgba(255,255,255,0.3)">×</button>
        </div>
        <div style="padding:10px 12px 0">
          <div class="seg-group">
            <button type="button" class="seg-btn ${mode === "login" ? "active" : ""}" data-am="login">LOGIN</button>
            <button type="button" class="seg-btn ${mode === "signup" ? "active" : ""}" data-am="signup">SIGN UP</button>
          </div>
        </div>
        <form id="auth-form">
          <div class="popover-body">
            ${mode === "signup" ? `
              <div class="form-grid-2">
                <div class="field"><label>Your Name *</label><input class="input" id="au-disp" required placeholder="e.g., Sayan" /></div>
                <div class="field"><label>Shop Name</label><input class="input" id="au-shop" value="${esc(state.settings.shop_name || "ASHBORN RETAIL")}" /></div>
              </div>` : ""}
            <div class="field"><label>Username *</label><input class="input" id="au-user" required autocomplete="username" placeholder="owner" /></div>
            <div class="field"><label>Password *</label><input class="input" id="au-pass" type="password" required autocomplete="current-password" placeholder="••••••" /></div>
            <div style="font-size:11px;color:var(--ink-muted)">Stored securely with salted PBKDF2 hash inside your local SQLite database. Signing in enables personalized news &amp; reminders.</div>
          </div>
          <div class="popover-foot">
            <button type="button" class="btn" id="auth-cancel">CANCEL</button>
            <button type="submit" class="btn btn-accent">${mode === "login" ? "SIGN IN" : "CREATE ACCOUNT"}</button>
          </div>
        </form>
      `;
      dlg.querySelector("#auth-close").onclick = closeModal;
      dlg.querySelector("#auth-cancel").onclick = closeModal;
      dlg.querySelectorAll("[data-am]").forEach(b => b.onclick = () => { mode = b.dataset.am; drawAuth(dlg); });
      dlg.querySelector("#au-user").focus();
      dlg.querySelector("#auth-form").onsubmit = async (e) => {
        e.preventDefault();
        try {
          if (mode === "login") {
            await window.Api.login({
              username: dlg.querySelector("#au-user").value.trim(),
              password: dlg.querySelector("#au-pass").value
            });
            toast("Signed in! Custom ticker unlocked.", "good");
          } else {
            await window.Api.signup({
              username: dlg.querySelector("#au-user").value.trim(),
              password: dlg.querySelector("#au-pass").value,
              display_name: dlg.querySelector("#au-disp").value.trim(),
              shop_name: dlg.querySelector("#au-shop").value.trim()
            });
            toast("Account created & signed in!", "good");
          }
          closeModal();
          await reload(true);
        } catch (err) { toast(err.message, "error"); }
      };
    }

    openModal("", (dlg) => drawAuth(dlg));
  }

  /* File menu actions */
  function bindFileMenu() {
    const btn = document.getElementById("btn-file-menu");
    const menu = document.getElementById("file-dropdown");

    const closeMenu = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    btn.onclick = (e) => {
      e.stopPropagation();
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      btn.setAttribute("aria-expanded", String(willOpen));
    };
    document.addEventListener("click", (e) => {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) closeMenu();
    });

    const importInp = document.getElementById("hidden-import-input");
    importInp.onchange = async () => {
      const f = importInp.files && importInp.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const obj = JSON.parse(text);
        const ok = await confirmDialog("Import JSON Backup?", "This will replace your current database contents with the selected backup file.", "IMPORT NOW", true);
        if (ok) {
          await window.Api.importJson(obj);
          toast("Backup imported into SQLite!", "good");
          await reload(true);
        }
      } catch (err) { toast("Import failed: " + err.message, "error"); }
      importInp.value = "";
    };

    menu.querySelectorAll("[data-file-action]").forEach(item => {
      item.onclick = async () => {
        closeMenu();
        const act = item.dataset.fileAction;
        if (act === "quick-sale") window.SalesView.openAddSalePopover(btn);
        else if (act === "quick-product") window.ProductView.openAddProductPopover(btn);
        else if (act === "edit-news") openNewsPopover(document.getElementById("ticker-bar"));
        else if (act === "backup-db") {
          try { const r = await window.Api.backupDb(); toast(`Backup saved: ${r.file}`, "good"); }
          catch (err) { toast(err.message, "error"); }
        }
        else if (act === "export-sales-csv" || act === "export-products-csv" || act === "export-json") {
          const kind = act === "export-sales-csv" ? "sales" : (act === "export-products-csv" ? "products" : "json");
          if (window.Api.getMode() === "sqlite") {
            const path = kind === "json" ? "/api/export/json" : `/api/export/csv?type=${kind}`;
            window.open(window.Api.downloadUrl(path), "_blank");
          } else {
            const exp = window.Api.exportLocalData(kind);
            const blob = new Blob([exp.content], { type: exp.mime });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = exp.filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast(`Downloaded ${exp.filename}`, "good");
          }
        }
        else if (act === "import-json") importInp.click();
        else if (act === "print") window.print();
        else if (act === "reset-demo") {
          const ok = await confirmDialog("Reload Demo Data?", "Current products, sales, and adjustments will be replaced with sample offline retail data.", "RELOAD DEMO", true);
          if (ok) { await window.Api.resetData("demo"); toast("Demo dataset loaded", "good"); await reload(true); }
        }
        else if (act === "reset-empty") {
          const ok = await confirmDialog("Clear All Data?", "This permanently removes all products, sales, adjustments, and notes so you can start completely fresh.", "CLEAR ALL", true);
          if (ok) { await window.Api.resetData("empty"); toast("Workspace cleared — ready for your real data!"); await reload(true); }
        }
      };
    });
  }

  function bindGlobalEvents() {
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    document.getElementById("btn-undo").onclick = doUndo;
    document.getElementById("btn-redo").onclick = doRedo;
    document.getElementById("btn-account").onclick = openAuthModal;
    document.getElementById("ticker-bar").onclick = (e) => openNewsPopover(e.currentTarget);
    document.getElementById("btn-ticker-edit").onclick = (e) => { e.stopPropagation(); openNewsPopover(document.getElementById("ticker-bar")); };

    document.getElementById("btn-date-prev").onclick = () => setDate(shiftDate(state.date, -1));
    document.getElementById("btn-date-next").onclick = () => setDate(shiftDate(state.date, 1));
    document.getElementById("active-date-input").onchange = (e) => setDate(e.target.value);

    document.getElementById("btn-toggle-sidebar").onclick = () => {
      document.getElementById("sidebar").classList.toggle("collapsed");
    };
    document.getElementById("btn-fullscreen").onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    };
    document.getElementById("btn-quick-print").onclick = () => window.print();

    // Global keyboard shortcuts (Undo/Redo, Quick Add, Calculator keys)
    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select";

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey && !typing) {
        e.preventDefault(); doUndo(); return;
      }
      if (((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) && !typing) {
        e.preventDefault(); doRedo(); return;
      }
      if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault(); window.SalesView.openAddSalePopover(document.getElementById("btn-file-menu")); return;
      }
      if (e.altKey && e.key.toLowerCase() === "p") {
        e.preventDefault(); window.ProductView.openAddProductPopover(document.getElementById("btn-file-menu")); return;
      }
      if (state.activeTab === "calculator" && !typing && document.getElementById("modal-backdrop").hidden && document.getElementById("popover-card").hidden) {
        window.CalculatorView.handleKey(e);
      }
    });

    bindFileMenu();
  }

  window.App = { reload, switchTab, setDate, doUndo, doRedo, applyThemeSettings };

  // Capture PWA install prompt immediately on load so 1-tap download is always ready
  window.__bhInstallPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    window.__bhInstallPrompt = e;
  });

  // Tag ONLY installed standalone mobile app launches (never affects the regular website)
  function markStandaloneMode() {
    const isStandalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
    document.documentElement.classList.toggle("is-standalone-app", !!isStandalone);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    markStandaloneMode();
    injectChromeIcons();
    bindGlobalEvents();
    if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    await reload(true);
  });
})();

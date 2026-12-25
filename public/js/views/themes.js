/* Tab 7: Themes — 6 built-in themes (Ledger Acid video theme + Wireframe Blue), accent & prefs */
(function () {
  const { state, esc, toast, flashSaved } = window.Store;

  const THEMES = [
    { id: "ledger-acid", name: "Ledger Acid (Video Theme)", sub: "Drafting gray, lime & obsidian", bg: "#c1c2be", side: "#b6b7b3", accent: "#d7f232", card: "#f3f2ea", dark: "#1b1d19" },
    { id: "wireframe-blue", name: "Wireframe Blue (Ref Pic)", sub: "Gray frame + blue ledger cells", bg: "#7292bd", side: "#7c7e82", accent: "#dbeafe", card: "#6d8db8", dark: "#121822" },
    { id: "midnight-terminal", name: "Midnight Terminal", sub: "Dark obsidian + electric lime", bg: "#121412", side: "#181a17", accent: "#d7f232", card: "#232721", dark: "#0c0e0b" },
    { id: "paper-ledger", name: "Paper Ledger", sub: "Warm ivory + forest ink + gold", bg: "#eee9dc", side: "#e3ddcc", accent: "#d9a01b", card: "#ffffff", dark: "#1c352d" },
    { id: "drafting-cyan", name: "Drafting Cyan", sub: "Cool slate blueprint + cyan", bg: "#cad4de", side: "#b9c6d3", accent: "#0ea5e9", card: "#f4f8fb", dark: "#102438" },
    { id: "charcoal-amber", name: "Charcoal Amber", sub: "Warm graphite + amber highlights", bg: "#1f1d1a", side: "#25221e", accent: "#f59e0b", card: "#322e28", dark: "#12110e" }
  ];

  const ACCENTS = ["#d7f232", "#0ea5e9", "#f59e0b", "#22c55e", "#f43f5e", "#a78bfa", "#dbeafe", "#d9a01b"];

  function render(root, contextActions) {
    const st = state.settings;
    contextActions.innerHTML = `<button class="btn btn-sm" id="thm-reset-accent">RESET DEFAULT STYLE</button>`;

    root.innerHTML = `
      <section class="card card-paper">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">VISUAL PRESETS · AUTO-SAVED TO SQLITE</span>
            <span class="card-title">Choose Workspace Theme</span>
          </div>
          <span class="badge badge-accent">${esc(st.theme || "ledger-acid").toUpperCase()}</span>
        </div>
        <div class="card-body">
          <div class="theme-grid">
            ${THEMES.map(t => `
              <div class="theme-card ${st.theme === t.id ? "active" : ""}" data-pick-theme="${t.id}">
                <div class="theme-preview" style="background:${t.bg}">
                  <div class="tp-side" style="background:${t.side}">
                    <div class="tp-bar" style="background:${t.accent}"></div>
                    <div class="tp-bar" style="background:rgba(0,0,0,0.2)"></div>
                    <div class="tp-bar" style="background:rgba(0,0,0,0.2)"></div>
                  </div>
                  <div class="tp-main" style="background:${t.bg}">
                    <div class="tp-card" style="background:${t.dark};border-top:3px solid ${t.accent}"></div>
                    <div class="tp-card" style="background:${t.card}"></div>
                  </div>
                </div>
                <div class="theme-meta">
                  <div>
                    <div style="font-weight:700;font-size:12.5px">${esc(t.name)}</div>
                    <div class="prod-sku">${esc(t.sub)}</div>
                  </div>
                  ${st.theme === t.id ? '<span class="badge badge-accent">ACTIVE</span>' : ""}
                </div>
              </div>`).join("")}
          </div>
        </div>
      </section>

      <section class="home-bottom-grid">
        <div class="card">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">APPEARANCE &amp; ACCENT</span>
              <span class="card-title">Fine-Tune Display</span>
            </div>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:12px">
            <div class="field">
              <label>Custom Accent Highlight</label>
              <div class="swatch-row">
                ${ACCENTS.map(c => `<button type="button" class="swatch-btn" data-acc="${c}" style="background:${c}" title="${c}"></button>`).join("")}
                <input type="color" id="thm-accent-picker" value="${esc(st.accent || "#d7f232")}" title="Pick custom accent color" style="width:36px;height:28px;border:1px solid var(--border);background:none;cursor:pointer" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label>Drafting Grid Background</label>
                <select class="select" id="thm-grid">
                  <option value="1" ${st.show_grid !== "0" ? "selected" : ""}>Show Grid Lines</option>
                  <option value="0" ${st.show_grid === "0" ? "selected" : ""}>Solid Clean Surface</option>
                </select>
              </div>
              <div class="field">
                <label>Table Row Density</label>
                <select class="select" id="thm-density">
                  <option value="comfortable" ${st.density !== "compact" ? "selected" : ""}>Comfortable</option>
                  <option value="compact" ${st.density === "compact" ? "selected" : ""}>Compact (More Rows)</option>
                </select>
              </div>
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label>News Ticker Direction</label>
                <select class="select" id="thm-tdir">
                  <option value="ltr" ${st.ticker_dir !== "rtl" ? "selected" : ""}>Left → Right (Right Moving)</option>
                  <option value="rtl" ${st.ticker_dir === "rtl" ? "selected" : ""}>Right → Left (Classic)</option>
                </select>
              </div>
              <div class="field">
                <label>News Ticker Speed</label>
                <select class="select" id="thm-tspeed">
                  <option value="slow" ${(!st.ticker_speed || st.ticker_speed === "slow") ? "selected" : ""}>Slow (Calm)</option>
                  <option value="normal" ${st.ticker_speed === "normal" ? "selected" : ""}>Normal</option>
                  <option value="fast" ${st.ticker_speed === "fast" ? "selected" : ""}>Fast</option>
                  <option value="paused" ${st.ticker_speed === "paused" ? "selected" : ""}>Paused</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">BUSINESS PREFERENCES</span>
              <span class="card-title">Shop Name, Currency &amp; Rules</span>
            </div>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
            <div class="field">
              <label>Shop / Business Name</label>
              <input class="input" id="thm-shop" value="${esc(st.shop_name || "ASHBORN RETAIL")}" />
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label>Currency Symbol</label>
                <select class="select" id="thm-currency">
                  ${["₹", "$", "€", "£", "৳", "¥", "Rs."].map(sym => `<option value="${sym}" ${st.currency === sym ? "selected" : ""}>${sym}</option>`).join("")}
                </select>
              </div>
              <div class="field">
                <label>Negative Stock Rule</label>
                <select class="select" id="thm-neg">
                  <option value="0" ${st.allow_negative_stock !== "1" ? "selected" : ""}>Block Overselling</option>
                  <option value="1" ${st.allow_negative_stock === "1" ? "selected" : ""}>Allow Negative Stock</option>
                </select>
              </div>
            </div>
            <div class="prod-sku" style="padding:8px;background:var(--bg-paper);border:1px solid var(--border-soft)">
              Database: <strong>${esc(state.engine)} ${esc(state.sqliteVersion)}</strong><br>
              Path: <span class="mono">${esc(state.dbPath)}</span>
            </div>
            <button class="btn btn-accent" id="thm-save-biz">SAVE PREFERENCES</button>
          </div>
        </div>
      </section>
    `;

    const applyAndSave = async (patch) => {
      try {
        await window.Api.saveSettings(patch);
        Object.assign(state.settings, patch);
        window.App.applyThemeSettings();
        flashSaved();
        render(root, contextActions);
      } catch (err) { toast(err.message, "error"); }
    };

    root.querySelectorAll("[data-pick-theme]").forEach(card => {
      card.onclick = () => {
        const picked = THEMES.find(x => x.id === card.dataset.pickTheme);
        if (!picked) return;
        applyAndSave({ theme: picked.id, accent: picked.accent });
        toast(`Applied "${picked.name}"`, "good");
      };
    });

    root.querySelectorAll("[data-acc]").forEach(sw => {
      sw.onclick = () => { applyAndSave({ accent: sw.dataset.acc }); toast("Accent updated"); };
    });
    root.querySelector("#thm-accent-picker").onchange = (e) => applyAndSave({ accent: e.target.value });
    root.querySelector("#thm-grid").onchange = (e) => applyAndSave({ show_grid: e.target.value });
    root.querySelector("#thm-density").onchange = (e) => applyAndSave({ density: e.target.value });
    root.querySelector("#thm-tdir").onchange = (e) => applyAndSave({ ticker_dir: e.target.value });
    root.querySelector("#thm-tspeed").onchange = (e) => applyAndSave({ ticker_speed: e.target.value });

    root.querySelector("#thm-save-biz").onclick = () => {
      applyAndSave({
        shop_name: root.querySelector("#thm-shop").value.trim() || "ASHBORN RETAIL",
        currency: root.querySelector("#thm-currency").value,
        allow_negative_stock: root.querySelector("#thm-neg").value
      });
      toast("Business preferences saved!", "good");
    };

    contextActions.querySelector("#thm-reset-accent").onclick = () => {
      applyAndSave({ theme: "ledger-acid", accent: "#d7f232", show_grid: "1", density: "comfortable", ticker_dir: "ltr", ticker_speed: "normal" });
      toast("Reset to Ledger Acid default theme");
    };
  }

  window.ThemesView = { render };
})();

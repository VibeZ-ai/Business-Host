/* Tab 1: Homepage — Minimal & clean: Queue/News bar, 3 KPIs, Today Qty Chart, MoM Profit Graph */
(function () {
  const { state, esc, money, num, toast, flashSaved } = window.Store;

  function render(root, contextActions) {
    const s = state.summary || {};
    const td = s.today || {};
    const tm = s.this_month || {};
    const lm = s.last_month || {};
    const cmp = s.comparison || {};
    const topToday = s.top_today || [];
    const lowStock = s.low_stock || [];

    const isToday = state.date === state.today;
    const dayLabel = isToday ? "TODAY" : state.date;

    const deltaMtd = Number(cmp.profit_delta_mtd || 0);
    const pctMtd = Number(cmp.profit_pct_mtd || 0);
    const deltaUp = deltaMtd >= 0;

    // Show top queue item highlighted + compact list below
    const activeNews = (state.news || []).filter(n => !n.is_done);
    const topItem = activeNews.find(n => n.is_pinned) || activeNews[0] || null;
    const newsRows = state.news.slice(0, 6).map(n => {
      const isTop = topItem && n.id === topItem.id;
      return `
        <div class="news-item ${n.is_done ? "done" : ""}" data-nid="${n.id}" style="${isTop ? "border-left:3px solid var(--accent);background:var(--accent-soft);" : ""}">
          <span class="badge ${isTop ? "badge-accent" : "badge-muted"}">${isTop ? "TOP" : esc(n.tag || "NOTE")}</span>
          <span class="news-item-msg">${esc(n.message)}</span>
          <span class="news-item-actions">
            <button class="btn-icon" data-nact="done" title="${n.is_done ? "Restore" : "Done"}">${Icons.get("check")}</button>
            <button class="btn-icon del" data-nact="del" title="Delete">${Icons.get("trash")}</button>
          </span>
        </div>`;
    }).join("") || `<div style="font-size:12px;color:var(--ink-muted);padding:6px 0">No messages queued yet. Post a note to display it on the top moving bar.</div>`;

    root.innerHTML = `
      <!-- Minimal Top Queue / News Section -->
      <section class="card card-paper">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">TOP QUEUE · DISPLAYED IN MOVING BAR</span>
            <span class="card-title">News &amp; Reminders</span>
          </div>
          <span class="badge badge-muted">${activeNews.length} IN QUEUE</span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:8px">
          <form id="home-news-form" class="news-form-row" style="grid-template-columns:1fr auto">
            <input class="input" id="home-news-input" type="text" placeholder="Add a reminder or note (newest pinned shows on the top bar)…" maxlength="220" required />
            <button class="btn btn-accent" type="submit">ADD TO QUEUE</button>
          </form>
          <div class="news-list" style="max-height:130px">${newsRows}</div>
        </div>
      </section>

      <!-- Main Charts: Profit vs Last Month + Today's Product Quantities -->
      <section class="home-charts-grid">
        <div class="card card-dark">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label" style="color:var(--ink-muted-dark)">PROFIT OVER SALES</span>
              <span class="card-title">${esc(cmp.this_month_label || "This Month")} vs ${esc(cmp.last_month_label || "Last Month")}</span>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${state.ui.momMode === "cum-profit" ? "active" : ""}" data-mom="cum-profit">CUM.</button>
              <button class="seg-btn ${state.ui.momMode === "daily-profit" ? "active" : ""}" data-mom="daily-profit">DAILY</button>
              <button class="seg-btn ${state.ui.momMode === "rev-vs-profit" ? "active" : ""}" data-mom="rev-vs-profit">P/S</button>
            </div>
          </div>
          <div class="card-body">
            <div class="tally-compare">
              <div class="tally-box">
                <span class="micro-label">THIS MONTH</span>
                <div class="tally-box-val">${money(tm.total_profit)}</div>
                <div class="tally-box-sub">Sales ${money(tm.total_revenue)}</div>
              </div>
              <div class="tally-box">
                <span class="micro-label">LAST MONTH</span>
                <div class="tally-box-val">${money(lm.total_profit)}</div>
                <div class="tally-box-sub">Sales ${money(lm.total_revenue)}</div>
              </div>
              <div class="tally-box">
                <span class="micro-label">VS LAST MONTH</span>
                <div class="tally-box-val ${deltaUp ? "tally-up" : "tally-down"}">${deltaUp ? "▲" : "▼"} ${pctMtd > 0 ? "+" : ""}${pctMtd}%</div>
                <div class="tally-box-sub">${money(deltaMtd, true)}</div>
              </div>
            </div>
            <div class="chart-host" id="home-mom-chart"></div>
          </div>
        </div>

        <div class="card card-paper">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">${esc(dayLabel)} · QUANTITY SOLD</span>
              <span class="card-title">Products Chart</span>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${state.ui.todayChartMode === "bar" ? "active" : ""}" data-tchart="bar">BAR</button>
              <button class="seg-btn ${state.ui.todayChartMode === "donut" ? "active" : ""}" data-tchart="donut">DONUT</button>
            </div>
          </div>
          <div class="card-body">
            <div class="chart-host" id="home-today-chart"></div>
          </div>
        </div>
      </section>
    `;

    window.Charts.renderMomChart(root.querySelector("#home-mom-chart"), s.mom_series || [], cmp, state.ui.momMode);
    window.Charts.renderTodayProductsChart(root.querySelector("#home-today-chart"), topToday, state.ui.todayChartMode);

    root.querySelector("#home-news-form").onsubmit = async (e) => {
      e.preventDefault();
      const msg = root.querySelector("#home-news-input").value.trim();
      if (!msg) return;
      try {
        await window.Api.createNews({ tag: "NEWS", message: msg, is_pinned: true });
        flashSaved();
        toast("Added to top ticker queue!", "good", true);
        await window.App.reload();
      } catch (err) { toast(err.message, "error"); }
    };

    root.querySelectorAll("[data-nact]").forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.closest("[data-nid]").dataset.nid);
        const item = state.news.find(x => x.id === id);
        if (!item) return;
        try {
          if (btn.dataset.nact === "done") await window.Api.updateNews(id, { is_done: !item.is_done });
          else await window.Api.deleteNews(id);
          flashSaved();
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      };
    });

    root.querySelectorAll("[data-mom]").forEach(btn => {
      btn.onclick = () => {
        state.ui.momMode = btn.dataset.mom;
        root.querySelectorAll("[data-mom]").forEach(b => b.classList.toggle("active", b === btn));
        window.Charts.renderMomChart(root.querySelector("#home-mom-chart"), s.mom_series || [], cmp, state.ui.momMode);
      };
    });

    root.querySelectorAll("[data-tchart]").forEach(btn => {
      btn.onclick = () => {
        state.ui.todayChartMode = btn.dataset.tchart;
        root.querySelectorAll("[data-tchart]").forEach(b => b.classList.toggle("active", b === btn));
        window.Charts.renderTodayProductsChart(root.querySelector("#home-today-chart"), topToday, state.ui.todayChartMode);
      };
    });
  }

  window.HomepageView = { render };
})();

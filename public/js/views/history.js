/* Tab 6: History — Multi-day ledger, MoM summary, bargains audit & CSV/JSON exports */
(function () {
  const { state, esc, money, num, toast } = window.Store;

  function render(root, contextActions) {
    const s = state.summary || {};
    const ledger = s.daily_ledger || [];
    const bargains = s.bargains || [];
    const tm = s.this_month || {};
    const lm = s.last_month || {};
    const cmp = s.comparison || {};

    contextActions.innerHTML = `
      <button class="btn btn-sm" id="hist-sales-csv">SALES CSV</button>
      <button class="btn btn-sm" id="hist-prod-csv">PRODUCTS CSV</button>
      <button class="btn btn-sm btn-accent" id="hist-json-btn">BACKUP JSON</button>
    `;

    root.innerHTML = `
      <section class="home-charts-grid" style="grid-template-columns:1fr 1fr">
        <div class="card card-dark">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label" style="color:var(--ink-muted-dark)">CURRENT MONTH</span>
              <span class="card-title">${esc(cmp.this_month_label || "This Month")}</span>
            </div>
            <span class="badge badge-accent">${tm.margin_pct || 0}% MARGIN</span>
          </div>
          <div class="card-body tally-compare" style="margin-bottom:0">
            <div class="tally-box"><span class="micro-label">SALES</span><div class="tally-box-val">${money(tm.total_revenue)}</div></div>
            <div class="tally-box"><span class="micro-label">PROFIT</span><div class="tally-box-val" style="color:var(--accent)">${money(tm.total_profit)}</div></div>
            <div class="tally-box"><span class="micro-label">UNITS</span><div class="tally-box-val">${num(tm.total_qty)}</div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">PREVIOUS MONTH</span>
              <span class="card-title">${esc(cmp.last_month_label || "Last Month")}</span>
            </div>
            <span class="badge badge-muted">${lm.margin_pct || 0}% MARGIN</span>
          </div>
          <div class="card-body tally-compare" style="margin-bottom:0">
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">SALES</span><div class="tally-box-val" style="color:var(--ink)">${money(lm.total_revenue)}</div></div>
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">PROFIT</span><div class="tally-box-val" style="color:var(--good)">${money(lm.total_profit)}</div></div>
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">UNITS</span><div class="tally-box-val" style="color:var(--ink)">${num(lm.total_qty)}</div></div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">LAST 60 DAYS</span>
            <span class="card-title">Daily Sales &amp; Profit Ledger (click a date to open)</span>
          </div>
          <button class="btn btn-sm" id="hist-backup-db">SAVE .DB SNAPSHOT</button>
        </div>
        <div class="table-scroll">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Date</th>
                <th class="center">Items</th>
                <th class="center">Qty Sold</th>
                <th class="right">Cost</th>
                <th class="right">Revenue</th>
                <th class="right">Bargains</th>
                <th class="right">Profit</th>
                <th class="center">Open</th>
              </tr>
            </thead>
            <tbody>
              ${ledger.length ? ledger.map(d => `
                <tr>
                  <td class="mono"><strong>${esc(d.date)}</strong>${d.date === state.today ? ' <span class="badge badge-accent">TODAY</span>' : ""}</td>
                  <td class="center num">${num(d.products_sold)}</td>
                  <td class="center num">${num(d.total_qty)}</td>
                  <td class="right num">${money(d.total_cost)}</td>
                  <td class="right num"><strong>${money(d.total_revenue)}</strong></td>
                  <td class="right num">${Number(d.bargain_discount) > 0 ? `<span class="badge badge-warn">−${money(d.bargain_discount)}</span>` : "—"}</td>
                  <td class="right num ${Number(d.total_profit) >= 0 ? "gain-pos" : "gain-neg"}">${money(d.total_profit, true)}</td>
                  <td class="center"><button class="btn btn-sm" data-open-date="${esc(d.date)}">VIEW →</button></td>
                </tr>`).join("") : `<tr><td colspan="8"><div class="empty-state">No historical sales found yet.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card card-paper">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">PRICE NEGOTIATION LOG</span>
            <span class="card-title">All Recent Bargained Sales</span>
          </div>
          <span class="badge badge-warn">${bargains.length} RECORD(S)</span>
        </div>
        <div class="table-scroll">
          <table class="ledger-table">
            <thead><tr><th>Date</th><th>Product</th><th class="center">Qty</th><th class="right">Store → Sold</th><th class="right">Discount Diff</th><th>Note</th></tr></thead>
            <tbody>
              ${bargains.length ? bargains.map(b => `
                <tr>
                  <td class="mono">${esc(b.sale_date)}</td>
                  <td><strong>${esc(b.product_name)}</strong></td>
                  <td class="center num">${b.quantity}</td>
                  <td class="right num"><span class="strike">${money(b.regular_price_snapshot)}</span> → <strong>${money(b.unit_sale_price)}</strong></td>
                  <td class="right num"><span class="badge badge-warn">−${money(b.diff_total)}</span></td>
                  <td>${esc(b.note || "—")}</td>
                </tr>`).join("") : `<tr><td colspan="6"><div class="empty-state">No bargained sales recorded yet.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    `;

    contextActions.querySelector("#hist-sales-csv").onclick = () => window.open(window.Api.downloadUrl("/api/export/csv?type=sales"), "_blank");
    contextActions.querySelector("#hist-prod-csv").onclick = () => window.open(window.Api.downloadUrl("/api/export/csv?type=products"), "_blank");
    contextActions.querySelector("#hist-json-btn").onclick = () => window.open(window.Api.downloadUrl("/api/export/json"), "_blank");

    root.querySelector("#hist-backup-db").onclick = async () => {
      try {
        const res = await window.Api.backupDb();
        toast(`Saved SQLite backup: ${res.file}`, "good");
      } catch (err) { toast(err.message, "error"); }
    };

    root.querySelectorAll("[data-open-date]").forEach(btn => {
      btn.onclick = () => window.App.setDate(btn.dataset.openDate, "sales");
    });
  }

  window.HistoryView = { render };
})();

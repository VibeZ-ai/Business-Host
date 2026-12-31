/* Tab 4: Manage — Today's calculated tally with quick +/- adjustments & closing slip receipt */
(function () {
  const { state, esc, money, num, toast, flashSaved, openModal, closeModal } = window.Store;

  function render(root, contextActions) {
    const s = state.summary || {};
    const td = s.today || {};
    const tm = s.this_month || {};
    const lm = s.last_month || {};
    const cmp = s.comparison || {};
    const rev = Number(td.total_revenue || 0);
    const cost = Number(td.total_cost || 0);
    const grossProfit = Number(td.total_profit || 0);
    const tAdd = Number(td.manage_add || 0);
    const tSub = Number(td.manage_sub || 0);
    const finalProfit = Number(td.adjusted_profit || 0);

    const adjRows = state.adjustments.length ? state.adjustments.map(a => `
      <tr data-aid="${a.id}">
        <td><span class="badge ${a.kind === "add" ? "badge-good" : "badge-bad"}">${a.kind === "add" ? "+ ADD" : "− SUB"}</span></td>
        <td>
          <strong>${esc(a.label)}</strong>
        </td>
        <td class="right num ${a.kind === "add" ? "gain-pos" : "gain-neg"}">${a.kind === "add" ? "+" : "−"}${money(a.amount)}</td>
        <td class="center">
          <button class="btn-icon del" data-aact="del" title="Delete adjustment (undoable)">${Icons.get("trash")}</button>
        </td>
      </tr>`).join("") : `<tr><td colspan="4"><div class="empty-state" style="padding:22px">No manual + / − adjustments logged for ${esc(state.date)}.</div></td></tr>`;

    root.innerHTML = `
      <!-- Current Month & Previous Month + CSV Export Buttons (moved from History) -->
      <section class="home-charts-grid" style="grid-template-columns:1fr 1fr">
        <div class="card card-dark">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label" style="color:var(--ink-muted-dark)">CURRENT MONTH</span>
              <span class="card-title">${esc(cmp.this_month_label || "This Month")}</span>
            </div>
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
          </div>
          <div class="card-body tally-compare" style="margin-bottom:0">
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">SALES</span><div class="tally-box-val" style="color:var(--ink)">${money(lm.total_revenue)}</div></div>
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">PROFIT</span><div class="tally-box-val" style="color:var(--good)">${money(lm.total_profit)}</div></div>
            <div class="tally-box" style="background:var(--bg-paper);color:var(--ink);border-color:var(--border-soft)"><span class="micro-label" style="color:var(--ink-muted)">UNITS</span><div class="tally-box-val" style="color:var(--ink)">${num(lm.total_qty)}</div></div>
          </div>
        </div>
      </section>

      <section class="manage-grid" style="grid-template-columns:1fr">
        <!-- Add Custom + / - Adjustment Form -->
        <div class="card">
          <div class="card-body">
            <form id="mng-form" style="display:flex;flex-direction:column;gap:9px">
              <div class="seg-group" style="align-self:flex-start">
                <button type="button" class="seg-btn active" id="mng-kind-sub" data-kind="sub">− MINUS</button>
                <button type="button" class="seg-btn" id="mng-kind-add" data-kind="add">+ ADD</button>
              </div>
              <input type="hidden" id="mng-kind" value="sub" />
              <div class="form-grid-2">
                <div class="field">
                  <label>Label / Reason *</label>
                  <input class="input" id="mng-label" placeholder="e.g., Transport, Bonus, Rent" required />
                </div>
                <div class="field">
                  <label>Amount (${esc(state.settings.currency || "₹")}) *</label>
                  <input class="input num" id="mng-amount" type="number" step="0.01" min="0.01" placeholder="100" required />
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap">
                <button class="btn btn-accent" type="submit" id="mng-submit-btn">− SAVE </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <!-- Adjustments Log Table -->
      <section class="card">
        <div class="table-scroll">
          <table class="ledger-table">
            <thead>
              <tr><th>Type</th><th>Label</th><th class="right">Amount</th><th class="center">Action</th></tr>
            </thead>
            <tbody>${adjRows}</tbody>
          </table>
        </div>
      </section>
    `;

    const setKind = (k) => {
      root.querySelector("#mng-kind").value = k;
      root.querySelector("#mng-kind-add").classList.toggle("active", k === "add");
      root.querySelector("#mng-kind-sub").classList.toggle("active", k === "sub");
      root.querySelector("#mng-submit-btn").textContent = k === "add" ? "+ SAVE " : "− SAVE ";
    };
    root.querySelector("#mng-kind-add").onclick = () => setKind("add");
    root.querySelector("#mng-kind-sub").onclick = () => setKind("sub");

    root.querySelector("#mng-form").onsubmit = async (e) => {
      e.preventDefault();
      const kind = root.querySelector("#mng-kind").value;
      const label = root.querySelector("#mng-label").value.trim();
      const amount = parseFloat(root.querySelector("#mng-amount").value);
      if (!label || !(amount > 0)) return;
      try {
        await window.Api.createAdjustment({ adj_date: state.date, kind, label, amount });
        flashSaved();
        toast(`Saved ${kind === "add" ? "+" : "−"}${money(amount)} (${label})`, "good", true);
        await window.App.reload();
      } catch (err) { toast(err.message, "error"); }
    };

    root.querySelectorAll('[data-aact="del"]').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.closest("[data-aid]").dataset.aid);
        try { await window.Api.deleteAdjustment(id); flashSaved(); toast("Adjustment deleted", "good", true); await window.App.reload(); }
        catch (err) { toast(err.message, "error"); }
      };
    });
  }

  function openClosingSlip() {
    const td = (state.summary || {}).today || {};
    openModal(`
      <div class="receipt-header">
        <div>
          <div class="micro-label" style="color:var(--ink-muted-dark)">DAILY SETTLEMENT RECEIPT</div>
          <div style="font-size:16px;font-weight:800;font-family:var(--font-mono)">${esc(state.settings.shop_name || "ASHBORN RETAIL")}</div>
          <div style="font-size:11px;color:var(--ink-muted-dark);font-family:var(--font-mono)">DATE: ${esc(state.date)}</div>
        </div>
        <span class="badge badge-accent">READY</span>
      </div>
      <div class="popover-body mono" style="font-size:12px">
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Total Units Sold (${num(td.distinct_products)} types)</span><strong>${num(td.total_qty)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Total Sales Collected</span><strong>${money(td.total_revenue)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Cost of Goods Sold</span><strong>−${money(td.total_cost)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Gross Profit</span><strong>${money(td.total_profit, true)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Manual Additions (+)</span><strong class="gain-pos">+${money(td.manage_add)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--border-strong)">
          <span>Manual Deductions (−)</span><strong class="gain-neg">−${money(td.manage_sub)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:10px;background:var(--bg-dark-card);color:var(--accent);font-size:16px;font-weight:800;margin-top:4px">
          <span>FINAL NET PROFIT</span><span>${money(td.adjusted_profit, true)}</span>
        </div>
      </div>
      <div class="popover-foot no-print">
        <button class="btn" id="slip-close">CLOSE</button>
        <button class="btn btn-accent" id="slip-print">PRINT SLIP</button>
      </div>
    `, (dlg) => {
      dlg.querySelector("#slip-close").onclick = closeModal;
      dlg.querySelector("#slip-print").onclick = () => window.print();
    });
  }

  window.ManageView = { render };
})();

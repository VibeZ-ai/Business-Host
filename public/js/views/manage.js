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
    const barg = Number(td.bargain_discount || 0);
    const grossProfit = Number(td.total_profit || 0);
    const tAdd = Number(td.manage_add || 0);
    const tSub = Number(td.manage_sub || 0);
    const finalProfit = Number(td.adjusted_profit || 0);

    const adjRows = state.adjustments.length ? state.adjustments.map(a => `
      <tr data-aid="${a.id}">
        <td><span class="badge ${a.kind === "add" ? "badge-good" : "badge-bad"}">${a.kind === "add" ? "+ ADD" : "− SUB"}</span></td>
        <td>
          <strong>${esc(a.label)}</strong>
          ${a.note ? `<div class="prod-sku">${esc(a.note)}</div>` : ""}
        </td>
        <td><span class="badge badge-muted">${esc(a.category)}</span></td>
        <td class="right num ${a.kind === "add" ? "gain-pos" : "gain-neg"}">${a.kind === "add" ? "+" : "−"}${money(a.amount)}</td>
        <td class="center">
          <button class="btn-icon del" data-aact="del" title="Delete adjustment (undoable)">${Icons.get("trash")}</button>
        </td>
      </tr>`).join("") : `<tr><td colspan="5"><div class="empty-state" style="padding:22px">No manual + / − adjustments logged for ${esc(state.date)}.</div></td></tr>`;

    root.innerHTML = `
      <!-- Current Month & Previous Month + CSV Export Buttons (moved from History) -->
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

      <section class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi-card hero">
          <span class="micro-label">FINAL ADJUSTED PROFIT</span>
          <span class="kpi-value">${money(finalProfit, true)}</span>
          <span class="kpi-foot">Calculated + Adds − Deductions</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">CALCULATED PROFIT</span>
          <span class="kpi-value">${money(grossProfit, true)}</span>
          <span class="kpi-foot">From ${num(td.entries)} sale entries</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">MANUAL ADDITIONS (+)</span>
          <span class="kpi-value gain-pos">+${money(tAdd)}</span>
          <span class="kpi-foot">Extra cash / bonus / tips</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">MANUAL DEDUCTIONS (−)</span>
          <span class="kpi-value gain-neg">−${money(tSub)}</span>
          <span class="kpi-foot">Expenses / bills / breakage</span>
        </div>
      </section>

      <section class="manage-grid">
        <!-- Left: Live Calculated Breakdown with quick +/- buttons -->
        <div class="card card-paper">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">LIVE CALCULATED SUMMARY · ${esc(state.date)}</span>
              <span class="card-title">Today's Calculated Data (+ / −)</span>
            </div>
            <span class="badge badge-accent">NON-DESTRUCTIVE AUDIT</span>
          </div>
          <div>
            <div class="calc-row">
              <div>
                <strong>Total Sales Revenue</strong>
                <div class="prod-sku">${num(td.total_qty)} units · ${num(td.distinct_products)} product types</div>
              </div>
              <div class="num" style="font-size:16px;font-weight:800">${money(rev)}</div>
              <div class="calc-row-btns">
                <button class="btn btn-sm" data-quick-kind="add" data-quick-label="Extra Cash Sale">+ ADD</button>
                <button class="btn btn-sm btn-danger" data-quick-kind="sub" data-quick-label="Cash Refund">− SUB</button>
              </div>
            </div>
            <div class="calc-row">
              <div>
                <strong>Total Product Cost Basis</strong>
                <div class="prod-sku">Linked from Product tab cost prices</div>
              </div>
              <div class="num" style="font-size:16px;font-weight:700">−${money(cost)}</div>
              <div class="calc-row-btns">
                <button class="btn btn-sm btn-danger" data-quick-kind="sub" data-quick-label="Extra Stock Cost">− EXPENSE</button>
              </div>
            </div>
            <div class="calc-row">
              <div>
                <strong>Bargain Discounts Given</strong>
                <div class="prod-sku">${num(td.bargain_count)} negotiated line(s) (master prices safe)</div>
              </div>
              <div class="num" style="font-size:15px;font-weight:700;color:var(--warn)">−${money(barg)}</div>
              <div class="calc-row-btns">
                <button class="btn btn-sm" data-quick-jump="sales">INSPECT →</button>
              </div>
            </div>
            <div class="calc-row">
              <div>
                <strong>Gross Profit (Revenue − Cost)</strong>
                <div class="prod-sku">Profit Margin: ${td.margin_pct || 0}%</div>
              </div>
              <div class="num ${grossProfit >= 0 ? "gain-pos" : "gain-neg"}" style="font-size:16px;font-weight:800">${money(grossProfit, true)}</div>
              <div class="calc-row-btns">
                <button class="btn btn-sm" data-quick-step="+50">+50</button>
                <button class="btn btn-sm" data-quick-step="+100">+100</button>
                <button class="btn btn-sm btn-danger" data-quick-step="-50">−50</button>
                <button class="btn btn-sm btn-danger" data-quick-step="-100">−100</button>
              </div>
            </div>
            <div class="calc-row" style="background:var(--bg-dark-card);color:var(--ink-on-dark)">
              <div>
                <strong style="color:var(--ink-on-dark)">Final Adjusted Net Profit</strong>
                <div class="prod-sku" style="color:var(--ink-muted-dark)">Gross + (${money(tAdd)}) − (${money(tSub)})</div>
              </div>
              <div class="num" style="font-size:20px;font-weight:800;color:var(--accent)">${money(finalProfit, true)}</div>
              <div><button class="btn btn-sm btn-accent" id="mng-slip-inline">SLIP</button></div>
            </div>
          </div>
        </div>

        <!-- Right: Add Custom + / - Adjustment Form -->
        <div class="card">
          <div class="card-head">
            <div class="card-title-group">
              <span class="micro-label">MANUAL ENTRY</span>
              <span class="card-title">Add or Subtract Amount</span>
            </div>
          </div>
          <div class="card-body">
            <form id="mng-form" style="display:flex;flex-direction:column;gap:9px">
              <div class="seg-group" style="align-self:flex-start">
                <button type="button" class="seg-btn active" id="mng-kind-add" data-kind="add">+ ADD (INCOME / PLUS)</button>
                <button type="button" class="seg-btn" id="mng-kind-sub" data-kind="sub">− SUBTRACT (EXPENSE / MINUS)</button>
              </div>
              <input type="hidden" id="mng-kind" value="add" />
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
              <div class="form-grid-2">
                <div class="field">
                  <label>Category</label>
                  <select class="select" id="mng-cat">
                    <option>Extra Income</option>
                    <option>Expense</option>
                    <option>Transport</option>
                    <option>Staff / Wages</option>
                    <option>Rent / Utility</option>
                    <option>Breakage / Loss</option>
                    <option>Rounding</option>
                    <option>Other</option>
                  </select>
                </div>
                <div class="field">
                  <label>Note (optional)</label>
                  <input class="input" id="mng-note" placeholder="Short note…" />
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <div style="display:flex;gap:4px">
                  ${[10, 50, 100, 500].map(v => `<button type="button" class="btn btn-sm" data-preset="${v}">${v}</button>`).join("")}
                </div>
                <button class="btn btn-accent" type="submit" id="mng-submit-btn">+ SAVE ADJUSTMENT</button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <!-- Adjustments Log Table -->
      <section class="card">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">AUDIT TRAIL · ${esc(state.date)}</span>
            <span class="card-title">Logged Manual Adjustments</span>
          </div>
          <span class="badge badge-muted">${state.adjustments.length} ENTRY(IES)</span>
        </div>
        <div class="table-scroll">
          <table class="ledger-table">
            <thead>
              <tr><th>Type</th><th>Label &amp; Note</th><th>Category</th><th class="right">Amount</th><th class="center">Action</th></tr>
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
      root.querySelector("#mng-submit-btn").textContent = k === "add" ? "+ SAVE ADDITION" : "− SAVE DEDUCTION";
    };
    root.querySelector("#mng-kind-add").onclick = () => setKind("add");
    root.querySelector("#mng-kind-sub").onclick = () => setKind("sub");
    root.querySelectorAll("[data-preset]").forEach(b => b.onclick = () => { root.querySelector("#mng-amount").value = b.dataset.preset; });

    root.querySelectorAll("[data-quick-kind]").forEach(b => {
      b.onclick = () => {
        setKind(b.dataset.quickKind);
        root.querySelector("#mng-label").value = b.dataset.quickLabel;
        root.querySelector("#mng-amount").focus();
      };
    });

    root.querySelectorAll("[data-quick-step]").forEach(b => {
      b.onclick = async () => {
        const val = Number(b.dataset.quickStep);
        const kind = val >= 0 ? "add" : "sub";
        const amt = Math.abs(val);
        try {
          await window.Api.createAdjustment({
            adj_date: state.date, kind,
            label: kind === "add" ? `Quick +${amt} adjustment` : `Quick −${amt} adjustment`,
            category: "Rounding", amount: amt, note: "Quick stepper"
          });
          flashSaved();
          toast(`${kind === "add" ? "Added" : "Subtracted"} ${money(amt)}`, "good", true);
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      };
    });

    root.querySelectorAll("[data-quick-jump]").forEach(b => b.onclick = () => window.App.switchTab(b.dataset.quickJump));

    root.querySelector("#mng-form").onsubmit = async (e) => {
      e.preventDefault();
      const kind = root.querySelector("#mng-kind").value;
      const label = root.querySelector("#mng-label").value.trim();
      const amount = parseFloat(root.querySelector("#mng-amount").value);
      const category = root.querySelector("#mng-cat").value;
      const note = root.querySelector("#mng-note").value.trim();
      if (!label || !(amount > 0)) return;
      try {
        await window.Api.createAdjustment({ adj_date: state.date, kind, label, category, amount, note });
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

    const slipFn = () => openClosingSlip();
    root.querySelector("#mng-slip-inline").onclick = slipFn;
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
          <span>Gross Sales Collected</span><strong>${money(td.total_revenue)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--border)">
          <span>Bargain Discounts Given</span><strong>−${money(td.bargain_discount)}</strong>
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

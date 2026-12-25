/* Tab 2: Sales ("Sells") — Linked product rows, bargain pricing, compact Add dropdown, +/- qty & Cost vs Gain chart */
(function () {
  const { state, esc, money, num, toast, flashSaved, openPopover, closePopover, openModal, closeModal } = window.Store;

  function render(root, contextActions) {
    contextActions.innerHTML = `
      <button class="btn btn-accent" id="sales-add-btn">${Icons.get("plus")} ADD SALE</button>
    `;

    const q = (state.ui.salesSearch || "").toLowerCase();
    const flt = state.ui.salesFilter || "all";

    const filtered = state.sales.filter(r => {
      if (flt === "regular" && Number(r.is_bargain) === 1) return false;
      if (flt === "bargain" && Number(r.is_bargain) !== 1) return false;
      if (flt === "loss" && Number(r.total_gain) >= 0) return false;
      if (q) {
        const hay = `${r.product_name} ${r.product_sku} ${r.note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totQty = filtered.reduce((s, r) => s + Number(r.quantity || 0), 0);
    const totCost = filtered.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const totReg = filtered.reduce((s, r) => s + Number(r.total_regular || 0), 0);
    const totSale = filtered.reduce((s, r) => s + Number(r.total_sale || 0), 0);
    const totGain = filtered.reduce((s, r) => s + Number(r.total_gain || 0), 0);
    const totBargDiff = filtered.reduce((s, r) => s + (Number(r.is_bargain) === 1 ? Number(r.bargain_diff || 0) : 0), 0);

    const rowsHtml = filtered.length ? filtered.map(r => {
      const isBarg = Number(r.is_bargain) === 1;
      const gain = Number(r.total_gain || 0);
      return `
        <tr class="${isBarg ? "bargain-row" : ""}" data-sid="${r.id}">
          <td>
            <div class="prod-cell">
              <img class="prod-thumb" src="${esc(Icons.thumb(r.image_data_uri, r.product_sku || r.product_name))}" alt="${esc(r.product_name)}" />
              <div class="prod-name-wrap">
                <strong>${esc(r.product_name || "Deleted Product")}</strong>
                <span class="prod-sku">${esc(r.product_sku || "")} · Stock left: <strong>${r.current_stock ?? "?"}</strong> ${esc(r.product_unit || "")}</span>
                ${r.note ? `<span class="prod-sku" style="color:var(--info)">Note: ${esc(r.note)}</span>` : ""}
              </div>
            </div>
          </td>
          <td class="right num">${money(r.cost_price_snapshot)}</td>
          <td class="right num">
            ${isBarg
              ? `<span class="strike">${money(r.regular_price_snapshot)}</span><br><strong>${money(r.unit_sale_price)}</strong> <span class="badge badge-accent">BARGAIN</span>`
              : `<strong>${money(r.unit_sale_price)}</strong>`}
          </td>
          <td class="center">
            <div class="stepper">
              <button class="step-btn" data-sact="dec" title="Decrease qty (-1, restores +1 stock)">−</button>
              <input class="step-val" data-sact="qty-input" type="number" min="1" value="${r.quantity}" aria-label="Quantity sold" />
              <button class="step-btn" data-sact="inc" title="Increase qty (+1, deducts -1 stock)">+</button>
            </div>
          </td>
          <td class="right num">${money(r.total_cost)}</td>
          <td class="right num"><strong>${money(r.total_sale)}</strong>${isBarg ? `<div class="prod-sku">−${money(r.bargain_diff)} off</div>` : ""}</td>
          <td class="right num ${gain >= 0 ? "gain-pos" : "gain-neg"}">${money(gain, true)}</td>
          <td class="center" style="white-space:nowrap">
            <button class="btn-icon" data-sact="edit" title="Edit bargain price / note">${Icons.get("edit")}</button>
            <button class="btn-icon del" data-sact="del" title="Delete sale & restore stock">${Icons.get("trash")}</button>
          </td>
        </tr>`;
    }).join("") : `<tr><td colspan="8"><div class="empty-state"><strong>No sales recorded for ${esc(state.date)}</strong><span>Click <strong>+ ADD SALE</strong> above to pick a product, quantity, or bargain price.</span></div></td></tr>`;

    root.innerHTML = `
      <!-- KPI Strip for Sales Date -->
      <section class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi-card hero">
          <span class="micro-label">NET GAIN (PROFIT)</span>
          <span class="kpi-value">${money(totGain, true)}</span>
          <span class="kpi-foot">${totSale > 0 ? Math.round(totGain / totSale * 100) : 0}% profit margin</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">TOTAL ACTUAL SALE</span>
          <span class="kpi-value">${money(totSale)}</span>
          <span class="kpi-foot">${num(totQty)} units across ${filtered.length} row(s)</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">TOTAL COST BASIS</span>
          <span class="kpi-value">${money(totCost)}</span>
          <span class="kpi-foot">Regular value: ${money(totReg)}</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">BARGAIN DIFFERENCE</span>
          <span class="kpi-value">${money(totBargDiff)}</span>
          <span class="kpi-foot">Master product prices untouched</span>
        </div>
      </section>

      <!-- Cost vs Gain Visual Chart (one product after another) -->
      <section class="card card-paper">
        <div class="card-head">
          <div class="card-title-group">
            <span class="micro-label">PRODUCT-BY-PRODUCT CHART</span>
            <span class="card-title">Total Cost vs Total Sale &amp; Gain (${esc(state.date)})</span>
          </div>
          <span class="badge badge-muted">${filtered.length} ITEM(S)</span>
        </div>
        <div id="sales-cost-gain-chart"></div>
      </section>

      <!-- Main Sales Ledger Table -->
      <section class="card">
        <div class="toolbar">
          <div class="toolbar-left">
            <input class="input" id="sales-search" type="search" placeholder="Search sold product or note…" value="${esc(state.ui.salesSearch)}" style="width:230px" />
            <div class="seg-group">
              <button class="seg-btn ${flt === "all" ? "active" : ""}" data-sf="all">ALL</button>
              <button class="seg-btn ${flt === "regular" ? "active" : ""}" data-sf="regular">REGULAR</button>
              <button class="seg-btn ${flt === "bargain" ? "active" : ""}" data-sf="bargain">BARGAIN</button>
              <button class="seg-btn ${flt === "loss" ? "active" : ""}" data-sf="loss">LOSS</button>
            </div>
          </div>
          <div class="toolbar-right">
            <button class="btn btn-sm" id="sales-export-btn">EXPORT CSV</button>
            <button class="btn btn-sm btn-accent" id="sales-add-btn-2">${Icons.get("plus")} ADD SALE</button>
          </div>
        </div>
        <div class="table-scroll">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Product (Linked)</th>
                <th class="right">Unit Cost</th>
                <th class="right">Sold Price</th>
                <th class="center">Qty (− / +)</th>
                <th class="right">Total Cost</th>
                <th class="right">Total Sale</th>
                <th class="right">Total Gain</th>
                <th class="center">Actions</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
            ${filtered.length ? `
              <tfoot>
                <tr>
                  <td>TOTAL (${filtered.length} entries)</td>
                  <td></td>
                  <td></td>
                  <td class="center">${num(totQty)}</td>
                  <td class="right">${money(totCost)}</td>
                  <td class="right">${money(totSale)}</td>
                  <td class="right" style="color:var(--accent)">${money(totGain, true)}</td>
                  <td></td>
                </tr>
              </tfoot>` : ""}
          </table>
        </div>
      </section>
    `;

    window.Charts.renderCostGainChart(root.querySelector("#sales-cost-gain-chart"), filtered);

    const addHandler = (e) => openAddSalePopover(e.currentTarget);
    contextActions.querySelector("#sales-add-btn").onclick = addHandler;
    root.querySelector("#sales-add-btn-2").onclick = addHandler;
    root.querySelector("#sales-export-btn").onclick = () => {
      window.open(window.Api.downloadUrl("/api/export/csv?type=sales"), "_blank");
    };

    const srch = root.querySelector("#sales-search");
    srch.oninput = () => {
      state.ui.salesSearch = srch.value;
      const pos = srch.selectionStart;
      render(root, contextActions);
      const next = root.querySelector("#sales-search");
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    };

    root.querySelectorAll("[data-sf]").forEach(btn => {
      btn.onclick = () => { state.ui.salesFilter = btn.dataset.sf; render(root, contextActions); };
    });

    root.querySelectorAll("[data-sact]").forEach(el => {
      const sid = Number(el.closest("[data-sid]").dataset.sid);
      const sale = state.sales.find(x => x.id === sid);
      if (!sale) return;
      const act = el.dataset.sact;

      if (act === "inc") {
        el.onclick = async () => {
          try {
            await window.Api.adjustSaleQty(sid, 1);
            flashSaved();
            await window.App.reload();
          } catch (err) { toast(err.message, "error"); }
        };
      } else if (act === "dec") {
        el.onclick = async () => {
          try {
            await window.Api.adjustSaleQty(sid, -1);
            flashSaved();
            toast(sale.quantity <= 1 ? "Sale removed & stock restored" : "Quantity updated (-1)", "good", true);
            await window.App.reload();
          } catch (err) { toast(err.message, "error"); }
        };
      } else if (act === "qty-input") {
        el.onchange = async () => {
          const val = Math.max(1, parseInt(el.value, 10) || 1);
          if (val === sale.quantity) return;
          try {
            await window.Api.updateSale(sid, { quantity: val });
            flashSaved();
            toast(`Quantity set to ${val}`, "good", true);
            await window.App.reload();
          } catch (err) { toast(err.message, "error"); el.value = sale.quantity; }
        };
      } else if (act === "edit") {
        el.onclick = () => openEditSaleModal(sale);
      } else if (act === "del") {
        el.onclick = async () => {
          try {
            await window.Api.deleteSale(sid);
            flashSaved();
            toast(`Deleted "${sale.product_name}" sale & restored +${sale.quantity} stock`, "good", true);
            await window.App.reload();
          } catch (err) { toast(err.message, "error"); }
        };
      }
    });
  }

  /* 2a. Compact Dropdown Add Sale Popup (with Bargain price override!) */
  function openAddSalePopover(anchorEl, preselectProductId) {
    if (!state.products.length) {
      toast("Add a product first in the Product tab!", "error");
      return;
    }

    let selectedId = preselectProductId || state.products[0].id;
    let qty = 1;
    let searchTerm = "";
    let customPrice = null; // null means use product.store_price

    const html = `
        <div class="popover-head">
          <div>
            <div class="micro-label">SALES ENTRY · ${esc(state.date)}</div>
            <strong style="font-size:14px">Add Sold Product</strong>
          </div>
          <button class="btn-icon" id="pop-close" aria-label="Close">×</button>
        </div>
      <div class="popover-body">
        <div class="field">
          <label>Select Product (linked from Product tab)</label>
          <input class="input" id="pop-sale-search" type="search" placeholder="Filter by product name or SKU…" />
        </div>
        <div class="picker-list" id="pop-picker-list"></div>

        <div class="form-grid-2">
          <div class="field">
            <label>Quantity Sold</label>
            <div class="stepper" style="width:100%">
              <button class="step-btn" id="pop-qty-dec" type="button" style="width:32px;height:30px">−</button>
              <input class="step-val" id="pop-qty-val" type="number" min="1" value="1" style="flex:1;height:30px" />
              <button class="step-btn" id="pop-qty-inc" type="button" style="width:32px;height:30px">+</button>
            </div>
          </div>
          <div class="field">
            <label>Unit Sale Price (${esc(state.settings.currency || "₹")})</label>
            <input class="input num" id="pop-unit-price" type="number" step="0.01" min="0" />
          </div>
        </div>

        <div class="bargain-box" id="pop-bargain-box">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
            <span class="micro-label" id="pop-bargain-label">REGULAR STORE PRICE</span>
            <div style="display:flex;gap:4px">
              <button class="btn btn-sm" type="button" data-disc="0">STD</button>
              <button class="btn btn-sm" type="button" data-disc="5">-5%</button>
              <button class="btn btn-sm" type="button" data-disc="10">-10%</button>
              <button class="btn btn-sm" type="button" data-flat="20">-20</button>
              <button class="btn btn-sm" type="button" data-flat="50">-50</button>
            </div>
          </div>
          <div style="font-size:11px;line-height:1.35" id="pop-bargain-hint">
            Lower or edit Unit Sale Price for bargained sales. Product's real master price stays unchanged!
          </div>
        </div>

        <div class="field">
          <label>Customer / Bargain Note (optional)</label>
          <input class="input" id="pop-sale-note" type="text" placeholder="e.g., Regular customer discount" maxlength="140" />
        </div>

        <div class="preview-strip">
          <div><div class="micro-label">COST</div><div class="val" id="pv-cost">—</div></div>
          <div><div class="micro-label">SALE TOTAL</div><div class="val" id="pv-sale" style="color:var(--accent)">—</div></div>
          <div><div class="micro-label">GAIN</div><div class="val" id="pv-gain">—</div></div>
          <div><div class="micro-label">STOCK LEFT</div><div class="val" id="pv-stock">—</div></div>
        </div>
      </div>
      <div class="popover-foot">
        <button class="btn" id="pop-cancel" type="button">CANCEL</button>
        <button class="btn btn-accent" id="pop-save" type="button">ADD TO SALES</button>
      </div>
    `;

    openPopover(anchorEl, html, (card) => {
      const listEl = card.querySelector("#pop-picker-list");
      const srchEl = card.querySelector("#pop-sale-search");
      const qtyEl = card.querySelector("#pop-qty-val");
      const priceEl = card.querySelector("#pop-unit-price");
      const bBox = card.querySelector("#pop-bargain-box");
      const bLbl = card.querySelector("#pop-bargain-label");
      const bHint = card.querySelector("#pop-bargain-hint");

      function getProd() {
        return state.products.find(p => p.id === selectedId) || state.products[0];
      }

      function renderList() {
        const t = searchTerm.toLowerCase();
        const items = state.products.filter(p => !t || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(t));
        listEl.innerHTML = items.length ? items.map(p => `
          <button type="button" class="picker-item ${p.id === selectedId ? "selected" : ""}" data-pid="${p.id}">
            <img src="${esc(Icons.thumb(p.image_data_uri, p.sku || p.name))}" alt="" />
            <div style="min-width:0">
              <div style="font-weight:700;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</div>
              <div class="prod-sku">${esc(p.sku)} · Stock: <strong>${p.stock}</strong> ${esc(p.unit)}</div>
            </div>
            <div class="num" style="font-weight:700;font-size:12px">${money(p.store_price)}</div>
          </button>`).join("") : `<div style="padding:12px;text-align:center;color:var(--ink-muted)">No matching product</div>`;

        listEl.querySelectorAll("[data-pid]").forEach(b => {
          b.onclick = () => {
            selectedId = Number(b.dataset.pid);
            customPrice = null;
            const p = getProd();
            priceEl.value = p.store_price;
            renderList();
            updatePreview();
          };
        });
      }

      function updatePreview() {
        const p = getProd();
        if (!p) return;
        qty = Math.max(1, parseInt(qtyEl.value, 10) || 1);
        const uPrice = customPrice !== null ? customPrice : Number(p.store_price || 0);
        const isBarg = Math.abs(uPrice - Number(p.store_price || 0)) > 0.005;
        const totCost = qty * Number(p.cost_price || 0);
        const totSale = qty * uPrice;
        const totGain = totSale - totCost;
        const left = Number(p.stock || 0) - qty;

        bBox.classList.toggle("active", isBarg);
        if (isBarg) {
          const diff = Number(p.store_price || 0) - uPrice;
          bLbl.textContent = diff > 0 ? `BARGAIN PRICE (−${money(diff)}/unit)` : `CUSTOM PRICE (+${money(-diff)}/unit)`;
          bHint.textContent = `Master price stays ${money(p.store_price)} untouched • Total sale adjusts to ${money(totSale)}.`;
        } else {
          bLbl.textContent = "REGULAR STORE PRICE";
          bHint.textContent = "Lower or edit Unit Sale Price for bargained sales. Product's real master price stays unchanged!";
        }

        card.querySelector("#pv-cost").textContent = money(totCost);
        card.querySelector("#pv-sale").textContent = money(totSale);
        const gEl = card.querySelector("#pv-gain");
        gEl.textContent = money(totGain, true);
        gEl.style.color = totGain >= 0 ? "#a3e635" : "#fb7185";
        const sEl = card.querySelector("#pv-stock");
        sEl.textContent = `${left}`;
        sEl.style.color = left < 0 ? "#fb7185" : (left <= p.min_stock ? "#fbbf24" : "#f1f2e9");
      }

      const initProd = getProd();
      priceEl.value = initProd.store_price;
      renderList();
      updatePreview();
      srchEl.focus();

      srchEl.oninput = () => { searchTerm = srchEl.value; renderList(); };
      qtyEl.oninput = updatePreview;
      priceEl.oninput = () => {
        const v = parseFloat(priceEl.value);
        customPrice = isNaN(v) ? getProd().store_price : Math.max(0, v);
        updatePreview();
      };
      card.querySelector("#pop-qty-dec").onclick = () => { qtyEl.value = Math.max(1, (parseInt(qtyEl.value, 10) || 1) - 1); updatePreview(); };
      card.querySelector("#pop-qty-inc").onclick = () => { qtyEl.value = (parseInt(qtyEl.value, 10) || 1) + 1; updatePreview(); };

      card.querySelectorAll("[data-disc]").forEach(b => {
        b.onclick = () => {
          const pct = Number(b.dataset.disc);
          const reg = Number(getProd().store_price || 0);
          customPrice = Math.max(0, Math.round(reg * (1 - pct / 100) * 100) / 100);
          priceEl.value = customPrice;
          updatePreview();
        };
      });
      card.querySelectorAll("[data-flat]").forEach(b => {
        b.onclick = () => {
          const flat = Number(b.dataset.flat);
          const reg = Number(getProd().store_price || 0);
          customPrice = Math.max(0, Math.round((reg - flat) * 100) / 100);
          priceEl.value = customPrice;
          updatePreview();
        };
      });

      card.querySelector("#pop-close").onclick = closePopover;
      card.querySelector("#pop-cancel").onclick = closePopover;

      card.querySelector("#pop-save").onclick = async () => {
        const p = getProd();
        const qVal = Math.max(1, parseInt(qtyEl.value, 10) || 1);
        const uVal = Math.max(0, parseFloat(priceEl.value) || 0);
        const note = card.querySelector("#pop-sale-note").value.trim();
        try {
          await window.Api.createSale({
            sale_date: state.date,
            product_id: p.id,
            quantity: qVal,
            unit_sale_price: uVal,
            note
          });
          closePopover();
          flashSaved();
          const isB = Math.abs(uVal - Number(p.store_price)) > 0.005;
          toast(`Added ${qVal}× "${p.name}"${isB ? " (Bargain)" : ""} · Stock updated`, "good", true);
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      };
    }, 450);
  }

  function openEditSaleModal(sale) {
    openModal(`
      <div class="popover-head">
        <div>
          <div class="micro-label">EDIT SALE ENTRY</div>
          <strong>${esc(sale.product_name)}</strong>
        </div>
        <button class="btn-icon" data-m="close">×</button>
      </div>
      <div class="popover-body">
        <div class="bargain-box active">
          <div style="font-size:11.5px">Master Store Price: <strong>${money(sale.regular_price_snapshot)}</strong> · Unit Cost: <strong>${money(sale.cost_price_snapshot)}</strong></div>
          <div style="font-size:11px;color:var(--ink-soft)">Changing the sold price updates only this transaction — real product price stays untouched.</div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Quantity</label>
            <input class="input num" id="es-qty" type="number" min="1" value="${sale.quantity}" />
          </div>
          <div class="field">
            <label>Unit Sale Price</label>
            <input class="input num" id="es-price" type="number" step="0.01" min="0" value="${sale.unit_sale_price}" />
          </div>
        </div>
        <div class="field">
          <label>Note / Bargain Reason</label>
          <input class="input" id="es-note" type="text" value="${esc(sale.note || "")}" maxlength="140" />
        </div>
      </div>
      <div class="popover-foot">
        <button class="btn" data-m="close">CANCEL</button>
        <button class="btn btn-accent" id="es-save">SAVE CHANGES</button>
      </div>
    `, (dlg) => {
      dlg.querySelectorAll('[data-m="close"]').forEach(b => b.onclick = closeModal);
      dlg.querySelector("#es-save").onclick = async () => {
        try {
          await window.Api.updateSale(sale.id, {
            quantity: Math.max(1, parseInt(dlg.querySelector("#es-qty").value, 10) || 1),
            unit_sale_price: Math.max(0, parseFloat(dlg.querySelector("#es-price").value) || 0),
            note: dlg.querySelector("#es-note").value.trim()
          });
          closeModal();
          flashSaved();
          toast("Sale entry updated", "good", true);
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      };
    });
  }

  window.SalesView = { render, openAddSalePopover };
})();

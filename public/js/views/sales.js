/* Tab 2: Sales — Multi-item customer cart, PDF invoice download, +/- qty & bargain pricing */
(function () {
  const { state, esc, money, num, toast, flashSaved, closePopover, openModal, closeModal } = window.Store;

  function render(root, _contextActions) {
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
    }).join("") : `<tr><td colspan="8"><div class="empty-state"><strong>No sales recorded for ${esc(state.date)}</strong><span>Click <strong>+ ADD SALE</strong> to ring up one or multiple items and generate a PDF invoice.</span></div></td></tr>`;

    root.innerHTML = `
      <!-- KPI Strip for Sales Date (removed Bargain Difference card) -->
      <section class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi-card hero">
          <span class="micro-label">PROFIT</span>
          <span class="kpi-value">${money(totGain, true)}</span>
          <span class="kpi-foot">${totSale > 0 ? Math.round(totGain / totSale * 100) : 0}% profit margin</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">TOTAL INCOME</span>
          <span class="kpi-value">${money(totSale)}</span>
          <span class="kpi-foot">${num(totQty)} units across ${filtered.length} row(s)</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">TOTAL COST BASIS</span>
          <span class="kpi-value">${money(totCost)}</span>
          <span class="kpi-foot">Regular value: ${money(totReg)}</span>
        </div>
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

    root.querySelector("#sales-add-btn-2").onclick = (e) => openAddSalePopover(e.currentTarget);
    root.querySelector("#sales-export-btn").onclick = () => {
      window.open(window.Api.downloadUrl("/api/export/csv?type=sales"), "_blank");
    };

    const srch = root.querySelector("#sales-search");
    srch.oninput = () => {
      state.ui.salesSearch = srch.value;
      const pos = srch.selectionStart;
      render(root, _contextActions);
      const next = root.querySelector("#sales-search");
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    };

    root.querySelectorAll("[data-sf]").forEach(btn => {
      btn.onclick = () => { state.ui.salesFilter = btn.dataset.sf; render(root, _contextActions); };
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

  /* Post-sale Invoice Preview & Download Modal */
  function openSaleInvoiceModal(invoiceData) {
    const totalQty = invoiceData.items.reduce((s, it) => s + Number(it.quantity || 0), 0);
    const totalAmt = invoiceData.items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_sale_price || 0), 0);

    const rows = invoiceData.items.map((it, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td><strong>${esc(it.product_name)}</strong><div class="prod-sku">${esc(it.product_sku || "")}</div></td>
        <td class="center num">${num(it.quantity)}</td>
        <td class="right num">${money(it.unit_sale_price)}</td>
        <td class="right num"><strong>${money(Number(it.quantity) * Number(it.unit_sale_price))}</strong></td>
      </tr>
    `).join("");

    openModal(`
      <div class="receipt-header">
        <div>
          <div class="micro-label" style="color:var(--ink-muted-dark)">SALES INVOICE READY</div>
          <div style="font-size:18px;font-weight:800;font-family:var(--font-mono)">${esc(invoiceData.shopName)}</div>
          <div style="font-size:11px;color:var(--ink-muted-dark);font-family:var(--font-mono)">${esc(invoiceData.invoiceNo)} · ${esc(invoiceData.date)} · ${esc(invoiceData.customer || "Walk-in Customer")}</div>
        </div>
        <span class="badge badge-accent">SAVED</span>
      </div>
      <div class="popover-body" style="padding:12px">
        <table class="ledger-table" style="font-size:12px">
          <thead>
            <tr>
              <th>#</th>
              <th>Product</th>
              <th class="center">Qty</th>
              <th class="right">Selling Price</th>
              <th class="right">Amount</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td colspan="2">GRAND TOTAL</td>
              <td class="center num">${num(totalQty)}</td>
              <td></td>
              <td class="right num" style="color:var(--accent)">${money(totalAmt)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div class="popover-foot">
        <button class="btn" id="inv-close">CLOSE</button>
        <button class="btn btn-accent" id="inv-download-pdf">DOWNLOAD INVOICE PDF</button>
      </div>
    `, (dlg) => {
      dlg.querySelector("#inv-close").onclick = closeModal;
      dlg.querySelector("#inv-download-pdf").onclick = () => {
        window.InvoicePdf.downloadSaleInvoicePdf(invoiceData);
        toast("Sale Invoice PDF downloaded!", "good");
      };
    }, true);
  }

  /* 2a. Multi-Item Add Sale Modal (1 customer can buy multiple items + auto PDF invoice) */
  function openAddSalePopover(_anchorEl, preselectProductId) {
    closePopover();
    if (!state.products.length) {
      toast("Add a product first in the Product tab!", "error");
      return;
    }

    let selectedId = preselectProductId || state.products[0].id;
    let searchTerm = "";
    let customPrice = null;
    const cart = [];

    const html = `
      <div class="popover-head">
        <div>
          <div class="micro-label">MULTI-ITEM SALES ENTRY · ${esc(state.date)}</div>
          <strong style="font-size:15px">Add Customer Sale &amp; Generate Invoice</strong>
        </div>
        <button class="btn-icon" id="ms-close" aria-label="Close">×</button>
      </div>
      <div class="popover-body" style="display:grid;grid-template-columns:1.05fr 0.95fr;gap:14px;align-items:start">
        <!-- Left: Product Picker + Price/Qty -->
        <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
          <div class="field">
            <label>Select Product</label>
            <input class="input" id="ms-search" type="search" placeholder="Filter by name or SKU…" />
          </div>
          <div class="picker-list" id="ms-picker-list" style="max-height:175px"></div>

          <div class="form-grid-2">
            <div class="field">
              <label>Quantity</label>
              <div class="stepper" style="width:100%">
                <button class="step-btn" id="ms-qty-dec" type="button" style="width:30px;height:30px">−</button>
                <input class="step-val" id="ms-qty-val" type="number" min="1" value="1" style="flex:1;height:30px" />
                <button class="step-btn" id="ms-qty-inc" type="button" style="width:30px;height:30px">+</button>
              </div>
            </div>
            <div class="field">
              <label>Selling Price (${esc(state.settings.currency || "₹")})</label>
              <input class="input num" id="ms-unit-price" type="number" step="0.01" min="0" />
            </div>
          </div>

          <div class="bargain-box" id="ms-bargain-box" style="padding:7px 9px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
              <span class="micro-label" id="ms-bargain-label">REGULAR STORE PRICE</span>
              <div style="display:flex;gap:4px">
                <button class="btn btn-sm" type="button" data-disc="0">STD</button>
                <button class="btn btn-sm" type="button" data-disc="5">-5%</button>
                <button class="btn btn-sm" type="button" data-disc="10">-10%</button>
                <button class="btn btn-sm" type="button" data-flat="20">-20</button>
              </div>
            </div>
          </div>

          <button class="btn btn-dark" id="ms-add-to-cart" type="button" style="width:100%">+ ADD ITEM TO BILL</button>
        </div>

        <!-- Right: Customer Cart Summary -->
        <div style="display:flex;flex-direction:column;gap:8px;min-width:0;border-left:1px solid var(--border-soft);padding-left:14px">
          <div class="field">
            <label>Customer Name / Note (optional, shown on invoice)</label>
            <input class="input" id="ms-customer" type="text" placeholder="e.g., Rahul Sharma" maxlength="100" />
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between">
            <span class="micro-label">ITEMS IN BILL</span>
            <span class="badge badge-accent" id="ms-cart-count">0 ITEMS</span>
          </div>

          <div id="ms-cart-list" style="min-height:160px;max-height:220px;overflow-y:auto;border:1px solid var(--border-soft);border-radius:var(--radius-sm);background:var(--bg-paper-2);padding:6px">
            <div style="text-align:center;padding:24px 8px;color:var(--ink-muted);font-size:12px">
              No items added yet.<br>Pick a product on the left and click <strong>+ ADD ITEM TO BILL</strong>.
            </div>
          </div>

          <div class="preview-strip" style="grid-template-columns:1fr 1fr 1fr">
            <div><div class="micro-label">TOTAL QTY</div><div class="val" id="ms-tot-qty">0</div></div>
            <div><div class="micro-label">BILL TOTAL</div><div class="val" id="ms-tot-sale" style="color:var(--accent)">${money(0)}</div></div>
            <div><div class="micro-label">EST. GAIN</div><div class="val" id="ms-tot-gain">${money(0, true)}</div></div>
          </div>
        </div>
      </div>
      <div class="popover-foot">
        <button class="btn" id="ms-cancel" type="button">CANCEL</button>
        <button class="btn btn-accent" id="ms-save" type="button">COMPLETE SALE &amp; INVOICE</button>
      </div>
    `;

    openModal(html, (dlg) => {
      const listEl = dlg.querySelector("#ms-picker-list");
      const srchEl = dlg.querySelector("#ms-search");
      const qtyEl = dlg.querySelector("#ms-qty-val");
      const priceEl = dlg.querySelector("#ms-unit-price");
      const bBox = dlg.querySelector("#ms-bargain-box");
      const bLbl = dlg.querySelector("#ms-bargain-label");
      const cartEl = dlg.querySelector("#ms-cart-list");
      const cartCountEl = dlg.querySelector("#ms-cart-count");

      function getProd() {
        return state.products.find(p => p.id === selectedId) || state.products[0];
      }

      function cartQtyForProduct(pid) {
        return cart.filter(c => c.product_id === pid).reduce((s, c) => s + c.quantity, 0);
      }

      function renderList() {
        const t = searchTerm.toLowerCase();
        const items = state.products.filter(p => !t || `${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(t));
        listEl.innerHTML = items.length ? items.map(p => `
          <button type="button" class="picker-item ${p.id === selectedId ? "selected" : ""}" data-pid="${p.id}">
            <img src="${esc(Icons.thumb(p.image_data_uri, p.sku || p.name))}" alt="" />
            <div style="min-width:0">
              <div style="font-weight:700;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.name)}</div>
              <div class="prod-sku">${esc(p.sku)} · Stock: <strong>${p.stock - cartQtyForProduct(p.id)}</strong> ${esc(p.unit)}</div>
            </div>
            <div class="num" style="font-weight:700;font-size:12px">${money(p.store_price)}</div>
          </button>`).join("") : `<div style="padding:12px;text-align:center;color:var(--ink-muted)">No matching product</div>`;

        listEl.querySelectorAll("[data-pid]").forEach(b => {
          b.onclick = () => {
            selectedId = Number(b.dataset.pid);
            customPrice = null;
            priceEl.value = getProd().store_price;
            renderList();
            updateBargainHint();
          };
        });
      }

      function updateBargainHint() {
        const p = getProd();
        if (!p) return;
        const uPrice = customPrice !== null ? customPrice : Number(p.store_price || 0);
        const isBarg = Math.abs(uPrice - Number(p.store_price || 0)) > 0.005;
        bBox.classList.toggle("active", isBarg);
        if (isBarg) {
          const diff = Number(p.store_price || 0) - uPrice;
          bLbl.textContent = diff > 0 ? `BARGAIN (−${money(diff)}/unit)` : `CUSTOM (+${money(-diff)}/unit)`;
        } else {
          bLbl.textContent = "REGULAR STORE PRICE";
        }
      }

      function renderCart() {
        cartCountEl.textContent = `${cart.length} ITEM${cart.length === 1 ? "" : "S"}`;
        if (!cart.length) {
          cartEl.innerHTML = `<div style="text-align:center;padding:24px 8px;color:var(--ink-muted);font-size:12px">No items added yet.<br>Pick a product on the left and click <strong>+ ADD ITEM TO BILL</strong>.</div>`;
        } else {
          cartEl.innerHTML = cart.map((c, idx) => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;background:var(--bg-paper);border:1px solid var(--border-soft);border-radius:var(--radius-sm);margin-bottom:5px">
              <div style="min-width:0;flex:1">
                <div style="font-weight:700;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.product_name)}</div>
                <div class="prod-sku">${num(c.quantity)} × ${money(c.unit_sale_price)} ${c.is_bargain ? '<span class="badge badge-accent" style="font-size:8.5px;padding:0 4px">BARGAIN</span>' : ""}</div>
              </div>
              <div class="num" style="font-weight:800;font-size:12px">${money(c.quantity * c.unit_sale_price)}</div>
              <button type="button" class="btn-icon del" data-rm="${idx}" title="Remove item" style="width:22px;height:22px">×</button>
            </div>
          `).join("");
          cartEl.querySelectorAll("[data-rm]").forEach(b => {
            b.onclick = () => {
              cart.splice(Number(b.dataset.rm), 1);
              renderCart();
              renderList();
            };
          });
        }

        const totQty = cart.reduce((s, c) => s + c.quantity, 0);
        const totSale = cart.reduce((s, c) => s + c.quantity * c.unit_sale_price, 0);
        const totGain = cart.reduce((s, c) => s + c.quantity * (c.unit_sale_price - c.cost_price), 0);
        dlg.querySelector("#ms-tot-qty").textContent = num(totQty);
        dlg.querySelector("#ms-tot-sale").textContent = money(totSale);
        const gEl = dlg.querySelector("#ms-tot-gain");
        gEl.textContent = money(totGain, true);
        gEl.style.color = totGain >= 0 ? "#a3e635" : "#fb7185";
      }

      const initProd = getProd();
      priceEl.value = initProd.store_price;
      renderList();
      updateBargainHint();
      srchEl.focus();

      srchEl.oninput = () => { searchTerm = srchEl.value; renderList(); };
      priceEl.oninput = () => {
        const v = parseFloat(priceEl.value);
        customPrice = isNaN(v) ? getProd().store_price : Math.max(0, v);
        updateBargainHint();
      };
      dlg.querySelector("#ms-qty-dec").onclick = () => { qtyEl.value = Math.max(1, (parseInt(qtyEl.value, 10) || 1) - 1); };
      dlg.querySelector("#ms-qty-inc").onclick = () => { qtyEl.value = (parseInt(qtyEl.value, 10) || 1) + 1; };

      dlg.querySelectorAll("[data-disc]").forEach(b => {
        b.onclick = () => {
          const pct = Number(b.dataset.disc);
          const reg = Number(getProd().store_price || 0);
          customPrice = Math.max(0, Math.round(reg * (1 - pct / 100) * 100) / 100);
          priceEl.value = customPrice;
          updateBargainHint();
        };
      });
      dlg.querySelectorAll("[data-flat]").forEach(b => {
        b.onclick = () => {
          const flat = Number(b.dataset.flat);
          const reg = Number(getProd().store_price || 0);
          customPrice = Math.max(0, Math.round((reg - flat) * 100) / 100);
          priceEl.value = customPrice;
          updateBargainHint();
        };
      });

      dlg.querySelector("#ms-add-to-cart").onclick = () => {
        const p = getProd();
        const qVal = Math.max(1, parseInt(qtyEl.value, 10) || 1);
        const uVal = Math.max(0, parseFloat(priceEl.value) || 0);
        const allowNeg = state.settings.allow_negative_stock === "1";
        if (!allowNeg && cartQtyForProduct(p.id) + qVal > p.stock) {
          toast(`Only ${p.stock - cartQtyForProduct(p.id)} left in stock for "${p.name}".`, "error");
          return;
        }
        const existing = cart.find(c => c.product_id === p.id && Math.abs(c.unit_sale_price - uVal) < 0.005);
        if (existing) {
          existing.quantity += qVal;
        } else {
          cart.push({
            product_id: p.id,
            product_name: p.name,
            product_sku: p.sku || "",
            cost_price: Number(p.cost_price || 0),
            unit_sale_price: uVal,
            quantity: qVal,
            is_bargain: Math.abs(uVal - Number(p.store_price || 0)) > 0.005
          });
        }
        qtyEl.value = 1;
        renderCart();
        renderList();
      };

      dlg.querySelector("#ms-close").onclick = closeModal;
      dlg.querySelector("#ms-cancel").onclick = closeModal;

      dlg.querySelector("#ms-save").onclick = async () => {
        const customer = dlg.querySelector("#ms-customer").value.trim();
        // If user forgot to click "Add Item to Bill", auto-add the currently selected item
        if (!cart.length) {
          const p = getProd();
          const qVal = Math.max(1, parseInt(qtyEl.value, 10) || 1);
          const uVal = Math.max(0, parseFloat(priceEl.value) || 0);
          cart.push({
            product_id: p.id,
            product_name: p.name,
            product_sku: p.sku || "",
            cost_price: Number(p.cost_price || 0),
            unit_sale_price: uVal,
            quantity: qVal,
            is_bargain: Math.abs(uVal - Number(p.store_price || 0)) > 0.005
          });
        }

        const saveBtn = dlg.querySelector("#ms-save");
        saveBtn.disabled = true;
        saveBtn.textContent = "SAVING…";
        try {
          for (const item of cart) {
            await window.Api.createSale({
              sale_date: state.date,
              product_id: item.product_id,
              quantity: item.quantity,
              unit_sale_price: item.unit_sale_price,
              note: customer
            });
          }
          const invoiceData = {
            shopName: state.settings.shop_name || "MY SHOP",
            invoiceNo: `INV-${state.date.replace(/-/g, "")}-${Date.now().toString().slice(-4)}`,
            date: state.date,
            customer: customer || "Walk-in Customer",
            currency: state.settings.currency || "₹",
            items: cart.slice()
          };
          closeModal();
          flashSaved();
          toast(`Saved ${cart.length} item(s) · Invoice ready!`, "good", true);
          await window.App.reload();
          openSaleInvoiceModal(invoiceData);
        } catch (err) {
          saveBtn.disabled = false;
          saveBtn.textContent = "COMPLETE SALE & INVOICE";
          toast(err.message, "error");
        }
      };
    }, true);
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
          <label>Customer / Bargain Note</label>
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

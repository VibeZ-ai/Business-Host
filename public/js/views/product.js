/* Tab 3: Product — Editable inventory ledger, images, +/- stock, compact Add Product dropdown */
(function () {
  const { state, esc, money, num, toast, flashSaved, openPopover, closePopover, compressImageFile } = window.Store;

  function render(root, contextActions) {
    contextActions.innerHTML = `
      <button class="btn btn-accent" id="prod-add-btn">${Icons.get("plus")} ADD PRODUCT</button>
    `;

    const cats = Array.from(new Set(state.products.map(p => p.category || "General"))).sort();
    const q = (state.ui.productSearch || "").toLowerCase();
    const cat = state.ui.productCategory || "all";
    const sFilter = state.ui.productStockFilter || "all";
    const sortBy = state.ui.productSort || "name";

    let list = state.products.filter(p => {
      if (cat !== "all" && (p.category || "General") !== cat) return false;
      if (sFilter === "in" && p.stock <= p.min_stock) return false;
      if (sFilter === "low" && (p.stock <= 0 || p.stock > p.min_stock)) return false;
      if (sFilter === "out" && p.stock > 0) return false;
      if (q && !`${p.name} ${p.sku} ${p.category} ${p.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "stock-asc") return a.stock - b.stock;
      if (sortBy === "price-desc") return b.store_price - a.store_price;
      if (sortBy === "margin-desc") return (b.store_price - b.cost_price) - (a.store_price - a.cost_price);
      return String(a.name).localeCompare(String(b.name));
    });

    const totalUnits = list.reduce((s, p) => s + Number(p.stock || 0), 0);
    const totalCostVal = list.reduce((s, p) => s + Number(p.stock || 0) * Number(p.cost_price || 0), 0);
    const totalRetailVal = list.reduce((s, p) => s + Number(p.stock || 0) * Number(p.store_price || 0), 0);

    const viewMode = state.ui.productViewMode || "table";

    const bodyHtml = !list.length ? `
      <div class="empty-state">
        <strong>No products found</strong>
        <span>Click <strong>+ ADD PRODUCT</strong> to add your first store item with photo, stock, and prices.</span>
      </div>` : (viewMode === "grid" ? `
      <div class="prod-grid">
        ${list.map(p => {
          const unitGain = Number(p.store_price) - Number(p.cost_price);
          const low = p.stock <= p.min_stock;
          return `
            <div class="prod-grid-card" data-pid="${p.id}">
              <div class="prod-grid-top">
                <img class="prod-thumb clickable" data-pact="pic" title="Click to change product image" src="${esc(Icons.thumb(p.image_data_uri, p.sku || p.name))}" alt="${esc(p.name)}" />
                <div style="min-width:0;flex:1">
                  <div style="font-weight:700;font-size:13px">${esc(p.name)}</div>
                  <div class="prod-sku">${esc(p.sku)} · ${esc(p.category)}</div>
                  <span class="badge ${p.stock <= 0 ? "badge-bad" : (low ? "badge-warn" : "badge-good")}" style="margin-top:4px">${p.stock <= 0 ? "OUT OF STOCK" : (low ? "LOW STOCK" : "IN STOCK")}</span>
                </div>
              </div>
              <div class="prod-grid-body">
                <div class="prod-price-row">
                  <div class="prod-price-box"><div class="micro-label" style="font-size:8.5px">COST</div><strong class="num">${money(p.cost_price)}</strong></div>
                  <div class="prod-price-box"><div class="micro-label" style="font-size:8.5px">MARKET</div><strong class="num">${money(p.market_price)}</strong></div>
                  <div class="prod-price-box" style="background:var(--accent-soft)"><div class="micro-label" style="font-size:8.5px">STORE</div><strong class="num">${money(p.store_price)}</strong></div>
                </div>
                <div style="font-size:11px;color:var(--ink-muted)">Gain/unit: <strong class="${unitGain >= 0 ? "gain-pos" : "gain-neg"}">${money(unitGain, true)}</strong> · ${esc(p.description || "No details")}</div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:auto">
                  <div class="stepper">
                    <button class="step-btn" data-pact="dec">−</button>
                    <input class="step-val" data-pact="stock-val" type="number" min="0" value="${p.stock}" />
                    <button class="step-btn" data-pact="inc">+</button>
                  </div>
                  <div style="display:flex;gap:4px">
                    <button class="btn btn-sm btn-accent" data-pact="sell">SELL</button>
                    <button class="btn-icon del" data-pact="del" title="Delete product">${Icons.get("trash")}</button>
                  </div>
                </div>
              </div>
            </div>`;
        }).join("")}
      </div>` : `
      <div class="table-scroll">
        <table class="ledger-table" style="table-layout:fixed">
          <colgroup>
            <col style="width:48px" />
            <col style="width:16%" />
            <col style="width:9%" />
            <col style="width:7.5%" />
            <col style="width:8%" />
            <col style="width:8%" />
            <col style="width:104px" />
            <col style="width:7.5%" />
            <col />
            <col style="width:88px" />
          </colgroup>
          <thead>
            <tr>
              <th>Pic</th>
              <th>Name / SKU</th>
              <th>Category</th>
              <th class="right">Cost</th>
              <th class="right">Market</th>
              <th class="right">Store</th>
              <th class="center">Stock (− / +)</th>
              <th class="right">Gain/Unit</th>
              <th>Details</th>
              <th class="center">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(p => {
              const unitGain = Number(p.store_price) - Number(p.cost_price);
              const vsMkt = Number(p.market_price) - Number(p.store_price);
              const low = p.stock <= p.min_stock;
              return `
                <tr data-pid="${p.id}">
                  <td>
                    <img class="prod-thumb clickable" data-pact="pic" title="Click to upload/change photo" src="${esc(Icons.thumb(p.image_data_uri, p.sku || p.name))}" alt="${esc(p.name)}" />
                  </td>
                  <td>
                    <input class="cell-input" style="font-weight:700" data-field="name" value="${esc(p.name)}" />
                    <input class="cell-input prod-sku" data-field="sku" value="${esc(p.sku)}" style="font-size:10px" />
                  </td>
                  <td>
                    <input class="cell-input" data-field="category" value="${esc(p.category)}" />
                    <input class="cell-input prod-sku" data-field="unit" value="${esc(p.unit)}" style="font-size:10px" title="Unit (pcs, kg, bag, jar...)" />
                  </td>
                  <td class="right">
                    <input class="cell-input num" type="number" step="0.01" min="0" data-field="cost_price" value="${p.cost_price}" />
                  </td>
                  <td class="right">
                    <input class="cell-input num" type="number" step="0.01" min="0" data-field="market_price" value="${p.market_price}" />
                    ${vsMkt > 0 ? `<div class="prod-sku" style="text-align:right;color:var(--good)">Save ${money(vsMkt)}</div>` : ""}
                  </td>
                  <td class="right">
                    <input class="cell-input num" style="font-weight:800" type="number" step="0.01" min="0" data-field="store_price" value="${p.store_price}" />
                  </td>
                  <td class="center" style="white-space:nowrap">
                    <div class="stepper">
                      <button class="step-btn" data-pact="dec" title="Decrease stock (−1)">−</button>
                      <input class="step-val" style="width:34px" data-pact="stock-val" type="number" min="0" value="${p.stock}" />
                      <button class="step-btn" data-pact="inc" title="Increase stock (+1)">+</button>
                    </div>
                    ${p.stock <= 0 ? `<div class="prod-sku" style="color:var(--bad);font-weight:800">OUT</div>` : (low ? `<div class="prod-sku" style="color:var(--warn);font-weight:800">LOW ≤${p.min_stock}</div>` : "")}
                  </td>
                  <td class="right num ${unitGain >= 0 ? "gain-pos" : "gain-neg"}">${money(unitGain, true)}</td>
                  <td>
                    <input class="cell-input" data-field="description" value="${esc(p.description || "")}" placeholder="Details, shelf…" />
                  </td>
                  <td class="center" style="white-space:nowrap">
                    <div style="display:inline-flex;align-items:center;gap:3px">
                      <button class="btn btn-sm btn-accent" style="padding:0 6px" data-pact="sell" title="Quick sell this item">SELL</button>
                      <button class="btn-icon del" style="width:24px;height:25px" data-pact="del" title="Delete product (undoable)">${Icons.get("trash")}</button>
                    </div>
                  </td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`);

    root.innerHTML = `
      <!-- Inventory Summary Strip -->
      <section class="kpi-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <div class="kpi-card hero">
          <span class="micro-label">STOCK RETAIL VALUE</span>
          <span class="kpi-value">${money(totalRetailVal)}</span>
          <span class="kpi-foot">Est. profit: ${money(totalRetailVal - totalCostVal)}</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">ACTIVE PRODUCTS</span>
          <span class="kpi-value">${num(list.length)}</span>
          <span class="kpi-foot">${cats.length} categories</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">TOTAL UNITS IN STORE</span>
          <span class="kpi-value">${num(totalUnits)}</span>
          <span class="kpi-foot">Click any cell to inline edit</span>
        </div>
        <div class="kpi-card">
          <span class="micro-label">INVENTORY COST VALUE</span>
          <span class="kpi-value">${money(totalCostVal)}</span>
          <span class="kpi-foot">Auto-saved to SQLite</span>
        </div>
      </section>

      <section class="card">
        <div class="toolbar">
          <div class="toolbar-left">
            <input class="input" id="prod-search" type="search" placeholder="Search name, SKU, details…" value="${esc(state.ui.productSearch)}" style="width:210px" />
            <select class="select" id="prod-cat" aria-label="Category filter">
              <option value="all" ${cat === "all" ? "selected" : ""}>All Categories</option>
              ${cats.map(c => `<option value="${esc(c)}" ${cat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <select class="select" id="prod-sort" aria-label="Sort order">
              <option value="name" ${sortBy === "name" ? "selected" : ""}>Sort: Name</option>
              <option value="stock-asc" ${sortBy === "stock-asc" ? "selected" : ""}>Sort: Stock Low→High</option>
              <option value="price-desc" ${sortBy === "price-desc" ? "selected" : ""}>Sort: Store Price High</option>
              <option value="margin-desc" ${sortBy === "margin-desc" ? "selected" : ""}>Sort: Best Profit/Unit</option>
            </select>
            <div class="seg-group">
              <button class="seg-btn ${sFilter === "all" ? "active" : ""}" data-stf="all">ALL</button>
              <button class="seg-btn ${sFilter === "low" ? "active" : ""}" data-stf="low">LOW</button>
              <button class="seg-btn ${sFilter === "out" ? "active" : ""}" data-stf="out">OUT</button>
            </div>
          </div>
          <div class="toolbar-right">
            <div class="seg-group">
              <button class="seg-btn ${viewMode === "table" ? "active" : ""}" data-vm="table">TABLE</button>
              <button class="seg-btn ${viewMode === "grid" ? "active" : ""}" data-vm="grid">GRID</button>
            </div>
            <button class="btn btn-sm" id="prod-export-btn">EXPORT CSV</button>
            <button class="btn btn-sm btn-accent" id="prod-add-btn-2">${Icons.get("plus")} ADD PRODUCT</button>
          </div>
        </div>
        ${bodyHtml}
      </section>
      <input type="file" id="inline-pic-input" accept="image/*" hidden />
    `;

    const addHandler = (e) => openAddProductPopover(e.currentTarget);
    contextActions.querySelector("#prod-add-btn").onclick = addHandler;
    root.querySelector("#prod-add-btn-2").onclick = addHandler;
    root.querySelector("#prod-export-btn").onclick = () => window.open(window.Api.downloadUrl("/api/export/csv?type=products"), "_blank");

    const srch = root.querySelector("#prod-search");
    srch.oninput = () => {
      state.ui.productSearch = srch.value;
      const pos = srch.selectionStart;
      render(root, contextActions);
      const next = root.querySelector("#prod-search");
      if (next) { next.focus(); try { next.setSelectionRange(pos, pos); } catch {} }
    };
    root.querySelector("#prod-cat").onchange = (e) => { state.ui.productCategory = e.target.value; render(root, contextActions); };
    root.querySelector("#prod-sort").onchange = (e) => { state.ui.productSort = e.target.value; render(root, contextActions); };
    root.querySelectorAll("[data-stf]").forEach(b => b.onclick = () => { state.ui.productStockFilter = b.dataset.stf; render(root, contextActions); });
    root.querySelectorAll("[data-vm]").forEach(b => b.onclick = () => { state.ui.productViewMode = b.dataset.vm; render(root, contextActions); });

    // Inline editing (auto-save on change/blur/Enter)
    root.querySelectorAll(".cell-input[data-field]").forEach(inp => {
      const pid = Number(inp.closest("[data-pid]").dataset.pid);
      const field = inp.dataset.field;
      const isNum = inp.type === "number";
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
      inp.addEventListener("change", async () => {
        const prod = state.products.find(x => x.id === pid);
        if (!prod) return;
        const newVal = isNum ? Math.max(0, parseFloat(inp.value) || 0) : inp.value.trim();
        if (String(prod[field] ?? "") === String(newVal)) return;
        const patch = {}; patch[field] = newVal;
        try {
          await window.Api.updateProduct(pid, patch);
          flashSaved();
          toast(`Saved "${prod.name}"`, "good", true);
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      });
    });

    // Image change click
    let picTargetId = null;
    const picInput = root.querySelector("#inline-pic-input");
    picInput.onchange = async () => {
      const file = picInput.files && picInput.files[0];
      if (!file || !picTargetId) return;
      try {
        const uri = await compressImageFile(file, 340);
        await window.Api.updateProduct(picTargetId, { image_data_uri: uri });
        flashSaved();
        toast("Product photo updated & saved!", "good", true);
        await window.App.reload();
      } catch (err) { toast(err.message, "error"); }
      picInput.value = "";
    };

    root.querySelectorAll("[data-pact]").forEach(el => {
      const pid = Number(el.closest("[data-pid]").dataset.pid);
      const prod = state.products.find(x => x.id === pid);
      if (!prod) return;
      const act = el.dataset.pact;

      if (act === "pic") {
        el.onclick = () => { picTargetId = pid; picInput.click(); };
      } else if (act === "inc") {
        el.onclick = async () => {
          try { await window.Api.adjustStock(pid, 1); flashSaved(); await window.App.reload(); }
          catch (err) { toast(err.message, "error"); }
        };
      } else if (act === "dec") {
        el.onclick = async () => {
          if (prod.stock <= 0) return;
          try { await window.Api.adjustStock(pid, -1); flashSaved(); await window.App.reload(); }
          catch (err) { toast(err.message, "error"); }
        };
      } else if (act === "stock-val") {
        el.onchange = async () => {
          const val = Math.max(0, parseInt(el.value, 10) || 0);
          if (val === prod.stock) return;
          try { await window.Api.updateProduct(pid, { stock: val }); flashSaved(); toast(`Stock set to ${val}`, "good", true); await window.App.reload(); }
          catch (err) { toast(err.message, "error"); }
        };
      } else if (act === "sell") {
        el.onclick = (e) => window.SalesView.openAddSalePopover(e.currentTarget, pid);
      } else if (act === "del") {
        el.onclick = async () => {
          try {
            await window.Api.deleteProduct(pid);
            flashSaved();
            toast(`Deleted "${prod.name}"`, "good", true);
            await window.App.reload();
          } catch (err) { toast(err.message, "error"); }
        };
      }
    });
  }

  /* 3b. Compact Dropdown Add Product Popup */
  function openAddProductPopover(anchorEl) {
    let imageDataUri = "";
    const html = `
      <div class="popover-head">
        <div>
          <div class="micro-label">NEW INVENTORY ITEM</div>
          <strong style="font-size:14px">Add New Product</strong>
        </div>
        <button class="btn-icon" id="pp-close" aria-label="Close">×</button>
      </div>
      <form id="pp-form">
        <div class="popover-body">
          <div class="form-grid-2">
            <div class="field">
              <label>Product Name *</label>
              <input class="input" id="pp-name" required placeholder="e.g., Almond Pack 500g" />
            </div>
            <div class="field">
              <label>SKU / Code (auto if blank)</label>
              <input class="input mono" id="pp-sku" placeholder="ALM-210" />
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label>Category</label>
              <input class="input" id="pp-cat" value="General" list="pp-cat-list" />
              <datalist id="pp-cat-list">
                ${Array.from(new Set(state.products.map(p => p.category))).map(c => `<option value="${esc(c)}">`).join("")}
              </datalist>
            </div>
            <div class="field">
              <label>Unit</label>
              <input class="input" id="pp-unit" value="pcs" placeholder="pcs / kg / box" />
            </div>
            <div class="field">
              <label>Min Stock Alert</label>
              <input class="input num" id="pp-min" type="number" min="0" value="5" />
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label>Cost Price</label>
              <input class="input num" id="pp-cost" type="number" step="0.01" min="0" value="0" />
            </div>
            <div class="field">
              <label>Market Price (MRP)</label>
              <input class="input num" id="pp-market" type="number" step="0.01" min="0" value="0" />
            </div>
            <div class="field">
              <label>My Store Price *</label>
              <input class="input num" id="pp-store" type="number" step="0.01" min="0" value="0" required />
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label>Opening Stock Qty</label>
              <input class="input num" id="pp-stock" type="number" min="0" value="10" />
            </div>
            <div class="field">
              <label>Unit Profit Preview</label>
              <div class="input num" id="pp-margin-prev" style="display:flex;align-items:center;background:var(--bg-dark-card);color:var(--accent);font-weight:700">+₹0 (0%)</div>
            </div>
          </div>

          <div class="field">
            <label>Product Picture (Upload or Image URL)</label>
            <div class="img-upload-zone" style="display:grid;grid-template-columns:58px minmax(0,1fr);gap:10px;align-items:center">
              <img class="img-upload-preview" id="pp-img-prev" src="${esc(Icons.thumb("", "PIC"))}" alt="" style="width:58px;height:58px;object-fit:cover;display:block;border-radius:2px" />
              <div style="min-width:0;display:flex;flex-direction:column;gap:5px">
                <div style="display:flex;gap:5px">
                  <button class="btn btn-sm" type="button" id="pp-pick-file" style="flex:1;min-width:0">${Icons.get("upload")}<span>Choose Image…</span></button>
                  <button class="btn btn-sm btn-danger" type="button" id="pp-clear-img" title="Clear image">CLEAR</button>
                </div>
                <input class="input" id="pp-img-url" placeholder="…or paste https:// image URL" style="height:26px;font-size:11px;width:100%;min-width:0" />
              </div>
              <input type="file" id="pp-file-input" accept="image/*" hidden />
            </div>
          </div>

          <div class="field">
            <label>Details / Shelf / Supplier Notes</label>
            <input class="input" id="pp-desc" placeholder="Optional product details…" />
          </div>
        </div>
        <div class="popover-foot">
          <button class="btn" id="pp-cancel" type="button">CANCEL</button>
          <button class="btn btn-accent" type="submit">SAVE PRODUCT</button>
        </div>
      </form>
    `;

    openPopover(anchorEl, html, (card) => {
      const costEl = card.querySelector("#pp-cost");
      const storeEl = card.querySelector("#pp-store");
      const prevEl = card.querySelector("#pp-margin-prev");
      const imgPrev = card.querySelector("#pp-img-prev");
      const fileInp = card.querySelector("#pp-file-input");
      const urlInp = card.querySelector("#pp-img-url");

      function updateMargin() {
        const c = parseFloat(costEl.value) || 0;
        const s = parseFloat(storeEl.value) || 0;
        const g = s - c;
        const pct = s > 0 ? Math.round((g / s) * 100) : 0;
        prevEl.textContent = `${money(g, true)} (${pct}%)`;
        prevEl.style.color = g >= 0 ? "var(--accent)" : "#fb7185";
      }

      costEl.oninput = updateMargin;
      storeEl.oninput = updateMargin;
      updateMargin();

      card.querySelector("#pp-pick-file").onclick = () => fileInp.click();
      card.querySelector("#pp-clear-img").onclick = () => {
        imageDataUri = "";
        imgPrev.src = Icons.thumb("", "PIC");
        urlInp.value = "";
        fileInp.value = "";
      };
      fileInp.onchange = async () => {
        const f = fileInp.files && fileInp.files[0];
        if (!f) return;
        try {
          imageDataUri = await compressImageFile(f, 340);
          imgPrev.src = imageDataUri;
          urlInp.value = "";
        } catch (err) { toast(err.message, "error"); }
      };
      urlInp.oninput = () => {
        const u = urlInp.value.trim();
        if (u.startsWith("http://") || u.startsWith("https://")) {
          imageDataUri = u;
          imgPrev.src = u;
        }
      };

      card.querySelector("#pp-close").onclick = closePopover;
      card.querySelector("#pp-cancel").onclick = closePopover;
      card.querySelector("#pp-name").focus();

      card.querySelector("#pp-form").onsubmit = async (e) => {
        e.preventDefault();
        const name = card.querySelector("#pp-name").value.trim();
        if (!name) return;
        try {
          await window.Api.createProduct({
            name,
            sku: card.querySelector("#pp-sku").value.trim(),
            category: card.querySelector("#pp-cat").value.trim() || "General",
            unit: card.querySelector("#pp-unit").value.trim() || "pcs",
            min_stock: Math.max(0, parseInt(card.querySelector("#pp-min").value, 10) || 0),
            cost_price: Math.max(0, parseFloat(costEl.value) || 0),
            market_price: Math.max(0, parseFloat(card.querySelector("#pp-market").value) || 0),
            store_price: Math.max(0, parseFloat(storeEl.value) || 0),
            stock: Math.max(0, parseInt(card.querySelector("#pp-stock").value, 10) || 0),
            description: card.querySelector("#pp-desc").value.trim(),
            image_data_uri: imageDataUri
          });
          closePopover();
          flashSaved();
          toast(`Added product "${name}"`, "good", true);
          await window.App.reload();
        } catch (err) { toast(err.message, "error"); }
      };
    }, 470);
  }

  window.ProductView = { render, openAddProductPopover };
})();

/* Shared client store, formatting helpers, toast/confirm/popover & image compression */
(function () {
  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function shiftDate(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const State = {
    activeTab: "homepage",
    date: todayStr(),
    today: todayStr(),
    engine: "SQLite",
    sqliteVersion: "",
    dbPath: "",
    user: null,
    settings: {
      theme: "ledger-acid", accent: "#d7f232", currency: "₹", shop_name: "ASHBORN RETAIL",
      show_grid: "1", density: "comfortable", ticker_dir: "ltr", ticker_speed: "normal",
      ticker_enabled: "1", allow_negative_stock: "0"
    },
    products: [],
    sales: [],
    adjustments: [],
    news: [],
    calc_history: [],
    summary: null,
    undo_state: { canUndo: false, undoLabel: "", canRedo: false, redoLabel: "" },
    ui: {
      momMode: "monthly-profit",     // "monthly-profit" | "daily-profit" | "rev-vs-profit"
      todayChartMode: "bar",     // "bar" | "donut"
      productViewMode: "table",  // "table" | "grid"
      salesFilter: "all",        // "all" | "regular" | "bargain" | "loss"
      salesSearch: "",
      productSearch: "",
      productCategory: "all",
      productStockFilter: "all",
      productSort: "name"
    }
  };

  function currency() { return State.settings.currency || "₹"; }

  function money(v, showPlus) {
    const n = Number(v || 0);
    const abs = Math.abs(n);
    const formatted = abs.toLocaleString("en-IN", { minimumFractionDigits: abs % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
    if (n < 0) return `−${currency()}${formatted}`;
    if (showPlus && n > 0) return `+${currency()}${formatted}`;
    return `${currency()}${formatted}`;
  }

  function compactMoney(v) {
    const n = Number(v || 0);
    const abs = Math.abs(n);
    const sign = n < 0 ? "−" : "";
    if (abs >= 100000) return `${sign}${currency()}${(abs / 100000).toFixed(1)}L`;
    if (abs >= 1000) return `${sign}${currency()}${(abs / 1000).toFixed(1)}k`;
    return `${sign}${currency()}${Math.round(abs)}`;
  }

  function num(v) {
    return Number(v || 0).toLocaleString("en-IN");
  }

  function flashSaved(msg) {
    const dot = document.getElementById("save-dot");
    const status = document.getElementById("save-status");
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    if (status) status.textContent = msg ? msg : `SAVED ${hh}:${mm}:${ss}`;
    if (dot) {
      dot.classList.remove("pulse");
      void dot.offsetWidth;
      dot.classList.add("pulse");
      setTimeout(() => dot.classList.remove("pulse"), 500);
    }
  }

  function toast(message, kind, withUndo) {
    const stack = document.getElementById("toast-stack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.innerHTML = `<span>${esc(message)}</span>${withUndo ? '<button class="toast-undo" type="button">UNDO</button>' : ""}`;
    if (withUndo) {
      el.querySelector(".toast-undo").addEventListener("click", () => {
        el.remove();
        if (window.App && window.App.doUndo) window.App.doUndo();
      });
    }
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, withUndo ? 4600 : 2800);
  }

  /* Anchored compact dropdown popover */
  let activePopoverCleanup = null;
  function openPopover(anchorEl, html, onMount, widthPx) {
    closePopover();
    const bd = document.getElementById("popover-backdrop");
    const card = document.getElementById("popover-card");
    card.style.width = (widthPx || 430) + "px";
    card.innerHTML = html;
    bd.hidden = false;
    card.hidden = false;

    const rect = anchorEl ? anchorEl.getBoundingClientRect() : { top: 80, bottom: 80, left: window.innerWidth / 2 - 215, right: window.innerWidth / 2 + 215 };
    const cw = Math.min(widthPx || 430, window.innerWidth - 20);
    card.style.width = cw + "px";
    card.style.maxHeight = (window.innerHeight - 24) + "px";
    let left = Math.min(rect.right - cw, window.innerWidth - cw - 10);
    if (left < 10) left = Math.max(10, Math.min(rect.left, window.innerWidth - cw - 10));
    card.style.left = left + "px";
    // Measure actual height after render to clamp safely inside short viewports
    let top = rect.bottom + 6;
    const realH = Math.min(card.offsetHeight || 500, window.innerHeight - 24);
    if (top + realH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - realH - 12);
    }
    card.style.top = top + "px";
    card.style.maxHeight = (window.innerHeight - top - 12) + "px";

    const escHandler = (e) => { if (e.key === "Escape") closePopover(); };
    bd.onclick = closePopover;
    document.addEventListener("keydown", escHandler);
    activePopoverCleanup = () => document.removeEventListener("keydown", escHandler);

    if (onMount) onMount(card);
  }

  function closePopover() {
    const bd = document.getElementById("popover-backdrop");
    const card = document.getElementById("popover-card");
    if (bd) bd.hidden = true;
    if (card) { card.hidden = true; card.innerHTML = ""; }
    if (activePopoverCleanup) { activePopoverCleanup(); activePopoverCleanup = null; }
  }

  /* Centered Modal */
  let modalEscHandler = null;
  function openModal(html, onMount, isWide) {
    closeModal();
    const bd = document.getElementById("modal-backdrop");
    const dlg = document.getElementById("modal-dialog");
    dlg.classList.toggle("wide", !!isWide);
    dlg.innerHTML = html;
    bd.hidden = false;
    bd.onclick = (e) => { if (e.target === bd) closeModal(); };
    modalEscHandler = (e) => { if (e.key === "Escape") closeModal(); };
    document.addEventListener("keydown", modalEscHandler);
    if (onMount) onMount(dlg);
  }

  function closeModal() {
    const bd = document.getElementById("modal-backdrop");
    const dlg = document.getElementById("modal-dialog");
    if (bd) bd.hidden = true;
    if (dlg) { dlg.innerHTML = ""; dlg.classList.remove("wide"); }
    if (modalEscHandler) { document.removeEventListener("keydown", modalEscHandler); modalEscHandler = null; }
  }

  function confirmDialog(title, message, confirmLabel, danger) {
    return new Promise((resolve) => {
      openModal(`
        <div class="popover-head">
          <strong>${esc(title)}</strong>
          <button class="btn-icon" data-act="cancel" aria-label="Close">×</button>
        </div>
        <div class="popover-body"><p style="margin:0;line-height:1.5">${esc(message)}</p></div>
        <div class="popover-foot">
          <button class="btn" data-act="cancel">CANCEL</button>
          <button class="btn ${danger ? "btn-danger" : "btn-accent"}" data-act="ok" style="${danger ? "background:var(--bad);color:#fff;border-color:var(--bad);" : ""}">${esc(confirmLabel || "CONFIRM")}</button>
        </div>
      `, (dlg) => {
        dlg.querySelectorAll('[data-act="cancel"]').forEach(b => b.onclick = () => { closeModal(); resolve(false); });
        dlg.querySelector('[data-act="ok"]').onclick = () => { closeModal(); resolve(true); };
      });
    });
  }

  /* Resize/compress uploaded product image into crisp lightweight JPEG data URI */
  function compressImageFile(file, maxSize) {
    maxSize = maxSize || 340;
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Please pick an image file."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxSize || h > maxSize) {
            if (w >= h) { h = Math.round(h * maxSize / w); w = maxSize; }
            else { w = Math.round(w * maxSize / h); h = maxSize; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.8));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function contrastInk(hex) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return "#151713";
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.58 ? "#151713" : "#f8fafc";
  }

  function hexToSoft(hex, alpha) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return "rgba(215,242,50,0.22)";
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha ?? 0.24})`;
  }

  window.Store = {
    state: State,
    todayStr, shiftDate, esc, money, compactMoney, num,
    flashSaved, toast, openPopover, closePopover,
    openModal, closeModal, confirmDialog, compressImageFile,
    contrastInk, hexToSoft
  };
})();

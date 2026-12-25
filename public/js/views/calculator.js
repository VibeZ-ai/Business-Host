/* Tab 5: Smooth tactile business calculator with keyboard support, helpers & SQLite tape */
(function () {
  const { state, esc, money, toast, flashSaved } = window.Store;

  const calc = {
    display: "0",
    expr: "",
    accumulator: null,
    pendingOp: null,
    resetNext: false,
    memory: 0
  };

  function fmt(n) {
    if (!Number.isFinite(n)) return "Error";
    const rounded = Math.round(n * 1e10) / 1e10;
    const s = String(rounded);
    return s.length > 14 ? rounded.toPrecision(10).replace(/\.?0+$/, "") : s;
  }

  function compute(a, b, op) {
    if (op === "+") return a + b;
    if (op === "−" || op === "-") return a - b;
    if (op === "×" || op === "*") return a * b;
    if (op === "÷" || op === "/") return b === 0 ? NaN : a / b;
    return b;
  }

  function render(root, contextActions) {
    contextActions.innerHTML = `<span class="badge badge-muted">KEYBOARD ENABLED</span>`;

    const tapeHtml = state.calc_history.length ? state.calc_history.map(h => `
      <div class="tape-item" data-res="${esc(h.result)}" title="Click to load ${esc(h.result)}">
        <div style="min-width:0">
          <div style="font-size:10.5px;color:var(--ink-muted)">${esc(h.expression)}${h.label ? ` · ${esc(h.label)}` : ""}</div>
          <strong style="font-size:14px">= ${esc(h.result)}</strong>
        </div>
        <span class="badge badge-muted">USE</span>
      </div>`).join("") : `<div class="empty-state" style="padding:20px">Calculations you run will save here automatically.</div>`;

    root.innerHTML = `
      <section class="calc-layout">
        <div class="calc-device">
          <div class="calc-screen">
            <div class="calc-screen-top">
              <span id="calc-mem-ind">${calc.memory !== 0 ? "MEM: " + fmt(calc.memory) : "READY"}</span>
              <span>BASIC &amp; RETAIL CALC</span>
            </div>
            <div class="calc-expr" id="calc-expr">${esc(calc.expr)}</div>
            <div class="calc-main" id="calc-main">${esc(calc.display)}</div>
          </div>
          <div class="calc-mem-row">
            <button class="btn btn-sm" data-ck="MC">MC</button>
            <button class="btn btn-sm" data-ck="MR">MR</button>
            <button class="btn btn-sm" data-ck="M+">M+</button>
            <button class="btn btn-sm" data-ck="M-">M−</button>
            <button class="btn btn-sm" data-ck="COPY">COPY</button>
          </div>
          <div class="calc-keys">
            <button class="calc-key clr" data-ck="AC">AC</button>
            <button class="calc-key" data-ck="BS">⌫</button>
            <button class="calc-key" data-ck="%">%</button>
            <button class="calc-key op" data-ck="÷">÷</button>

            <button class="calc-key" data-ck="7">7</button>
            <button class="calc-key" data-ck="8">8</button>
            <button class="calc-key" data-ck="9">9</button>
            <button class="calc-key op" data-ck="×">×</button>

            <button class="calc-key" data-ck="4">4</button>
            <button class="calc-key" data-ck="5">5</button>
            <button class="calc-key" data-ck="6">6</button>
            <button class="calc-key op" data-ck="−">−</button>

            <button class="calc-key" data-ck="1">1</button>
            <button class="calc-key" data-ck="2">2</button>
            <button class="calc-key" data-ck="3">3</button>
            <button class="calc-key op" data-ck="+">+</button>

            <button class="calc-key" data-ck="NEG">+/−</button>
            <button class="calc-key" data-ck="0">0</button>
            <button class="calc-key" data-ck=".">.</button>
            <button class="calc-key eq" data-ck="=">=</button>
          </div>
        </div>

        <div class="calc-side">
          <!-- Retail Quick Margin / Discount Helper -->
          <div class="card card-paper">
            <div class="card-head">
              <div class="card-title-group">
                <span class="micro-label">SHOPKEEPER HELPERS</span>
                <span class="card-title">Profit Margin &amp; Bargain Discount Calculator</span>
              </div>
            </div>
            <div class="card-body form-grid-2">
              <div style="display:flex;flex-direction:column;gap:7px;min-width:0">
                <span class="micro-label">COST → SELL MARGIN</span>
                <div class="form-grid-2">
                  <div class="field"><label>Cost</label><input class="input num" id="hlp-cost" type="number" step="0.01" value="100" /></div>
                  <div class="field"><label>Sell Price</label><input class="input num" id="hlp-sell" type="number" step="0.01" value="135" /></div>
                </div>
                <div class="preview-strip" style="grid-template-columns:1fr 1fr">
                  <div><div class="micro-label">PROFIT</div><div class="val" id="hlp-profit" style="color:var(--accent)">+35</div></div>
                  <div><div class="micro-label">MARGIN %</div><div class="val" id="hlp-margin">25.9%</div></div>
                </div>
              </div>
              <div style="display:flex;flex-direction:column;gap:7px;min-width:0">
                <span class="micro-label">BARGAIN / DISCOUNT</span>
                <div class="form-grid-2">
                  <div class="field"><label>Original</label><input class="input num" id="hlp-orig" type="number" step="0.01" value="500" /></div>
                  <div class="field"><label>Discount %</label><input class="input num" id="hlp-disc" type="number" step="0.1" value="10" /></div>
                </div>
                <div class="preview-strip" style="grid-template-columns:1fr 1fr">
                  <div><div class="micro-label">OFF</div><div class="val" id="hlp-off">−50</div></div>
                  <div><div class="micro-label">FINAL</div><div class="val" id="hlp-final" style="color:var(--accent)">450</div></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Paper Tape History -->
          <div class="card">
            <div class="card-head">
              <div class="card-title-group">
                <span class="micro-label">SAVED TO SQLITE</span>
                <span class="card-title">Calculation Tape History</span>
              </div>
              <button class="btn btn-sm btn-danger" id="calc-clear-tape">CLEAR TAPE</button>
            </div>
            <div class="card-body">
              <div class="tape-list" id="calc-tape">${tapeHtml}</div>
            </div>
          </div>
        </div>
      </section>
    `;

    function syncScreen() {
      const m = root.querySelector("#calc-main");
      const e = root.querySelector("#calc-expr");
      const mem = root.querySelector("#calc-mem-ind");
      if (m) m.textContent = calc.display;
      if (e) e.textContent = calc.expr;
      if (mem) mem.textContent = calc.memory !== 0 ? "MEM: " + fmt(calc.memory) : "READY";
    }

    async function pressKey(k) {
      if (k === "COPY") {
        try { await navigator.clipboard.writeText(calc.display); toast("Copied " + calc.display, "good"); }
        catch { toast("Result: " + calc.display); }
        return;
      }
      if (k === "MC") { calc.memory = 0; syncScreen(); return; }
      if (k === "MR") { calc.display = fmt(calc.memory); calc.resetNext = true; syncScreen(); return; }
      if (k === "M+") { calc.memory += (parseFloat(calc.display) || 0); calc.resetNext = true; syncScreen(); return; }
      if (k === "M-") { calc.memory -= (parseFloat(calc.display) || 0); calc.resetNext = true; syncScreen(); return; }

      if (k === "AC") {
        calc.display = "0"; calc.expr = ""; calc.accumulator = null; calc.pendingOp = null; calc.resetNext = false;
        syncScreen(); return;
      }
      if (k === "BS") {
        if (calc.resetNext || calc.display === "Error") { calc.display = "0"; calc.resetNext = false; }
        else calc.display = calc.display.length > 1 ? calc.display.slice(0, -1) : "0";
        syncScreen(); return;
      }
      if (k === "NEG") {
        const v = parseFloat(calc.display);
        if (Number.isFinite(v) && v !== 0) calc.display = fmt(-v);
        syncScreen(); return;
      }
      if (k === "%") {
        const v = parseFloat(calc.display);
        if (Number.isFinite(v)) {
          calc.display = calc.accumulator !== null ? fmt(calc.accumulator * (v / 100)) : fmt(v / 100);
          calc.resetNext = true;
        }
        syncScreen(); return;
      }
      if (/^[0-9]$/.test(k)) {
        if (calc.resetNext || calc.display === "0" || calc.display === "Error") {
          calc.display = k; calc.resetNext = false;
        } else if (calc.display.length < 15) {
          calc.display += k;
        }
        syncScreen(); return;
      }
      if (k === ".") {
        if (calc.resetNext || calc.display === "Error") { calc.display = "0."; calc.resetNext = false; }
        else if (!calc.display.includes(".")) calc.display += ".";
        syncScreen(); return;
      }
      if (["+", "−", "×", "÷"].includes(k)) {
        const cur = parseFloat(calc.display) || 0;
        if (calc.pendingOp && !calc.resetNext) {
          const res = compute(calc.accumulator, cur, calc.pendingOp);
          calc.accumulator = res;
          calc.display = fmt(res);
        } else {
          calc.accumulator = cur;
        }
        calc.pendingOp = k;
        calc.expr = `${fmt(calc.accumulator)} ${k}`;
        calc.resetNext = true;
        syncScreen(); return;
      }
      if (k === "=") {
        if (calc.pendingOp === null || calc.accumulator === null) return;
        const cur = parseFloat(calc.display) || 0;
        const fullExpr = `${fmt(calc.accumulator)} ${calc.pendingOp} ${fmt(cur)}`;
        const res = compute(calc.accumulator, cur, calc.pendingOp);
        const resStr = fmt(res);
        calc.expr = `${fullExpr} =`;
        calc.display = resStr;
        calc.accumulator = null;
        calc.pendingOp = null;
        calc.resetNext = true;
        syncScreen();
        if (resStr !== "Error") {
          try {
            const out = await window.Api.addCalc({ expression: fullExpr, result: resStr, label: "" });
            state.calc_history = out.calc_history || state.calc_history;
            flashSaved();
            const tapeEl = root.querySelector("#calc-tape");
            if (tapeEl) {
              tapeEl.innerHTML = state.calc_history.map(h => `
                <div class="tape-item" data-res="${esc(h.result)}" title="Click to load">
                  <div><div style="font-size:10.5px;color:var(--ink-muted)">${esc(h.expression)}</div><strong style="font-size:14px">= ${esc(h.result)}</strong></div>
                  <span class="badge badge-muted">USE</span>
                </div>`).join("");
              bindTape(tapeEl);
            }
          } catch {}
        }
      }
    }

    function bindTape(tapeEl) {
      tapeEl.querySelectorAll(".tape-item").forEach(item => {
        item.onclick = () => { calc.display = item.dataset.res; calc.resetNext = true; syncScreen(); };
      });
    }

    root.querySelectorAll("[data-ck]").forEach(b => b.onclick = () => pressKey(b.dataset.ck));
    bindTape(root.querySelector("#calc-tape"));

    root.querySelector("#calc-clear-tape").onclick = async () => {
      try {
        await window.Api.clearCalc();
        state.calc_history = [];
        root.querySelector("#calc-tape").innerHTML = `<div class="empty-state" style="padding:20px">Tape cleared.</div>`;
        toast("Calculation history cleared");
      } catch (err) { toast(err.message, "error"); }
    };

    // Helpers
    const updateMarginHelper = () => {
      const c = parseFloat(root.querySelector("#hlp-cost").value) || 0;
      const s = parseFloat(root.querySelector("#hlp-sell").value) || 0;
      const p = s - c;
      const m = s > 0 ? (p / s * 100).toFixed(1) : "0.0";
      root.querySelector("#hlp-profit").textContent = money(p, true);
      root.querySelector("#hlp-margin").textContent = `${m}%`;
    };
    const updateDiscHelper = () => {
      const o = parseFloat(root.querySelector("#hlp-orig").value) || 0;
      const d = parseFloat(root.querySelector("#hlp-disc").value) || 0;
      const off = o * d / 100;
      root.querySelector("#hlp-off").textContent = `−${money(off)}`;
      root.querySelector("#hlp-final").textContent = money(o - off);
    };
    ["#hlp-cost", "#hlp-sell"].forEach(s => root.querySelector(s).oninput = updateMarginHelper);
    ["#hlp-orig", "#hlp-disc"].forEach(s => root.querySelector(s).oninput = updateDiscHelper);
    updateMarginHelper(); updateDiscHelper();

    window.CalculatorView._pressKey = pressKey;
  }

  function handleKey(e) {
    if (!window.CalculatorView._pressKey) return false;
    const k = e.key;
    if (/^[0-9.]$/.test(k)) { window.CalculatorView._pressKey(k); return true; }
    if (k === "+") { window.CalculatorView._pressKey("+"); return true; }
    if (k === "-") { window.CalculatorView._pressKey("−"); return true; }
    if (k === "*") { window.CalculatorView._pressKey("×"); return true; }
    if (k === "/") { e.preventDefault(); window.CalculatorView._pressKey("÷"); return true; }
    if (k === "%") { window.CalculatorView._pressKey("%"); return true; }
    if (k === "Enter" || k === "=") { e.preventDefault(); window.CalculatorView._pressKey("="); return true; }
    if (k === "Backspace") { window.CalculatorView._pressKey("BS"); return true; }
    if (k === "Escape") { window.CalculatorView._pressKey("AC"); return true; }
    return false;
  }

  window.CalculatorView = { render, handleKey, _pressKey: null };
})();

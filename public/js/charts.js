/* Custom crisp offline SVG charts matching the drafting-ledger theme */
(function () {
  const { esc, money, compactMoney } = window.Store;

  const PALETTE = ["#d7f232", "#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#fb7185", "#94a3b8", "#facc15"];

  function getVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function renderMomChart(container, series, comparison, mode) {
    if (!container) return;
    if (!series || !series.length) {
      container.innerHTML = `<div class="empty-state" style="padding:32px 12px;color:var(--ink-muted-dark)">No monthly comparison data yet. Record sales to populate the graph.</div>`;
      return;
    }

    const accent = getVar("--accent", "#d7f232");
    const lastCol = "#7f8c8d";
    const revCol = "#38bdf8";
    const ink = getVar("--ink-on-dark", "#f1f2e9");
    const muted = getVar("--ink-muted-dark", "#a6aa9e");

    const W = 640, H = 228;
    const padL = 56, padR = 16, padT = 18, padB = 30;
    const pw = W - padL - padR, ph = H - padT - padB;

    const n = series.length;
    const xAt = (i) => padL + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);

    let maxVal = 10;
    let svgInner = "";
    let legend = "";

    if (mode === "monthly-profit") {
      series.forEach(pt => {
        if (pt.has_tm) maxVal = Math.max(maxVal, pt.tm_cum_profit);
        maxVal = Math.max(maxVal, pt.lm_cum_profit);
      });
      maxVal *= 1.12;
      const yAt = (v) => padT + ph - (Math.max(0, v) / maxVal) * ph;

      for (let g = 0; g <= 4; g++) {
        const val = maxVal * (g / 4);
        const y = yAt(val);
        svgInner += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${muted}" stroke-opacity="0.22" stroke-dasharray="3 3"/>`;
        svgInner += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-family="monospace" font-size="9.5" fill="${muted}">${esc(compactMoney(val))}</text>`;
      }

      const lmPts = series.map((pt, i) => `${xAt(i).toFixed(1)},${yAt(pt.lm_cum_profit).toFixed(1)}`).join(" ");
      const tmSlice = series.filter(pt => pt.has_tm);
      const tmPts = tmSlice.map((pt, i) => `${xAt(i).toFixed(1)},${yAt(pt.tm_cum_profit).toFixed(1)}`).join(" ");

      svgInner += `<polyline fill="none" stroke="${lastCol}" stroke-width="2" stroke-dasharray="5 4" points="${lmPts}"/>`;
      if (tmSlice.length > 0) {
        const area = `${padL},${padT + ph} ${tmPts} ${xAt(tmSlice.length - 1).toFixed(1)},${padT + ph}`;
        svgInner += `<polygon points="${area}" fill="${accent}" fill-opacity="0.14"/>`;
        svgInner += `<polyline fill="none" stroke="${accent}" stroke-width="2.6" points="${tmPts}"/>`;
        const last = tmSlice[tmSlice.length - 1];
        const lx = xAt(tmSlice.length - 1), ly = yAt(last.tm_cum_profit);
        svgInner += `<circle cx="${lx}" cy="${ly}" r="4.5" fill="${accent}" stroke="#121412" stroke-width="1.5"/>`;
      }

      series.forEach((pt, i) => {
        const cx = xAt(i);
        const tip = `Day ${pt.day} | ${comparison.this_month_label}: ${money(pt.tm_cum_profit)} | ${comparison.last_month_label}: ${money(pt.lm_cum_profit)}`;
        svgInner += `<rect x="${cx - pw / (n * 2)}" y="${padT}" width="${Math.max(4, pw / n)}" height="${ph}" fill="transparent"><title>${esc(tip)}</title></rect>`;
      });

      legend = `
        <span class="legend-item" style="color:${ink}"><span class="legend-swatch" style="background:${accent}"></span>${esc(comparison.this_month_label)} Profit</span>
        <span class="legend-item" style="color:${muted}"><span class="legend-swatch" style="background:${lastCol}"></span>${esc(comparison.last_month_label)} Profit (dashed)</span>`;
    } else if (mode === "daily-profit") {
      series.forEach(pt => {
        maxVal = Math.max(maxVal, pt.tm_profit, pt.lm_profit);
      });
      maxVal *= 1.15;
      const yAt = (v) => padT + ph - (Math.max(0, v) / maxVal) * ph;
      const slot = pw / n;
      const bw = Math.max(2, slot * 0.36);

      for (let g = 0; g <= 4; g++) {
        const val = maxVal * (g / 4);
        const y = yAt(val);
        svgInner += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${muted}" stroke-opacity="0.22" stroke-dasharray="3 3"/>`;
        svgInner += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-family="monospace" font-size="9.5" fill="${muted}">${esc(compactMoney(val))}</text>`;
      }

      series.forEach((pt, i) => {
        const x = padL + i * slot + slot * 0.1;
        const lh = ph - (yAt(pt.lm_profit) - padT);
        const th = ph - (yAt(pt.tm_profit) - padT);
        const tip = `Day ${pt.day} | This Month Profit: ${money(pt.tm_profit)} | Last Month Profit: ${money(pt.lm_profit)}`;
        svgInner += `<g><title>${esc(tip)}</title>`;
        svgInner += `<rect x="${x}" y="${yAt(pt.lm_profit)}" width="${bw}" height="${Math.max(0, lh)}" fill="${lastCol}" fill-opacity="0.55"/>`;
        if (pt.has_tm) {
          svgInner += `<rect x="${x + bw + 1}" y="${yAt(pt.tm_profit)}" width="${bw}" height="${Math.max(0, th)}" fill="${accent}"/>`;
        }
        svgInner += `</g>`;
      });

      legend = `
        <span class="legend-item" style="color:${ink}"><span class="legend-swatch" style="background:${accent}"></span>${esc(comparison.this_month_label)} Daily Profit</span>
        <span class="legend-item" style="color:${muted}"><span class="legend-swatch" style="background:${lastCol}"></span>${esc(comparison.last_month_label)} Daily Profit</span>`;
    } else {
      // Profit over Sales (This Month daily Revenue vs Profit)
      const slice = series.filter(pt => pt.has_tm);
      slice.forEach(pt => { maxVal = Math.max(maxVal, pt.tm_rev, pt.tm_profit); });
      maxVal *= 1.15;
      const yAt = (v) => padT + ph - (Math.max(0, v) / maxVal) * ph;
      const slot = pw / Math.max(1, slice.length);
      const bw = Math.max(3, slot * 0.56);

      for (let g = 0; g <= 4; g++) {
        const val = maxVal * (g / 4);
        const y = yAt(val);
        svgInner += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${muted}" stroke-opacity="0.22" stroke-dasharray="3 3"/>`;
        svgInner += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-family="monospace" font-size="9.5" fill="${muted}">${esc(compactMoney(val))}</text>`;
      }

      slice.forEach((pt, i) => {
        const x = padL + i * slot + (slot - bw) / 2;
        const rh = ph - (yAt(pt.tm_rev) - padT);
        const phBar = ph - (yAt(pt.tm_profit) - padT);
        const margin = pt.tm_rev > 0 ? Math.round(pt.tm_profit / pt.tm_rev * 100) : 0;
        const tip = `Day ${pt.day} | Sales: ${money(pt.tm_rev)} | Profit: ${money(pt.tm_profit)} (${margin}% margin)`;
        svgInner += `<g><title>${esc(tip)}</title>`;
        svgInner += `<rect x="${x}" y="${yAt(pt.tm_rev)}" width="${bw}" height="${Math.max(0, rh)}" fill="${revCol}" fill-opacity="0.38" stroke="${revCol}" stroke-width="0.8"/>`;
        svgInner += `<rect x="${x}" y="${yAt(pt.tm_profit)}" width="${bw}" height="${Math.max(0, phBar)}" fill="${accent}"/>`;
        svgInner += `</g>`;
      });

      legend = `
        <span class="legend-item" style="color:${ink}"><span class="legend-swatch" style="background:${revCol}"></span>Daily Sales Revenue</span>
        <span class="legend-item" style="color:${ink}"><span class="legend-swatch" style="background:${accent}"></span>Daily Profit (Gain)</span>`;
    }

    // X axis ticks
    const step = n > 20 ? 5 : (n > 10 ? 2 : 1);
    for (let i = 0; i < n; i++) {
      const d = series[i].day;
      if (d === 1 || d % step === 0 || i === n - 1) {
        svgInner += `<text x="${xAt(i)}" y="${H - 8}" text-anchor="middle" font-family="monospace" font-size="9.5" fill="${muted}">${d}</text>`;
      }
    }
    svgInner += `<line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${muted}" stroke-opacity="0.5"/>`;

    container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${svgInner}</svg><div class="chart-legend">${legend}</div>`;
  }

  function renderTodayProductsChart(container, items) {
    if (!container) return;
    if (!items || !items.length) {
      container.innerHTML = `<div class="empty-state" style="padding:32px 12px"><strong>Sales → + Add Sale</strong></div>`;
      return;
    }

    const accent = getVar("--accent", "#d7f232");
    const ink = getVar("--ink", "#171815");
    const muted = getVar("--ink-muted", "#585b53");
    const borderCol = getVar("--border", "#3b3d37");

    const top = items.slice(0, 8);
    const totalQty = items.reduce((s, x) => s + Number(x.qty || 0), 0);

    // Horizontal bar chart
    const maxQ = Math.max(1, ...top.map(x => Number(x.qty || 0)));
    const rowH = 29;
    const W = 490, H = Math.max(170, top.length * rowH + 16);
    const labelW = 178, barMaxW = W - labelW - 76;

    let bars = "";
    top.forEach((it, idx) => {
      const y = 10 + idx * rowH;
      const q = Number(it.qty || 0);
      const bw = Math.max(6, (q / maxQ) * barMaxW);
      const pct = totalQty > 0 ? Math.round((q / totalQty) * 100) : 0;
      const name = String(it.name || "").length > 24 ? String(it.name).slice(0, 23) + "…" : it.name;
      const col = idx === 0 ? accent : PALETTE[idx % PALETTE.length];
      bars += `<g><title>${esc(it.name)}: ${q} ${esc(it.unit)} • Sale ${money(it.total_sale)} • Gain ${money(it.total_gain)}</title>
        <text x="${labelW - 8}" y="${y + 15}" text-anchor="end" font-family="monospace" font-size="10.5" font-weight="600" fill="${ink}">${esc(name)}</text>
        <rect x="${labelW}" y="${y + 3}" width="${barMaxW}" height="17" fill="rgba(0,0,0,0.08)" stroke="${borderCol}" stroke-opacity="0.3"/>
        <rect x="${labelW}" y="${y + 3}" width="${bw.toFixed(1)}" height="17" fill="${col}" stroke="${borderCol}" stroke-width="0.9"/>
        <text x="${labelW + barMaxW + 8}" y="${y + 15}" font-family="monospace" font-size="10.5" font-weight="700" fill="${ink}">${q} (${pct}%)</text>
      </g>`;
    });

    container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${bars}</svg>`;
  }

  function renderCostGainChart(container, salesRows) {
    if (!container) return;
    if (!salesRows || !salesRows.length) {
      container.innerHTML = `<div class="empty-state" style="padding:18px 12px">Add a sale to visualize Cost vs Gain per product.</div>`;
      return;
    }

    const accent = getVar("--accent", "#d7f232");
    const ink = getVar("--ink", "#171815");
    const muted = getVar("--ink-muted", "#585b53");
    const costCol = "#475569";
    const lossCol = "#e11d48";

    const maxV = Math.max(1, ...salesRows.map(r => Math.max(Number(r.total_sale || 0), Number(r.total_cost || 0))));
    const n = salesRows.length;
    const W = Math.max(680, n * 116);
    const H = 196;
    const padL = 54, padR = 20, padT = 18, padB = 46;
    const pw = W - padL - padR, ph = H - padT - padB;
    const yAt = (v) => padT + ph - (Math.max(0, v) / (maxV * 1.12)) * ph;

    let inner = "";
    for (let g = 0; g <= 3; g++) {
      const val = (maxV * 1.12) * (g / 3);
      const y = yAt(val);
      inner += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="${muted}" stroke-opacity="0.22" stroke-dasharray="3 3"/>`;
      inner += `<text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-family="monospace" font-size="9.5" fill="${muted}">${esc(compactMoney(val))}</text>`;
    }

    const slot = pw / n;
    const bw = Math.min(34, Math.max(12, slot * 0.3));
    salesRows.forEach((r, i) => {
      const cx = padL + i * slot + slot / 2;
      const cost = Number(r.total_cost || 0);
      const sale = Number(r.total_sale || 0);
      const gain = Number(r.total_gain || 0);
      const shortName = String(r.product_name || "Item").length > 15 ? String(r.product_name).slice(0, 14) + "…" : r.product_name;
      const isBarg = Number(r.is_bargain) === 1;
      const tip = `${r.product_name} (×${r.quantity})${isBarg ? " [BARGAIN]" : ""} | Cost: ${money(cost)} | Sale: ${money(sale)} | Gain: ${money(gain, true)}`;

      inner += `<g><title>${esc(tip)}</title>
        <rect x="${(cx - bw - 1).toFixed(1)}" y="${yAt(cost).toFixed(1)}" width="${bw}" height="${Math.max(1, padT + ph - yAt(cost)).toFixed(1)}" fill="${costCol}"/>
        <rect x="${(cx + 1).toFixed(1)}" y="${yAt(sale).toFixed(1)}" width="${bw}" height="${Math.max(1, padT + ph - yAt(sale)).toFixed(1)}" fill="${gain >= 0 ? accent : lossCol}" stroke="#171815" stroke-width="0.8"/>
        ${isBarg ? `<circle cx="${(cx + 1 + bw / 2).toFixed(1)}" cy="${(yAt(sale) - 6).toFixed(1)}" r="3.2" fill="#f59e0b" stroke="#171815" stroke-width="0.7"/>` : ""}
        <text x="${cx.toFixed(1)}" y="${H - 22}" text-anchor="middle" font-family="monospace" font-size="9.5" font-weight="700" fill="${ink}">${esc(shortName)}</text>
        <text x="${cx.toFixed(1)}" y="${H - 9}" text-anchor="middle" font-family="monospace" font-size="9" fill="${gain >= 0 ? muted : lossCol}">${esc(compactMoney(gain))}</text>
      </g>`;
    });

    inner += `<line x1="${padL}" y1="${padT + ph}" x2="${W - padR}" y2="${padT + ph}" stroke="${ink}" stroke-opacity="0.5"/>`;

    container.innerHTML = `
      <div style="overflow-x:auto">
        <svg viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(W, 520)}px;max-height:195px;width:100%">${inner}</svg>
      </div>
      <div class="chart-legend" style="padding:0 12px 10px">
        <span class="legend-item"><span class="legend-swatch" style="background:${costCol}"></span>Total Cost</span>
        <span class="legend-item"><span class="legend-swatch" style="background:${accent}"></span>Total Sale (dot = Bargain)</span>
        <span class="legend-item"><span class="legend-swatch" style="background:${lossCol}"></span>Below Cost</span>
      </div>`;
  }

  window.Charts = {
    renderMomChart,
    renderTodayProductsChart,
    renderCostGainChart
  };
})();

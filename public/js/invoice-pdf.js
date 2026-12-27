/* =====================================================================
   Zero-dependency offline PDF 1.4 Thermal Receipt Generator
   Strict Black & White Thermal Paper format: 76mm x 80mm (215.43 x 226.77 pt)
   Supports:
     1) Sale Invoice Thermal Receipt
     2) Product Stock-Up Thermal Receipt
   ===================================================================== */
(function () {
  // 1 mm = 2.83464567 pt
  const MM = 2.83464567;
  const THERMAL_W = +(76 * MM).toFixed(2); // 215.43 pt
  const THERMAL_H = +(80 * MM).toFixed(2); // 226.77 pt
  const MARGIN_X = 10;
  const MARGIN_Y = 10;

  function sanitizePdfText(str) {
    return String(str ?? "")
      .replace(/₹/g, "Rs.")
      .replace(/−/g, "-")
      .replace(/×/g, "x")
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/—|–/g, "-")
      .replace(/·/g, "|")
      .replace(/[^\x20-\x7E]/g, "");
  }

  function escapePdfString(str) {
    return sanitizePdfText(str)
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function fmtPdfMoney(val, currency) {
    const n = Number(val || 0);
    const cur = sanitizePdfText(currency || "Rs.").trim();
    const abs = Math.abs(n).toFixed(2);
    return (n < 0 ? "-" : "") + (cur ? cur + " " : "") + abs;
  }

  function approxTextWidth(str, fontSize, isBold) {
    const s = sanitizePdfText(str);
    const avg = isBold ? 0.56 : 0.52;
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if ("ilI., :;|!".includes(ch)) w += 0.28 * fontSize;
      else if ("WMwm".includes(ch)) w += 0.80 * fontSize;
      else if (ch >= "A" && ch <= "Z") w += 0.65 * fontSize;
      else w += avg * fontSize;
    }
    return w;
  }

  function truncateToWidth(str, maxWidth, fontSize, isBold) {
    let s = sanitizePdfText(str);
    if (approxTextWidth(s, fontSize, isBold) <= maxWidth) return s;
    while (s.length > 2 && approxTextWidth(s + "..", fontSize, isBold) > maxWidth) {
      s = s.slice(0, -1);
    }
    return s + "..";
  }

  function buildPdfBytes(contentStreams, pageW, pageH) {
    const objs = [];
    const addObj = (body) => { objs.push(body); return objs.length; };
    const pageIds = [];

    objs.push(""); // 1 Catalog
    objs.push(""); // 2 Pages
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4

    for (const stream of contentStreams) {
      const streamBytes = new TextEncoder().encode(stream);
      const contentId = addObj(`<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objs[0] = `<< /Type /Catalog /Pages 2 0 R >>`;
    objs[1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    for (let i = 0; i < objs.length; i++) {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
    }

    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n`;
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i <= objs.length; i++) {
      pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    }
    pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

    return new TextEncoder().encode(pdf);
  }

  function triggerDownload(bytes, filename) {
    const blob = new Blob([bytes], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
  }

  /* Pure Black & White 76mm x 80mm Thermal Receipt Writer */
  function createThermalPage() {
    const cmds = [];
    // Pure white paper background
    cmds.push(`q 1 1 1 rg 0 0 ${THERMAL_W} ${THERMAL_H} re f Q`);

    function solidLine(yTop, lw) {
      const y = THERMAL_H - yTop;
      cmds.push(`q ${(lw || 0.7).toFixed(2)} w 0 0 0 RG ${MARGIN_X} ${y.toFixed(2)} m ${THERMAL_W - MARGIN_X} ${y.toFixed(2)} l S Q`);
    }
    function dashedLine(yTop) {
      const y = THERMAL_H - yTop;
      cmds.push(`q 0.5 w [2 2] 0 d 0 0 0 RG ${MARGIN_X} ${y.toFixed(2)} m ${THERMAL_W - MARGIN_X} ${y.toFixed(2)} l S Q`);
    }
    function text(str, x, yTop, size, bold) {
      const y = THERMAL_H - yTop;
      const font = bold ? "/F2" : "/F1";
      cmds.push(`BT ${font} ${size} Tf 0 0 0 rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfString(str)}) Tj ET`);
    }
    function textRight(str, xRight, yTop, size, bold) {
      text(str, xRight - approxTextWidth(str, size, bold), yTop, size, bold);
    }
    function textCenter(str, yTop, size, bold) {
      text(str, (THERMAL_W - approxTextWidth(str, size, bold)) / 2, yTop, size, bold);
    }

    return {
      W: THERMAL_W,
      H: THERMAL_H,
      L: MARGIN_X,
      R: THERMAL_W - MARGIN_X,
      solidLine, dashedLine, text, textRight, textCenter,
      toString: () => cmds.join("\n")
    };
  }

  /* =====================================================================
     1) SALE INVOICE — Black & White Thermal Receipt (76mm x 80mm)
     ===================================================================== */
  function downloadSaleInvoicePdf(data) {
    const shopName = sanitizePdfText(data.shopName || "MY SHOP").toUpperCase();
    const invoiceNo = data.invoiceNo || ("INV-" + Date.now().toString().slice(-6));
    const dateStr = data.date || "";
    const customer = sanitizePdfText(data.customer || "Walk-in");
    const currency = data.currency || "₹";
    const items = data.items || [];

    const streams = [];
    let p = createThermalPage();
    let y = MARGIN_Y + 8;

    function drawHeader(cont) {
      p.textCenter(truncateToWidth(shopName, p.R - p.L, 10, true), y, 10, true);
      y += 11;
      p.textCenter(cont ? "SALES RECEIPT (CONT.)" : "SALES RECEIPT", y, 7.5, true);
      y += 7;
      p.solidLine(y, 0.8);
      y += 9;
      if (!cont) {
        p.text(`Inv: ${truncateToWidth(invoiceNo, 95, 6.8, false)}`, p.L, y, 6.8, false);
        p.textRight(`${dateStr}`, p.R, y, 6.8, false);
        y += 9;
        p.text(`Cust: ${truncateToWidth(customer, p.R - p.L - 25, 6.8, false)}`, p.L, y, 6.8, false);
        y += 6;
        p.dashedLine(y);
        y += 9;
      }
      // Columns
      p.text("ITEM", p.L, y, 6.8, true);
      p.textRight("QTY", p.R - 74, y, 6.8, true);
      p.textRight("RATE", p.R - 39, y, 6.8, true);
      p.textRight("AMT", p.R, y, 6.8, true);
      y += 4;
      p.solidLine(y, 0.5);
      y += 9;
    }

    drawHeader(false);

    let totalQty = 0;
    let grandTotal = 0;

    items.forEach((it) => {
      if (y > p.H - 46) {
        streams.push(p.toString());
        p = createThermalPage();
        y = MARGIN_Y + 8;
        drawHeader(true);
      }
      const qty = Number(it.quantity || 0);
      const price = Number(it.unit_sale_price || 0);
      const lineTotal = qty * price;
      totalQty += qty;
      grandTotal += lineTotal;

      const name = truncateToWidth(it.product_name || "Item", 96, 6.8, false);
      p.text(name, p.L, y, 6.8, false);
      p.textRight(String(qty), p.R - 74, y, 6.8, false);
      p.textRight(price.toFixed(0), p.R - 39, y, 6.8, false);
      p.textRight(lineTotal.toFixed(2), p.R, y, 6.8, true);
      y += 10;
    });

    p.dashedLine(y - 3);
    y += 7;
    p.text(`Total Qty: ${totalQty}`, p.L, y, 7, false);
    y += 9;
    p.solidLine(y - 5, 0.9);
    p.text("TOTAL", p.L, y + 3, 9, true);
    p.textRight(fmtPdfMoney(grandTotal, currency), p.R, y + 3, 9, true);
    y += 10;
    p.solidLine(y, 0.9);
    y += 11;
    p.textCenter("THANK YOU!", y, 7.2, true);

    streams.push(p.toString());
    const bytes = buildPdfBytes(streams, THERMAL_W, THERMAL_H);
    const safeName = invoiceNo.replace(/[^a-zA-Z0-9_-]/g, "_");
    triggerDownload(bytes, `${safeName}_thermal_76x80.pdf`);
  }

  /* =====================================================================
     2) STOCK-UP INVOICE — Black & White Thermal Receipt (76mm x 80mm)
     ===================================================================== */
  function downloadStockInvoicePdf(data) {
    const shopName = sanitizePdfText(data.shopName || "MY SHOP").toUpperCase();
    const invoiceNo = data.invoiceNo || ("STK-" + Date.now().toString().slice(-6));
    const dateStr = data.date || "";
    const currency = data.currency || "₹";
    const items = data.items || [];

    const streams = [];
    let p = createThermalPage();
    let y = MARGIN_Y + 8;

    function drawHeader(cont) {
      p.textCenter(truncateToWidth(shopName, p.R - p.L, 10, true), y, 10, true);
      y += 11;
      p.textCenter(cont ? "STOCK SLIP (CONT.)" : "STOCK-UP SLIP", y, 7.5, true);
      y += 7;
      p.solidLine(y, 0.8);
      y += 9;
      if (!cont) {
        p.text(`Ref: ${truncateToWidth(invoiceNo, 95, 6.8, false)}`, p.L, y, 6.8, false);
        p.textRight(`${dateStr}`, p.R, y, 6.8, false);
        y += 6;
        p.dashedLine(y);
        y += 9;
      }
      p.text("PRODUCT", p.L, y, 6.8, true);
      p.textRight("SKU", p.R - 64, y, 6.8, true);
      p.textRight("QTY", p.R - 40, y, 6.8, true);
      p.textRight("PRICE", p.R, y, 6.8, true);
      y += 4;
      p.solidLine(y, 0.5);
      y += 9;
    }

    drawHeader(false);

    items.forEach((it) => {
      if (y > p.H - 30) {
        streams.push(p.toString());
        p = createThermalPage();
        y = MARGIN_Y + 8;
        drawHeader(true);
      }
      const name = truncateToWidth(it.name || "Product", 82, 6.6, false);
      const sku = truncateToWidth(it.sku || "-", 36, 6.2, false);
      const qty = String(it.stock ?? 0);
      const singlePrice = fmtPdfMoney(it.store_price ?? it.price ?? 0, currency);

      p.text(name, p.L, y, 6.6, false);
      p.textRight(sku, p.R - 64, y, 6.2, false);
      p.textRight(qty, p.R - 40, y, 6.6, true);
      p.textRight(singlePrice, p.R, y, 6.4, true);
      y += 10;
    });

    p.dashedLine(y - 2);
    y += 9;
    p.textCenter("76x80mm B&W THERMAL RECORD", y, 6.4, false);

    streams.push(p.toString());
    const bytes = buildPdfBytes(streams, THERMAL_W, THERMAL_H);
    const safeName = invoiceNo.replace(/[^a-zA-Z0-9_-]/g, "_");
    triggerDownload(bytes, `${safeName}_thermal_76x80.pdf`);
  }

  window.InvoicePdf = { downloadSaleInvoicePdf, downloadStockInvoicePdf };
})();

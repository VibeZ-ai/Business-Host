/* =====================================================================
   Zero-dependency offline PDF 1.4 Invoice Generator
   Generates valid, downloadable PDF files directly in the browser.
   Supports:
     1) Sale Invoice (Shop name, customer, items, qty, selling price, total)
     2) Product Stock-Up Invoice (Product, Opening Stock Qty, SKU No., Single Item Price)
   ===================================================================== */
(function () {
  function sanitizePdfText(str) {
    // Standard PDF Helvetica uses WinAnsiEncoding; replace ₹ (not in WinAnsi) with Rs.
    return String(str ?? "")
      .replace(/₹/g, "Rs. ")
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
    const prefix = cur ? (cur + (cur.endsWith(".") ? " " : " ")) : "";
    const abs = Math.abs(n);
    const s = abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (n < 0 ? "-" : "") + prefix + s;
  }

  // Approximate Helvetica character width ratio for right/center alignment
  function approxTextWidth(str, fontSize, isBold) {
    const s = sanitizePdfText(str);
    const avg = isBold ? 0.56 : 0.52;
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "i" || ch === "l" || ch === "I" || ch === "." || ch === "," || ch === " " || ch === ":") {
        w += 0.28 * fontSize;
      } else if (ch === "W" || ch === "M" || ch === "w" || ch === "m") {
        w += 0.82 * fontSize;
      } else if (ch >= "A" && ch <= "Z") {
        w += 0.68 * fontSize;
      } else {
        w += avg * fontSize;
      }
    }
    return w;
  }

  function truncateToWidth(str, maxWidth, fontSize, isBold) {
    let s = sanitizePdfText(str);
    if (approxTextWidth(s, fontSize, isBold) <= maxWidth) return s;
    while (s.length > 3 && approxTextWidth(s + "...", fontSize, isBold) > maxWidth) {
      s = s.slice(0, -1);
    }
    return s + "...";
  }

  function buildPdfBytes(contentStreams, pageW, pageH) {
    // Build PDF 1.4 objects:
    // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
    // For each page: Page obj + Content stream obj
    const objs = [];
    const addObj = (body) => {
      objs.push(body);
      return objs.length; // 1-based object id
    };

    const pageIds = [];
    // Reserve ids 1..4
    objs.push(""); // 1 Catalog
    objs.push(""); // 2 Pages
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); // 3
    objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); // 4

    for (const stream of contentStreams) {
      const streamBytes = new TextEncoder().encode(stream);
      const contentId = addObj(
        `<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream`
      );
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

  /* Helper class to draw cleanly on an A4 page (595.28 x 841.89 pt) */
  function createPageWriter() {
    const PAGE_W = 595;
    const PAGE_H = 842;
    const MARGIN = 40;
    const cmds = [];

    function rgb(r, g, b) { return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`; }
    function fillRect(x, yTop, w, h, r, g, b) {
      const y = PAGE_H - yTop - h;
      cmds.push(`q ${rgb(r, g, b)} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
    }
    function strokeLine(x1, yTop1, x2, yTop2, lw, r, g, b) {
      const y1 = PAGE_H - yTop1;
      const y2 = PAGE_H - yTop2;
      cmds.push(`q ${lw.toFixed(2)} w ${rgb(r, g, b)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
    }
    function text(str, x, yTop, size, bold, colorRgb) {
      const y = PAGE_H - yTop;
      const font = bold ? "/F2" : "/F1";
      const [r, g, b] = colorRgb || [20, 22, 20];
      cmds.push(`BT ${font} ${size} Tf ${rgb(r, g, b)} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfString(str)}) Tj ET`);
    }
    function textRight(str, xRight, yTop, size, bold, colorRgb) {
      const w = approxTextWidth(str, size, bold);
      text(str, xRight - w, yTop, size, bold, colorRgb);
    }
    function textCenter(str, xCenter, yTop, size, bold, colorRgb) {
      const w = approxTextWidth(str, size, bold);
      text(str, xCenter - w / 2, yTop, size, bold, colorRgb);
    }

    return {
      PAGE_W, PAGE_H, MARGIN,
      CONTENT_W: PAGE_W - MARGIN * 2,
      fillRect, strokeLine, text, textRight, textCenter,
      toString: () => cmds.join("\n")
    };
  }

  /* =====================================================================
     1) SALE INVOICE PDF (Customer Invoice)
     Shows: Shop Name, Invoice #, Date, Customer Name (if provided),
            Items (Product, SKU, Qty, Selling Price, Line Total), Grand Total
     ===================================================================== */
  function downloadSaleInvoicePdf(data) {
    const shopName = sanitizePdfText(data.shopName || "MY SHOP").toUpperCase();
    const invoiceNo = data.invoiceNo || ("INV-" + Date.now().toString().slice(-6));
    const dateStr = data.date || "";
    const customer = sanitizePdfText(data.customer || "Walk-in Customer");
    const currency = data.currency || "₹";
    const items = data.items || [];

    const streams = [];
    let p = createPageWriter();
    let y = 0;

    function drawHeader(isContinuation) {
      // Dark header band
      p.fillRect(0, 0, p.PAGE_W, isContinuation ? 54 : 96, 18, 22, 18);
      // Acid green accent strip
      p.fillRect(0, isContinuation ? 54 : 96, p.PAGE_W, 4, 215, 242, 50);

      p.text(shopName, p.MARGIN, isContinuation ? 32 : 42, isContinuation ? 15 : 22, true, [245, 247, 242]);
      if (!isContinuation) {
        p.text("SALES INVOICE", p.MARGIN, 66, 11, true, [215, 242, 50]);
        p.textRight(`Invoice #: ${invoiceNo}`, p.PAGE_W - p.MARGIN, 38, 10, true, [245, 247, 242]);
        p.textRight(`Date: ${dateStr}`, p.PAGE_W - p.MARGIN, 56, 10, false, [205, 210, 200]);
        p.textRight(`Customer: ${customer}`, p.PAGE_W - p.MARGIN, 74, 10, false, [205, 210, 200]);
        y = 128;
      } else {
        p.textRight(`Invoice #: ${invoiceNo} (cont.)`, p.PAGE_W - p.MARGIN, 32, 10, false, [205, 210, 200]);
        y = 84;
      }
    }

    function drawTableHeader() {
      p.fillRect(p.MARGIN, y, p.CONTENT_W, 24, 30, 34, 30);
      const ty = y + 16;
      p.text("#", p.MARGIN + 8, ty, 9, true, [215, 242, 50]);
      p.text("PRODUCT", p.MARGIN + 32, ty, 9, true, [215, 242, 50]);
      p.text("SKU", p.MARGIN + 250, ty, 9, true, [215, 242, 50]);
      p.textCenter("QTY", p.MARGIN + 345, ty, 9, true, [215, 242, 50]);
      p.textRight("SELLING PRICE", p.MARGIN + 430, ty, 9, true, [215, 242, 50]);
      p.textRight("AMOUNT", p.PAGE_W - p.MARGIN - 8, ty, 9, true, [215, 242, 50]);
      y += 24;
    }

    drawHeader(false);
    drawTableHeader();

    let totalQty = 0;
    let grandTotal = 0;

    items.forEach((it, idx) => {
      if (y > p.PAGE_H - 120) {
        streams.push(p.toString());
        p = createPageWriter();
        drawHeader(true);
        drawTableHeader();
      }
      const qty = Number(it.quantity || 0);
      const price = Number(it.unit_sale_price || 0);
      const lineTotal = qty * price;
      totalQty += qty;
      grandTotal += lineTotal;

      if (idx % 2 === 1) {
        p.fillRect(p.MARGIN, y, p.CONTENT_W, 24, 246, 247, 244);
      }
      p.strokeLine(p.MARGIN, y + 24, p.PAGE_W - p.MARGIN, y + 24, 0.5, 215, 218, 212);

      const ty = y + 16;
      const prodName = truncateToWidth(it.product_name || "Item", 206, 9.5, true);
      const sku = truncateToWidth(it.product_sku || "-", 72, 8.5, false);

      p.text(String(idx + 1), p.MARGIN + 8, ty, 9, false, [90, 95, 90]);
      p.text(prodName, p.MARGIN + 32, ty, 9.5, true, [20, 22, 20]);
      p.text(sku, p.MARGIN + 250, ty, 8.5, false, [85, 90, 85]);
      p.textCenter(String(qty), p.MARGIN + 345, ty, 9.5, false, [20, 22, 20]);
      p.textRight(fmtPdfMoney(price, currency), p.MARGIN + 430, ty, 9, false, [20, 22, 20]);
      p.textRight(fmtPdfMoney(lineTotal, currency), p.PAGE_W - p.MARGIN - 8, ty, 9.5, true, [20, 22, 20]);
      y += 24;
    });

    // Totals block
    y += 18;
    const boxW = 230;
    const boxX = p.PAGE_W - p.MARGIN - boxW;
    p.fillRect(boxX, y, boxW, 24, 242, 244, 238);
    p.text("Total Quantity:", boxX + 10, y + 16, 9.5, false, [60, 65, 60]);
    p.textRight(`${totalQty} unit(s)`, boxX + boxW - 10, y + 16, 9.5, true, [20, 22, 20]);
    y += 24;

    p.fillRect(boxX, y, boxW, 32, 18, 22, 18);
    p.text("GRAND TOTAL", boxX + 10, y + 20, 10.5, true, [215, 242, 50]);
    p.textRight(fmtPdfMoney(grandTotal, currency), boxX + boxW - 10, y + 20, 11.5, true, [255, 255, 255]);
    y += 50;

    // Footer
    p.strokeLine(p.MARGIN, p.PAGE_H - 52, p.PAGE_W - p.MARGIN, p.PAGE_H - 52, 0.5, 200, 204, 198);
    p.text(`Thank you for shopping with ${shopName}!`, p.MARGIN, p.PAGE_H - 36, 9, true, [60, 65, 60]);
    p.textRight(`Generated on ${new Date().toLocaleString()}`, p.PAGE_W - p.MARGIN, p.PAGE_H - 36, 8, false, [120, 125, 120]);

    streams.push(p.toString());
    const bytes = buildPdfBytes(streams, p.PAGE_W, p.PAGE_H);
    const safeName = invoiceNo.replace(/[^a-zA-Z0-9_-]/g, "_");
    triggerDownload(bytes, `${safeName}.pdf`);
  }

  /* =====================================================================
     2) PRODUCT STOCK-UP INVOICE PDF
     Shows ONLY: Product, Opening Stock Quantity, SKU No., Single Item Price
     ===================================================================== */
  function downloadStockInvoicePdf(data) {
    const shopName = sanitizePdfText(data.shopName || "MY SHOP").toUpperCase();
    const invoiceNo = data.invoiceNo || ("STK-" + Date.now().toString().slice(-6));
    const dateStr = data.date || "";
    const currency = data.currency || "₹";
    const items = data.items || [];

    const streams = [];
    let p = createPageWriter();
    let y = 0;

    function drawHeader(isContinuation) {
      p.fillRect(0, 0, p.PAGE_W, isContinuation ? 54 : 86, 18, 22, 18);
      p.fillRect(0, isContinuation ? 54 : 86, p.PAGE_W, 4, 215, 242, 50);

      p.text(shopName, p.MARGIN, isContinuation ? 32 : 40, isContinuation ? 15 : 21, true, [245, 247, 242]);
      if (!isContinuation) {
        p.text("STOCK-UP INVOICE", p.MARGIN, 63, 11, true, [215, 242, 50]);
        p.textRight(`Invoice #: ${invoiceNo}`, p.PAGE_W - p.MARGIN, 38, 10, true, [245, 247, 242]);
        p.textRight(`Date: ${dateStr}`, p.PAGE_W - p.MARGIN, 56, 10, false, [205, 210, 200]);
        y = 116;
      } else {
        p.textRight(`Invoice #: ${invoiceNo} (cont.)`, p.PAGE_W - p.MARGIN, 32, 10, false, [205, 210, 200]);
        y = 84;
      }
    }

    function drawTableHeader() {
      p.fillRect(p.MARGIN, y, p.CONTENT_W, 26, 30, 34, 30);
      const ty = y + 17;
      p.text("PRODUCT", p.MARGIN + 10, ty, 9.5, true, [215, 242, 50]);
      p.text("SKU NO.", p.MARGIN + 235, ty, 9.5, true, [215, 242, 50]);
      p.textCenter("OPENING STOCK QTY", p.MARGIN + 365, ty, 9.5, true, [215, 242, 50]);
      p.textRight("SINGLE ITEM PRICE", p.PAGE_W - p.MARGIN - 10, ty, 9.5, true, [215, 242, 50]);
      y += 26;
    }

    drawHeader(false);
    drawTableHeader();

    items.forEach((it, idx) => {
      if (y > p.PAGE_H - 90) {
        streams.push(p.toString());
        p = createPageWriter();
        drawHeader(true);
        drawTableHeader();
      }
      if (idx % 2 === 1) {
        p.fillRect(p.MARGIN, y, p.CONTENT_W, 26, 246, 247, 244);
      }
      p.strokeLine(p.MARGIN, y + 26, p.PAGE_W - p.MARGIN, y + 26, 0.5, 215, 218, 212);

      const ty = y + 17;
      const prodName = truncateToWidth(it.name || "Product", 215, 10, true);
      const sku = truncateToWidth(it.sku || "-", 90, 9, false);
      const qty = String(it.stock ?? 0);
      const singlePrice = fmtPdfMoney(it.store_price ?? it.price ?? 0, currency);

      p.text(prodName, p.MARGIN + 10, ty, 10, true, [20, 22, 20]);
      p.text(sku, p.MARGIN + 235, ty, 9, false, [75, 80, 75]);
      p.textCenter(qty, p.MARGIN + 365, ty, 10, true, [20, 22, 20]);
      p.textRight(singlePrice, p.PAGE_W - p.MARGIN - 10, ty, 10, true, [20, 22, 20]);
      y += 26;
    });

    p.strokeLine(p.MARGIN, p.PAGE_H - 52, p.PAGE_W - p.MARGIN, p.PAGE_H - 52, 0.5, 200, 204, 198);
    p.text(`${shopName} - Inventory Stock-Up Record`, p.MARGIN, p.PAGE_H - 36, 9, false, [80, 85, 80]);
    p.textRight(`Generated on ${new Date().toLocaleString()}`, p.PAGE_W - p.MARGIN, p.PAGE_H - 36, 8, false, [120, 125, 120]);

    streams.push(p.toString());
    const bytes = buildPdfBytes(streams, p.PAGE_W, p.PAGE_H);
    const safeName = invoiceNo.replace(/[^a-zA-Z0-9_-]/g, "_");
    triggerDownload(bytes, `${safeName}.pdf`);
  }

  window.InvoicePdf = { downloadSaleInvoicePdf, downloadStockInvoicePdf };
})();

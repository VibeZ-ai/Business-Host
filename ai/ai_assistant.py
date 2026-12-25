#!/usr/bin/env python3
"""
Business Ledger AI Assistant (Python + NumPy + Pandas + optional MATLAB + optional Gemini API)
Strictly scoped to the authenticated user's isolated SQLite database (--db).
"""
import argparse
import datetime
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys

try:
    import numpy as np
    import pandas as pd
    HAS_SCI = True
except Exception:
    HAS_SCI = False

try:
    from google import genai
    HAS_GEMINI = True
except Exception:
    HAS_GEMINI = False


def fetch_analytics(db_path):
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        prods = [dict(r) for r in conn.execute("SELECT * FROM products WHERE is_deleted=0")]
        sales = [dict(r) for r in conn.execute("SELECT * FROM sales WHERE is_deleted=0")]
    finally:
        conn.close()

    today = datetime.date.today().isoformat()
    today_sales = [s for s in sales if s["sale_date"] == today]
    rev_today = sum(s["quantity"] * s["unit_sale_price"] for s in today_sales)
    profit_today = sum(s["quantity"] * (s["unit_sale_price"] - s["cost_price_snapshot"]) for s in today_sales)
    low_stock = [p for p in prods if p["stock"] <= p["min_stock"]]

    forecast_7d = None
    top_product = None
    slope = 0.0

    if HAS_SCI and sales:
        df_s = pd.DataFrame(sales)
        df_s["revenue"] = df_s["quantity"] * df_s["unit_sale_price"]
        df_s["profit"] = df_s["quantity"] * (df_s["unit_sale_price"] - df_s["cost_price_snapshot"])
        daily = df_s.groupby("sale_date", as_index=False)[["revenue", "profit"]].sum().sort_values("sale_date")
        if len(daily) >= 2:
            x = np.arange(len(daily), dtype=float)
            y = daily["profit"].to_numpy(dtype=float)
            slope, intercept = np.polyfit(x, y, 1)
            future_x = np.arange(len(daily), len(daily) + 7, dtype=float)
            preds = np.maximum(0.0, slope * future_x + intercept)
            forecast_7d = round(float(np.sum(preds)), 2)
        if prods:
            df_p = pd.DataFrame(prods)[["id", "name"]]
            merged = df_s.merge(df_p, left_on="product_id", right_on="id", how="left")
            top_grp = merged.groupby("name")["quantity"].sum().sort_values(ascending=False)
            if not top_grp.empty:
                top_product = f"{top_grp.index[0]} ({int(top_grp.iloc[0])} units)"

    # Optional MATLAB / Octave execution for advanced forecast verification
    matlab_status = "not_installed"
    if shutil.which("matlab") or shutil.which("octave"):
        m_script = os.path.join(os.path.dirname(__file__), "analytics.m")
        if os.path.exists(m_script):
            matlab_status = "available"
            try:
                cmd = ["octave", "--quiet", m_script, db_path] if shutil.which("octave") else [
                    "matlab", "-batch", f"run('{m_script}')"
                ]
                subprocess.run(cmd, timeout=10, capture_output=True, text=True)
                matlab_status = "executed"
            except Exception:
                matlab_status = "fallback_numpy"

    return {
        "products": prods,
        "sales_count": len(sales),
        "today_revenue": round(rev_today, 2),
        "today_profit": round(profit_today, 2),
        "low_stock": [p["name"] for p in low_stock],
        "forecast_7d_profit": forecast_7d,
        "daily_trend_slope": round(float(slope), 2),
        "top_product": top_product,
        "numpy_pandas": HAS_SCI,
        "matlab_status": matlab_status,
    }


def try_execute_command(db_path, msg):
    low = msg.strip().lower()
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        # Add product command: add product <name> cost <c> market <m> store <s> stock <q>
        m_add = re.match(r"^(?:add|create|new)\s+product\s+(.+)$", msg.strip(), re.I)
        if m_add:
            rest = m_add.group(1)
            cost = float(re.search(r"cost\s+(\d+(?:\.\d+)?)", rest, re.I).group(1)) if re.search(r"cost\s+(\d+(?:\.\d+)?)", rest, re.I) else 0.0
            market = float(re.search(r"market\s+(\d+(?:\.\d+)?)", rest, re.I).group(1)) if re.search(r"market\s+(\d+(?:\.\d+)?)", rest, re.I) else 0.0
            store = float(re.search(r"(?:store|price|sell)\s+(\d+(?:\.\d+)?)", rest, re.I).group(1)) if re.search(r"(?:store|price|sell)\s+(\d+(?:\.\d+)?)", rest, re.I) else market
            stock = int(re.search(r"stock\s+(\d+)", rest, re.I).group(1)) if re.search(r"stock\s+(\d+)", rest, re.I) else 10
            name = re.split(r"\b(?:cost|market|store|price|sell|stock)\b", rest, flags=re.I)[0].strip(" ,:-")
            if name:
                sku = re.sub(r"[^A-Z0-9]", "", name.upper())[:3] or "PRD"
                sku = f"{sku}-{int(datetime.datetime.now().timestamp()) % 900 + 100}"
                conn.execute(
                    "INSERT INTO products (sku,name,category,unit,cost_price,market_price,store_price,stock,min_stock,description) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    (sku, name, "General", "pcs", cost, market, store, stock, 5, "Added via AI Assistant"),
                )
                conn.commit()
                return True, f"Added product **{name}** (SKU {sku}) — Cost {cost}, Market {market}, Store {store}, Stock {stock}."

        # Remove/delete product
        m_del = re.match(r"^(?:remove|delete)\s+product\s+(.+)$", msg.strip(), re.I)
        if m_del:
            target = m_del.group(1).strip()
            row = conn.execute("SELECT id, name FROM products WHERE is_deleted=0 AND lower(name) LIKE ? LIMIT 1", (f"%{target.lower()}%",)).fetchone()
            if row:
                conn.execute("UPDATE products SET is_deleted=1 WHERE id=?", (row["id"],))
                conn.commit()
                return True, f"Removed product **{row['name']}** from your inventory."
            return True, f"Could not find an active product matching '{target}'."

        # Post newsletter/ticker reminder
        m_news = re.match(r"^(?:post|pin|remind|newsletter)\s*[:\-]?\s+(.+)$", msg.strip(), re.I)
        if m_news and len(m_news.group(1).strip()) > 3:
            text = m_news.group(1).strip()
            conn.execute("INSERT INTO news_messages (tag, message, is_pinned, is_done) VALUES ('NEWS', ?, 1, 0)", (text,))
            conn.commit()
            return True, f"Posted to the top queue ticker: \"{text}\""
    finally:
        conn.close()
    return False, None


def call_gemini(api_key, user_msg, analytics):
    if not HAS_GEMINI or not api_key:
        return None
    try:
        client = genai.Client(api_key=api_key)
        sys_prompt = (
            "You are the user's private Business & Newsletter AI Assistant inside their offline ledger app. "
            "Be concise, practical, and friendly. Here is their live private database snapshot:\n"
            f"- Today's Revenue: {analytics['today_revenue']}\n"
            f"- Today's Profit: {analytics['today_profit']}\n"
            f"- Low Stock Items: {', '.join(analytics['low_stock']) or 'None'}\n"
            f"- Top Product: {analytics['top_product'] or 'N/A'}\n"
            f"- 7-Day Profit Forecast (NumPy): {analytics['forecast_7d_profit']}\n"
            f"- Active Products Count: {len(analytics['products'])}\n"
        )
        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[sys_prompt, user_msg],
        )
        return resp.text
    except Exception:
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True)
    parser.add_argument("--message", required=True)
    parser.add_argument("--api-key", default=os.environ.get("GEMINI_API_KEY", ""))
    args = parser.parse_args()

    acted, reply = try_execute_command(args.db, args.message)
    analytics = fetch_analytics(args.db)

    if not acted:
        gem = call_gemini(args.api_key, args.message, analytics)
        if gem:
            reply = gem
        else:
            reply = (
                f"Today's Revenue: {analytics['today_revenue']} | Today's Profit: {analytics['today_profit']} | "
                f"Low Stock: {', '.join(analytics['low_stock']) or 'None'} | "
                f"Top Product: {analytics['top_product'] or 'N/A'} | "
                f"7-Day Profit Forecast: {analytics['forecast_7d_profit']}"
            )

    print(json.dumps({
        "ok": True,
        "engine": "python+numpy+pandas" if HAS_SCI else "python-stdlib",
        "matlab": analytics["matlab_status"],
        "gemini": bool(HAS_GEMINI and args.api_key),
        "mutated": acted,
        "reply": reply,
        "analytics": {
            "today_revenue": analytics["today_revenue"],
            "today_profit": analytics["today_profit"],
            "forecast_7d_profit": analytics["forecast_7d_profit"],
            "trend_slope": analytics["daily_trend_slope"],
            "low_stock_count": len(analytics["low_stock"]),
        },
    }))


if __name__ == "__main__":
    main()

/* Tab: AI Assistant — Business & Newsletter Chatbot + Product Command Engine (Python/NumPy/Pandas/MATLAB/Gemini bridge) */
(function () {
  const { state, esc, toast, flashSaved } = window.Store;

  const messages = [
    {
      role: "ai",
      meta: "SYSTEM READY",
      text: "Hello! I'm your private AI Business & Newsletter Assistant. I only access YOUR isolated database.\n\nTry commands like:\n• summarize today\n• show low stock\n• forecast next week\n• draft newsletter\n• add product Mango Juice cost 30 market 55 store 45 stock 20\n• remove product Mango Juice\n• increase stock of Basmati Rice by 10\n• change price of Tea to 260\n• post: Weekend 10% offer!"
    }
  ];

  function renderMd(txt) {
    return esc(txt)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, '<code class="mono" style="background:rgba(0,0,0,0.08);padding:1px 4px;border-radius:2px">$1</code>')
      .replace(/\n/g, "<br>");
  }

  function render(root, contextActions) {
    contextActions.innerHTML = `<span class="badge badge-accent">PRIVATE DB · ${esc((state.user && state.user.username) || "USER").toUpperCase()}</span>`;

    const chips = [
      "summarize today",
      "show low stock",
      "forecast next week",
      "draft newsletter",
      "add product Mango Juice cost 30 market 55 store 45 stock 20"
    ];

    root.innerHTML = `
      <section class="home-charts-grid" style="grid-template-columns:minmax(0,1fr) 290px;align-items:start">
        <div class="card card-paper" style="display:flex;flex-direction:column;height:calc(100vh - 150px);min-height:420px">
          <div class="receipt-header" style="padding:10px 14px">
            <div>
              <div class="micro-label" style="color:var(--ink-muted-dark)">AI ASSISTANT · PYTHON / NUMPY / PANDAS / MATLAB / GEMINI</div>
              <div style="font-size:15px;font-weight:800;font-family:var(--font-mono)">Business &amp; Newsletter Chatbot</div>
            </div>
            <button class="btn btn-sm" id="ai-clear-chat" style="background:var(--bg-dark-card-2);color:var(--ink-on-dark)">CLEAR</button>
          </div>

          <div id="ai-chat-log" style="flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px">
            ${messages.map(m => `
              <div style="display:flex;flex-direction:column;align-items:${m.role === "user" ? "flex-end" : "flex-start"}">
                <span class="micro-label" style="font-size:8.5px;margin-bottom:2px">${m.role === "user" ? "YOU" : esc(m.meta || "AI ASSISTANT")}</span>
                <div style="max-width:86%;padding:9px 11px;border:1px solid var(--border);border-radius:3px;font-size:12.5px;line-height:1.45;background:${m.role === "user" ? "var(--bg-dark-card)" : "var(--bg-surface-2)"};color:${m.role === "user" ? "var(--ink-on-dark)" : "var(--ink)"};${m.role === "ai" ? "border-left:3px solid var(--accent);" : ""}">
                  ${renderMd(m.text)}
                </div>
              </div>`).join("")}
          </div>

          <div style="padding:6px 10px;border-top:1px solid var(--border-soft);background:var(--bg-paper-2);display:flex;gap:5px;flex-wrap:wrap">
            ${chips.map(c => `<button type="button" class="btn btn-sm" data-ai-chip="${esc(c)}" style="height:22px;font-size:9.5px">${esc(c.length > 30 ? c.slice(0, 29) + "…" : c)}</button>`).join("")}
          </div>

          <form id="ai-chat-form" style="display:grid;grid-template-columns:1fr auto;gap:6px;padding:9px 10px;border-top:1px solid var(--border);background:var(--bg-paper)">
            <input class="input" id="ai-chat-input" placeholder="Ask a question or command (add/remove/update products, draft newsletter)…" autocomplete="off" required />
            <button class="btn btn-accent" type="submit" id="ai-send-btn">SEND</button>
          </form>
        </div>

        <aside style="display:flex;flex-direction:column;gap:10px;min-width:0">
          <div class="card card-dark">
            <div class="card-head">
              <div class="card-title-group">
                <span class="micro-label" style="color:var(--ink-muted-dark)">ANALYTICS ENGINE</span>
                <span class="card-title">Stack &amp; Isolation</span>
              </div>
            </div>
            <div class="card-body mono" style="font-size:11px;display:flex;flex-direction:column;gap:6px">
              <div>DB File: <span style="color:var(--accent)">${esc(state.dbPath || "data/users/...")}</span></div>
              <div>Python Script: <code>ai/ai_assistant.py</code></div>
              <div>MATLAB Script: <code>ai/analytics.m</code></div>
              <div>C++ Backend: <code>backend/cpp/server.cpp</code></div>
              <div style="font-size:10px;color:var(--ink-muted-dark);margin-top:4px">
                Works out-of-the-box with built-in AI command &amp; regression engine, and automatically upgrades to Python+NumPy+Pandas+MATLAB+Gemini when installed!
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div class="card-title-group">
                <span class="micro-label">OPTIONAL</span>
                <span class="card-title">Gemini API Key</span>
              </div>
            </div>
            <div class="card-body" style="display:flex;flex-direction:column;gap:7px">
              <input class="input mono" id="ai-gem-key" type="password" placeholder="AIza... (stored only in your DB)" value="${esc((state.settings || {}).gemini_api_key || "")}" />
              <button class="btn btn-sm btn-accent" id="ai-save-key">SAVE KEY</button>
              <span class="prod-sku">Requires Python + <code>pip install -r ai/requirements.txt</code> for live Gemini responses.</span>
            </div>
          </div>
        </aside>
      </section>
    `;

    const logEl = root.querySelector("#ai-chat-log");
    logEl.scrollTop = logEl.scrollHeight;

    async function sendMessage(text) {
      const msg = String(text || "").trim();
      if (!msg) return;
      messages.push({ role: "user", text: msg });
      render(root, contextActions);
      try {
        const res = await window.Api.aiChat(msg, (state.settings || {}).gemini_api_key || "");
        messages.push({
          role: "ai",
          meta: (res.gemini ? "GEMINI + " : "") + String(res.engine || "AI").toUpperCase(),
          text: res.reply || "Done."
        });
        if (res.mutated) {
          flashSaved("AI UPDATED DB");
          toast("Database updated by AI Assistant", "good", true);
          await window.App.reload(false);
        }
      } catch (err) {
        messages.push({ role: "ai", meta: "ERROR", text: "Error: " + err.message });
      }
      render(root, contextActions);
    }

    root.querySelector("#ai-chat-form").onsubmit = (e) => {
      e.preventDefault();
      const inp = root.querySelector("#ai-chat-input");
      const val = inp.value;
      inp.value = "";
      sendMessage(val);
    };

    root.querySelectorAll("[data-ai-chip]").forEach(b => {
      b.onclick = () => sendMessage(b.dataset.aiChip);
    });

    root.querySelector("#ai-clear-chat").onclick = () => {
      messages.length = 1;
      render(root, contextActions);
    };

    root.querySelector("#ai-save-key").onclick = async () => {
      const k = root.querySelector("#ai-gem-key").value.trim();
      try {
        await window.Api.saveSettings({ gemini_api_key: k });
        state.settings.gemini_api_key = k;
        flashSaved();
        toast(k ? "Gemini API key saved to your private DB" : "Gemini API key cleared", "good");
      } catch (err) { toast(err.message, "error"); }
    };
  }

  window.AiView = { render };
})();

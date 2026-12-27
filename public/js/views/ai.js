/* Tab: AI Chat — Clean full-width business chatbot & command engine */
(function () {
  const { state, esc, toast, flashSaved } = window.Store;

  const messages = [
    {
      role: "ai",
      meta: "AI ASSISTANT",
      text: "Hello! Ask me anything or run a business command.\n\nTry:\n• `summarize today`\n• `show low stock`\n• `list products`\n• `sell 2 Basmati Rice`\n• `add product Mango Juice cost 30 market 55 store 45 stock 20`\n• `change price of Tea to 260`\n• `add expense 150 for delivery`\n• `post: Weekend 10% offer!`\n• `help` for all commands"
    }
  ];

  function renderMd(txt) {
    return esc(txt)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, '<code class="mono" style="background:rgba(0,0,0,0.08);padding:1px 4px;border-radius:2px">$1</code>')
      .replace(/\n/g, "<br>");
  }

  function render(root, contextActions) {
    if (contextActions) {
      contextActions.innerHTML = `<span class="badge badge-accent">${esc((state.user && state.user.username) || "USER").toUpperCase()}</span>`;
    }

    const chips = [
      "summarize today",
      "show low stock",
      "list products",
      "forecast next week",
      "draft newsletter",
      "help"
    ];

    root.innerHTML = `
      <section class="ai-chat-shell">
        <div class="card card-paper ai-chat-card">
          <div class="receipt-header ai-chat-header">
            <div style="font-size:15px;font-weight:800;font-family:var(--font-mono)">Business &amp; Newsletter Chatbot</div>
            <button class="btn btn-sm" id="ai-clear-chat" style="background:var(--bg-dark-card-2);color:var(--ink-on-dark)">CLEAR</button>
          </div>

          <div id="ai-chat-log" class="ai-chat-log">
            ${messages.map(m => `
              <div class="ai-msg-row ${m.role === "user" ? "user" : "ai"}">
                <span class="micro-label" style="font-size:8.5px;margin-bottom:2px">${m.role === "user" ? "YOU" : esc(m.meta || "AI")}</span>
                <div class="ai-msg-bubble ${m.role === "user" ? "user" : "ai"}">
                  ${renderMd(m.text)}
                </div>
              </div>`).join("")}
          </div>

          <div class="ai-chip-bar">
            ${chips.map(c => `<button type="button" class="btn btn-sm ai-chip" data-ai-chip="${esc(c)}">${esc(c)}</button>`).join("")}
          </div>

          <form id="ai-chat-form" class="ai-chat-form">
            <input class="input" id="ai-chat-input" placeholder="Ask a question or type a command…" autocomplete="off" required />
            <button class="btn btn-accent" type="submit" id="ai-send-btn">SEND</button>
          </form>
        </div>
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
          meta: (res.gemini ? "GEMINI" : "AI ASSISTANT"),
          text: res.reply || "Done."
        });
        if (res.mutated) {
          flashSaved("AI UPDATED");
          toast("Updated by AI Assistant", "good", true);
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
  }

  window.AiView = { render };
})();

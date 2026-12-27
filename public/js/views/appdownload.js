/* Tab: Mobile App — Minimal tab with "Made by Sayan Jana" and download button ONLY */
(function () {
  const { toast } = window.Store;
  let deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });

  function render(root) {
    root.innerHTML = `
      <section style="display:flex;align-items:center;justify-content:center;min-height:calc(100dvh - 170px);padding:16px">
        <div class="card card-paper" style="width:100%;max-width:380px;text-align:center;padding:34px 24px;display:flex;flex-direction:column;align-items:center;gap:18px">
          <div style="font-family:var(--font-mono);font-size:15px;font-weight:700;letter-spacing:0.04em">
            Made by <span style="color:var(--ink);background:var(--accent);padding:2px 8px;border:1px solid var(--border-strong);border-radius:3px">Sayan Jana</span>
          </div>
          <button type="button" class="btn btn-accent" id="btn-download-mobile-app" style="height:44px;padding:0 24px;font-size:13px;font-weight:800;letter-spacing:0.06em;width:100%">
            DOWNLOAD MOBILE APP
          </button>
        </div>
      </section>
    `;

    root.querySelector("#btn-download-mobile-app").onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice.catch(() => null);
        deferredPrompt = null;
        if (choice && choice.outcome === "accepted") {
          toast("Mobile app installed!", "good");
        }
        return;
      }
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (isIos) {
        toast("On iPhone/iPad: tap Share → Add to Home Screen", "good");
      } else if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) {
        toast("App is already installed on this device!", "good");
      } else {
        toast("Open browser menu (⋮) → Install App / Add to Home Screen", "good");
      }
    };
  }

  window.AppDownloadView = { render };
})();

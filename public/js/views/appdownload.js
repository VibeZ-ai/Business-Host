/* Tab: Mobile App — Minimal tab with "Made by Sayan Jana" and direct download button */
(function () {
  const { toast } = window.Store;

  function downloadWebAppLauncher() {
    const targetUrl = new URL("./", window.location.href).href;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="Business Host" />
  <meta name="theme-color" content="#d7f232" />
  <title>Business Host</title>
  <meta http-equiv="refresh" content="0; url=${targetUrl}" />
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</head>
<body style="background:#181a14;color:#d7f232;font-family:monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
  Opening <a href="${targetUrl}" style="color:#d7f232;margin-left:6px">Business Host</a>…
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Business-Host.html";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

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
      const promptEvent = window.__bhInstallPrompt;
      if (promptEvent) {
        promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => null);
        window.__bhInstallPrompt = null;
        if (choice && choice.outcome === "accepted") {
          toast("Business Host installed!", "good");
        }
        return;
      }
      if ((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true) {
        toast("Business Host is already installed!", "good");
        return;
      }
      // Fallback: trigger a direct download immediately so the button always downloads on tap
      downloadWebAppLauncher();
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      toast(isIos ? "Downloaded! Or tap Share → Add to Home Screen." : "Downloaded Business-Host.html — or tap ⋮ → Install App.", "good");
    };
  }

  window.AppDownloadView = { render };
})();

// Sayfanın kendi dünyasında çalışır: X'in gönderi verisi taşıyan yanıtlarını okur
// ve içerik betiğine iletir. Hiçbir istek değiştirilmez veya yeniden gönderilmez.
(() => {
  if (window.__xdashHooked) return;
  window.__xdashHooked = true;

  const SKIP = /\.(m4s|mp4|m3u8|jpg|jpeg|png|webp|gif|svg|woff2?|css|js)(\?|$)|video\.twimg|pbs\.twimg|abs\.twimg|sentry/i;
  const isXUrl = (u) => /^(https?:)?\/\/([a-z0-9-]+\.)?(x|twitter)\.com\//i.test(u) || u.startsWith("/");

  const post = (src, text) => {
    if (!text || text.indexOf("tweet_results") < 0) return;
    try { window.postMessage({ __xdash: 1, op: src, body: text }, location.origin); } catch (e) {}
  };

  // 1) Sonradan yüklenen sayfalar (kaydırma): fetch + XHR
  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = (args[0] && args[0].url) || String(args[0]);
      if (isXUrl(url) && !SKIP.test(url)) res.clone().text().then((t) => post("net", t)).catch(() => {});
    } catch (e) {}
    return res;
  };

  const XO = XMLHttpRequest.prototype.open;
  const XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u, ...r) {
    this.__xdashUrl = String(u);
    return XO.call(this, m, u, ...r);
  };
  XMLHttpRequest.prototype.send = function (...a) {
    const u = this.__xdashUrl || "";
    if (isXUrl(u) && !SKIP.test(u)) {
      this.addEventListener("load", () => {
        try {
          if (this.responseType === "" || this.responseType === "text") post("net", this.responseText);
          else if (this.responseType === "json") post("net", JSON.stringify(this.response));
        } catch (e) {}
      });
    }
    return XS.apply(this, a);
  };

  // 2) İlk sayfa: yeni X verileri HTML içine gömülü script'lerle gönderiyor (kendini siliyor)
  const seen = new WeakSet();
  const grab = (node) => {
    if (node.tagName === "SCRIPT" && !seen.has(node)) {
      seen.add(node);
      const t = node.textContent;
      if (t && t.indexOf("tweet_results") >= 0) post("ssr", t);
    }
  };
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      grab(n);
      if (n.querySelectorAll) n.querySelectorAll("script").forEach(grab);
    }
  }).observe(document, { childList: true, subtree: true });
  // observer'dan önce eklenmiş olabilecekler
  document.querySelectorAll("script").forEach(grab);
})();

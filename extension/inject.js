// Sayfanın kendi dünyasında çalışır: X'in zaman akışı yanıtlarını (GraphQL) okur
// ve içerik betiğine iletir. Hiçbir istek değiştirilmez veya yeniden gönderilmez.
(() => {
  if (window.__xdashHooked) return;
  window.__xdashHooked = true;
  const RX = /\/graphql\/[^/]+\/(UserTweets|UserTweetsAndReplies|SearchTimeline|UserByScreenName)\b/;

  const post = (url, text) => {
    const m = String(url).match(RX);
    if (!m || !text) return;
    try { window.postMessage({ __xdash: 1, op: m[1], body: text }, location.origin); } catch (e) {}
  };

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = (args[0] && args[0].url) || String(args[0]);
      if (RX.test(url)) res.clone().text().then((t) => post(url, t)).catch(() => {});
    } catch (e) {}
    return res;
  };

  const XO = XMLHttpRequest.prototype.open;
  const XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u, ...r) {
    this.__xdashUrl = u;
    return XO.call(this, m, u, ...r);
  };
  XMLHttpRequest.prototype.send = function (...a) {
    if (RX.test(this.__xdashUrl || "")) {
      this.addEventListener("load", () => {
        try {
          if (this.responseType === "" || this.responseType === "text") post(this.__xdashUrl, this.responseText);
          else if (this.responseType === "json") post(this.__xdashUrl, JSON.stringify(this.response));
        } catch (e) {}
      });
    }
    return XS.apply(this, a);
  };
})();

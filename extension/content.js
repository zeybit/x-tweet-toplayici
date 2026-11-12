// İçerik betiği: yakalanan yanıtları ayrıştırır, kaydeder ve sayfayı otomatik kaydırır.
// Yalnızca eklentinin açtığı toplama penceresinde çalışır; normal X kullanımınızı etkilemez.
(() => {
  let job = null;
  let isJobTab = false;
  let pending = [];
  let seenThisUrl = 0;   // bu sayfada eklenen yeni gönderi
  let idle = 0;          // yeni gönderi gelmeyen kaydırma sayısı
  let cycles = 0;
  let oldStreak = 0;     // başlangıç tarihinden eski gelen ardışık partiler
  let finished = false;
  const IDLE_MAX = 12;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const send = (msg) => new Promise((res) => {
    try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r); }); } catch (e) { res(null); }
  });

  /* ---------------- Ayrıştırma ---------------- */
  const unwrap = (r) => {
    if (!r) return null;
    if (r.__typename === "TweetWithVisibilityResults" && r.tweet) return r.tweet;
    if (r.__typename === "TweetTombstone" || r.__typename === "TweetUnavailable") return null;
    return r.legacy ? r : r.tweet && r.tweet.legacy ? r.tweet : null;
  };

  function collectTweets(node, out) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { for (const n of node) collectTweets(n, out); return; }
    if (node.tweet_results) {
      const r = unwrap(node.tweet_results.result);
      if (r) out.push(r);
      return;
    }
    for (const k in node) collectTweets(node[k], out);
  }

  function parseUser(u) {
    if (!u) return null;
    const L = u.legacy || {}, C = u.core || {};
    const username = C.screen_name || L.screen_name;
    if (!username) return null;
    return {
      username,
      name: C.name || L.name || username,
      description: L.description || (u.profile_bio && u.profile_bio.description) || "",
      followers: L.followers_count || 0,
      following: L.friends_count || 0,
      tweetCount: L.statuses_count || 0,
      avatar: ((u.avatar && u.avatar.image_url) || L.profile_image_url_https || "").replace("_normal", "_200x200"),
      created_at: C.created_at || L.created_at || null,
    };
  }

  function mediaOf(legacy) {
    const list = (legacy.extended_entities && legacy.extended_entities.media) || (legacy.entities && legacy.entities.media) || [];
    return list.map((m) => {
      let url = m.media_url_https || "";
      if ((m.type === "video" || m.type === "animated_gif") && m.video_info && m.video_info.variants) {
        const mp4 = m.video_info.variants.filter((v) => v.content_type === "video/mp4").sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
        if (mp4) url = mp4.url;
      }
      return { type: m.type, thumb: m.media_url_https || "", url };
    });
  }

  function textOf(r) {
    const L = r.legacy;
    let t = (r.note_tweet && r.note_tweet.note_tweet_results && r.note_tweet.note_tweet_results.result && r.note_tweet.note_tweet_results.result.text) || L.full_text || "";
    for (const m of (L.entities && L.entities.media) || []) if (m.url) t = t.replace(m.url, "");
    for (const u of (L.entities && L.entities.urls) || []) if (u.url && u.expanded_url) t = t.split(u.url).join(u.expanded_url);
    return t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
  }

  function authorOf(r) {
    return parseUser(r.core && r.core.user_results && r.core.user_results.result);
  }

  function normalize(r) {
    const L = r.legacy;
    let type = "post";
    let text = textOf(r);
    let media = mediaOf(L);
    const rt = unwrap(L.retweeted_status_result && L.retweeted_status_result.result);
    if (rt) {
      type = "retweet";
      const a = authorOf(rt);
      text = `RT @${a ? a.username : "?"}: ${textOf(rt)}`;
      media = mediaOf(rt.legacy);
    } else if (L.in_reply_to_status_id_str) type = "reply";
    else if (L.is_quote_status) type = "quote";
    const src = rt || r;
    return {
      id: r.rest_id || L.id_str,
      created_at: new Date(L.created_at).toISOString(),
      text, type,
      replyTo: L.in_reply_to_screen_name || null,
      likes: src.legacy.favorite_count || 0,
      retweets: src.legacy.retweet_count || 0,
      replies: src.legacy.reply_count || 0,
      quotes: src.legacy.quote_count || 0,
      bookmarks: src.legacy.bookmark_count || 0,
      impressions: +((src.views && src.views.count) || 0),
      media, hasMedia: media.length > 0,
      lang: L.lang || "",
    };
  }

  /* ---------------- Kaydetme (sıralı) ---------------- */
  let chain = Promise.resolve();
  function save(tweets, user) {
    chain = chain.then(async () => {
      const key = "data:" + job.username.toLowerCase();
      const got = await chrome.storage.local.get(key);
      const d = got[key] || { user: null, tweets: {} };
      let added = 0;
      for (const t of tweets) {
        if (!d.tweets[t.id]) added++;
        d.tweets[t.id] = t;
      }
      if (user && (!d.user || user.followers || !d.user.description)) d.user = Object.assign({}, d.user || {}, user);
      d.updatedAt = Date.now();
      await chrome.storage.local.set({ [key]: d });
      if (added) { seenThisUrl += added; idle = 0; }
      await send({ cmd: "progress", added, total: Object.keys(d.tweets).length });
    }).catch((e) => console.warn("[X Toplayıcı]", e));
    return chain;
  }

  function handle(msg) {
    if (finished || !job) return;
    let json;
    try { json = JSON.parse(msg.body); } catch (e) { return; }
    const target = job.username.toLowerCase();

    if (msg.op === "UserByScreenName") {
      const u = parseUser(json && json.data && json.data.user && json.data.user.result);
      if (u && u.username.toLowerCase() === target) save([], u);
      return;
    }

    const raw = [];
    collectTweets(json, raw);
    let user = null;
    const start = job.start ? new Date(job.start + "T00:00:00") : null;
    const end = job.end ? new Date(job.end + "T23:59:59") : null;
    const keep = [];
    let olderCount = 0, total = 0;
    for (const r of raw) {
      const a = authorOf(r);
      if (!a || a.username.toLowerCase() !== target) continue;
      user = user || a;
      let t;
      try { t = normalize(r); } catch (e) { continue; }
      total++;
      const d = new Date(t.created_at);
      if (start && d < start) { olderCount++; continue; }
      if (end && d > end) continue;
      if (!job.incReplies && t.type === "reply") continue;
      if (!job.incRts && t.type === "retweet") continue;
      keep.push(t);
    }
    // Profil modunda başlangıç tarihinin gerisine geçildiyse dur
    if (job.step === "profile" && start && total >= 3 && olderCount === total) {
      if (++oldStreak >= 2) done("date");
    } else if (total) oldStreak = 0;
    if (keep.length || user) save(keep, user);
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.__xdash) return;
    if (isJobTab) handle(e.data);
    else if (pending) pending.push(e.data);
  });

  /* ---------------- Otomatik kaydırma ---------------- */
  async function done(reason) {
    if (finished) return;
    finished = true;
    await chain;
    await send({ cmd: "urlDone", reason, seen: seenThisUrl });
  }

  function findRetry() {
    return [...document.querySelectorAll('button, div[role="button"]')].find((b) =>
      /^(Retry|Yeniden dene|Tekrar dene|Try again)$/i.test((b.innerText || "").trim()));
  }

  async function loop() {
    // sayfanın yüklenmesini bekle
    for (let i = 0; i < 30 && !document.querySelector("main"); i++) await sleep(500);
    await sleep(2500);
    const [lo, hi] = job.speed === "slow" ? [4500, 7500] : job.speed === "fast" ? [1800, 3000] : [2800, 4800];
    let retries = 0;

    while (!finished) {
      const st = await chrome.storage.local.get("job");
      job = st.job;
      if (!job || !job.active) { finished = true; return; }

      if (/^\/(i\/flow\/login|login)/.test(location.pathname)) { finished = true; send({ cmd: "needLogin" }); return; }

      send({ cmd: "visibility", hidden: document.visibilityState === "hidden" });

      const retry = findRetry();
      if (retry) {
        retries++;
        const wait = Math.min(180000, 45000 + retries * 15000);
        send({ cmd: "status", text: `X geçici sınır uyguladı, ${Math.round(wait / 1000)} sn bekleniyor… (${retries}. deneme)` });
        await sleep(wait);
        if (finished) return;
        retry.click();
        idle = 0;
        await sleep(4000);
        continue;
      }
      retries = 0;

      // boş sonuç (arama ayında gönderi yok / hesap yok)
      if (cycles >= 3 && seenThisUrl === 0 && document.querySelector('[data-testid="emptyState"]')) { done("empty"); return; }

      const h = document.documentElement.scrollHeight;
      if (idle > 0 && idle % 3 === 0) { window.scrollBy(0, -1500); await sleep(700); }
      window.scrollTo({ top: h, behavior: "auto" });
      cycles++;
      idle++;
      if (idle >= IDLE_MAX) { done(seenThisUrl ? "end" : "empty"); return; }
      await sleep(rand(lo, hi));
    }
  }

  send({ cmd: "hello" }).then((r) => {
    if (!r || !r.isJobTab) { pending = null; return; }
    isJobTab = true;
    job = r.job;
    const p = pending; pending = null;
    p.forEach(handle);
    loop();
  });
})();

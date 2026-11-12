// Arka plan: toplama işini yönetir (pencere açma, sayfalar arasında geçiş, durdurma).
const DASH = chrome.runtime.getURL("dashboard.html");

chrome.action.onClicked.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: DASH });
  if (tabs.length) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else chrome.tabs.create({ url: DASH });
});

// Tüm iş yazımları sırayla yapılır
let lock = Promise.resolve();
function withJob(fn) {
  const p = lock.then(async () => {
    const { job } = await chrome.storage.local.get("job");
    const res = await fn(job || null);
    if (job) await chrome.storage.local.set({ job });
    return res;
  });
  lock = p.catch(() => {});
  return p;
}

const ymd = (d) => d.toISOString().slice(0, 10);
const profileUrl = (j) => `https://x.com/${j.username}${j.incReplies ? "/with_replies" : ""}`;
function searchUrl(j, w) {
  let q = `from:${j.username} since:${w.since} until:${w.until}`;
  if (!j.incReplies) q += " -filter:replies";
  if (j.incRts) q += " include:nativeretweets";
  return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
}

// Ay ay geriye doğru tarih pencereleri
function buildWindows(startStr, endStr) {
  const start = new Date(startStr + "T00:00:00Z");
  const endExcl = new Date(new Date(endStr + "T00:00:00Z").getTime() + 864e5);
  const out = [];
  let cur = new Date(Date.UTC(endExcl.getUTCFullYear(), endExcl.getUTCMonth(), 1));
  if (cur.getTime() === endExcl.getTime()) cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - 1, 1));
  let until = endExcl;
  while (until > start) {
    const since = cur < start ? start : cur;
    out.push({ since: ymd(since), until: ymd(until), label: ymd(since).slice(0, 7) });
    until = since;
    cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() - 1, 1));
  }
  return out;
}

async function finish(job, reason) {
  if (!job || !job.active) return;
  job.active = false;
  job.reason = reason;
  job.finishedAt = Date.now();
  job.status = {
    done: "Tamamlandı ✓", max: "İstenen sayıya ulaşıldı ✓", stopped: "Durduruldu",
    closed: "Toplama penceresi kapatıldı", login: "X'e giriş yapılmamış", error: "Hata oluştu",
  }[reason] || reason;
  const wid = job.windowId;
  if (wid && reason !== "closed") setTimeout(() => chrome.windows.remove(wid).catch(() => {}), 300);
}

async function next(job, reason) {
  if (!job || !job.active) return;
  if (job.mode === "deep" && job.step === "profile") {
    const { ["data:" + job.username.toLowerCase()]: d } = await chrome.storage.local.get("data:" + job.username.toLowerCase());
    let start = job.start;
    if (!start && d && d.user && d.user.created_at) start = ymd(new Date(d.user.created_at));
    if (!start) start = "2006-03-21";
    job.windows = buildWindows(start, job.end || ymd(new Date()));
    job.step = "search";
    job.wi = 0;
  } else if (job.step === "search" && job.wi + 1 < job.windows.length) {
    job.wi++;
  } else {
    return finish(job, "done");
  }
  const w = job.windows[job.wi];
  job.status = `Arama: ${w.label} taranıyor (${job.wi + 1}/${job.windows.length})`;
  await chrome.tabs.update(job.tabId, { url: searchUrl(job, w) }).catch(() => finish(job, "closed"));
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.cmd) {
      case "start": {
        const auth = await chrome.cookies.get({ url: "https://x.com", name: "auth_token" }).catch(() => null);
        if (!auth) return { error: "login" };
        const { job: old } = await chrome.storage.local.get("job");
        if (old && old.active) return { error: "busy" };
        const p = msg.params;
        const job = {
          active: true, username: p.username, mode: p.mode, max: +p.max || 0,
          incReplies: !!p.incReplies, incRts: !!p.incRts, start: p.start || "", end: p.end || "",
          speed: p.speed || "normal", step: "profile", windows: [], wi: 0, collected: 0,
          status: "Profil taranıyor…", startedAt: Date.now(), hidden: false,
        };
        const win = await chrome.windows.create({ url: profileUrl(job), type: "popup", width: 560, height: 900, focused: false });
        job.windowId = win.id;
        job.tabId = win.tabs[0].id;
        await lock;
        await chrome.storage.local.set({ job });
        return { ok: true };
      }
      case "hello": {
        const { job } = await chrome.storage.local.get("job");
        return { isJobTab: !!(job && job.active && sender.tab && sender.tab.id === job.tabId), job };
      }
      case "progress":
        return withJob((job) => {
          if (!job || !job.active || sender.tab?.id !== job.tabId) return;
          job.collected += msg.added || 0;
          job.total = msg.total;
          job.lastActivity = Date.now();
          if (job.max && job.collected >= job.max) return finish(job, "max");
        });
      case "status":
        return withJob((job) => { if (job && job.active) job.status = msg.text; });
      case "visibility":
        return withJob((job) => { if (job && job.active) job.hidden = !!msg.hidden; });
      case "urlDone":
        return withJob((job) => {
          if (!job || !job.active || sender.tab?.id !== job.tabId) return;
          return next(job, msg.reason);
        });
      case "needLogin":
        return withJob((job) => finish(job, "login"));
      case "stop":
        return withJob((job) => finish(job, "stopped"));
    }
  })().then(sendResponse, (e) => sendResponse({ error: String(e) }));
  return true;
});

chrome.windows.onRemoved.addListener((wid) => {
  withJob((job) => { if (job && job.active && job.windowId === wid) return finish(job, "closed"); });
});

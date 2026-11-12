const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const PAGE_SIZE = 50;

const state = {
  current: null, user: null, tweets: [], filtered: [], selected: new Set(),
  mode: "profile", mediaFilter: "all", scope: "filtered", page: 1, job: null,
};

/* ---------- yardımcılar ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtN = (n) => (n ?? 0).toLocaleString("tr-TR");
const fmtD = (d) => new Date(d).toLocaleString("tr-TR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const TYPE_TR = { post: "Gönderi", reply: "Yanıt", retweet: "Retweet", quote: "Alıntı" };
function showMsg(html, kind = "err") { const m = $("#msg"); m.className = "msg " + kind; m.innerHTML = html; }
function clearMsg() { $("#msg").className = "msg"; }
function linkify(t) {
  return esc(t)
    .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|\s)@(\w{1,15})/g, '$1<a href="https://x.com/$2" target="_blank" rel="noopener">@$2</a>')
    .replace(/(^|\s)#([\wçğıöşüÇĞİÖŞÜ]+)/g, '$1<a href="https://x.com/hashtag/$2" target="_blank" rel="noopener">#$2</a>');
}
function segBind(id, cb) {
  $$("#" + id + " button").forEach((b) => (b.onclick = () => {
    $$("#" + id + " button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    cb(b.dataset.v);
  }));
}
const dur = (ms) => { const s = Math.floor(ms / 1000); return s < 60 ? s + " sn" : Math.floor(s / 60) + " dk " + (s % 60) + " sn"; };

/* ---------- veri ---------- */
async function loadAccount(username, keepView) {
  if (!username) return;
  const key = "data:" + username.toLowerCase();
  const got = await chrome.storage.local.get(key);
  const d = got[key];
  state.current = username.toLowerCase();
  state.user = d?.user || { username, name: username };
  state.tweets = d ? Object.values(d.tweets) : [];
  if (!keepView) { state.selected.clear(); state.page = 1; }
  $("#delBtn").style.display = d ? "" : "none";
  renderProfile();
  applyFilters(keepView);
}

async function refreshSaved() {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((k) => k.startsWith("data:"));
  $("#savedSel").innerHTML = '<option value="">Kaydedilen hesaplar</option>' + keys.map((k) => {
    const d = all[k];
    return `<option value="${esc(k.slice(5))}">@${esc(d.user?.username || k.slice(5))} · ${fmtN(Object.keys(d.tweets).length)} gönderi</option>`;
  }).join("");
}

/* ---------- toplama ---------- */
async function start() {
  const username = $("#username").value.replace(/^@/, "").trim();
  if (!/^[A-Za-z0-9_]{1,15}$/.test(username)) return showMsg("Geçerli bir kullanıcı adı girin (ör. @nasa).");
  clearMsg();
  const params = {
    username, mode: state.mode, max: +$("#maxCount").value || 0,
    incReplies: $("#incReplies").checked, incRts: $("#incRts").checked,
    start: $("#fStart").value, end: $("#fEnd").value, speed: $("#speed").value,
  };
  const r = await chrome.runtime.sendMessage({ cmd: "start", params });
  if (r?.error === "login") {
    showMsg('Bu tarayıcıda X hesabınıza giriş yapılmamış. Profil ve aramaları görebilmek için giriş gerekiyor. <button class="linkbtn" id="loginLink">X\'e giriş yap</button> — sonra tekrar başlatın.');
    $("#loginLink").onclick = () => chrome.tabs.create({ url: "https://x.com/login" });
    return;
  }
  if (r?.error === "busy") return showMsg("Zaten devam eden bir toplama var. Önce onu durdurun.");
  if (r?.error) return showMsg(esc(r.error));
  loadAccount(username);
}

function renderJob(job) {
  state.job = job;
  const active = !!job?.active;
  $("#startBtn").style.display = active ? "none" : "";
  $("#stopBtn").style.display = active ? "" : "none";
  $$("#username,#incReplies,#incRts,#fStart,#fEnd,#maxCount,#speed").forEach((el) => (el.disabled = active));
  const pill = $("#jobPill");
  if (!job) { pill.textContent = "Hazır"; pill.className = "pill"; return; }
  $("#progress").style.display = "";
  pill.textContent = active ? `@${job.username} toplanıyor…` : (job.status || "Bitti");
  pill.className = "pill " + (active ? "warn" : job.reason === "done" || job.reason === "max" ? "ok" : "");
  $("#pCount").textContent = fmtN(job.collected);
  $("#pStatus").textContent = (active ? "" : "Son iş: @" + job.username + " — ") + (job.status || "");
  const bar = $("#pBar");
  if (active && job.max) { bar.classList.remove("indet"); bar.querySelector("i").style.width = Math.min(100, (job.collected / job.max) * 100) + "%"; }
  else if (active && job.step === "search" && job.windows?.length) { bar.classList.remove("indet"); bar.querySelector("i").style.width = ((job.wi + 1) / job.windows.length) * 100 + "%"; }
  else if (active) bar.classList.add("indet");
  else { bar.classList.remove("indet"); bar.querySelector("i").style.width = "100%"; }
  const elapsed = (job.finishedAt || Date.now()) - job.startedAt;
  $("#pTime").textContent = "Süre: " + dur(elapsed) + (job.total ? ` · bu hesapta toplam ${fmtN(job.total)} gönderi kayıtlı` : "");
  $("#pWarn").textContent = active && job.hidden
    ? "⚠ Toplama penceresi küçültülmüş veya tamamen kapanmış görünüyor. X arka planda yeni gönderi yüklemez; pencereyi görünür bırakın."
    : job.reason === "login" ? "X'e giriş yapıp tekrar başlatın." : "";
  if (active && state.current !== job.username.toLowerCase()) { $("#username").value = "@" + job.username; loadAccount(job.username); }
}

/* ---------- filtre ---------- */
function applyFilters(keepPage) {
  const types = new Set($$(".ft").filter((c) => c.checked).map((c) => c.value));
  const q = $("#q").value.trim().toLocaleLowerCase("tr");
  const from = $("#dFrom").value ? new Date($("#dFrom").value + "T00:00:00") : null;
  const to = $("#dTo").value ? new Date($("#dTo").value + "T23:59:59") : null;
  const minL = +$("#minLikes").value || 0;
  const arr = state.tweets.filter((t) => {
    if (!types.has(t.type)) return false;
    if (state.mediaFilter === "with" && !t.hasMedia) return false;
    if (state.mediaFilter === "without" && t.hasMedia) return false;
    const d = new Date(t.created_at);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (t.likes < minL) return false;
    if (q && !t.text.toLocaleLowerCase("tr").includes(q)) return false;
    return true;
  });
  const by = {
    new: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    old: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    likes: (a, b) => b.likes - a.likes, rts: (a, b) => b.retweets - a.retweets, imp: (a, b) => b.impressions - a.impressions,
  }[$("#sort").value];
  arr.sort(by);
  state.filtered = arr;
  if (!keepPage) state.page = 1;
  renderStats(); renderList(); renderExportSum();
}

/* ---------- görünüm ---------- */
function renderProfile() {
  const u = state.user;
  if (!u) return;
  $("#profileCard").style.display = "block";
  $("#profileCard").innerHTML = `
    <div class="profile">
      ${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<img alt="">`}
      <div style="flex:1">
        <div class="name">${esc(u.name || u.username)}</div>
        <div class="handle"><a href="https://x.com/${esc(u.username)}" target="_blank" rel="noopener" style="color:inherit">@${esc(u.username)}</a>
          ${u.followers != null ? ` · ${fmtN(u.followers)} takipçi · ${fmtN(u.following)} takip · X'te toplam ${fmtN(u.tweetCount)} gönderi` : ""}</div>
        ${u.description ? `<div class="bio">${linkify(u.description)}</div>` : ""}
      </div>
    </div>
    <div class="stats" id="stats"></div>`;
  $("#toolbar").style.display = "flex";
}
function renderStats() {
  const el = $("#stats");
  if (!el) return;
  const T = state.tweets, c = (k) => T.filter((t) => t.type === k).length;
  const sum = (k) => state.filtered.reduce((a, t) => a + (t[k] || 0), 0);
  const dates = T.map((t) => +new Date(t.created_at)).sort((a, b) => a - b);
  const range = dates.length ? new Date(dates[0]).toLocaleDateString("tr-TR") + " – " + new Date(dates[dates.length - 1]).toLocaleDateString("tr-TR") : "—";
  const items = [
    ["Toplanan", fmtN(T.length)], ["Gönderi", fmtN(c("post"))], ["Yanıt", fmtN(c("reply"))], ["Retweet", fmtN(c("retweet"))],
    ["Alıntı", fmtN(c("quote"))], ["Medyalı", fmtN(T.filter((t) => t.hasMedia).length)],
    ["Filtrede beğeni", fmtN(sum("likes"))], ["Tarih aralığı", range],
  ];
  el.innerHTML = items.map(([k, v]) => `<div class="stat"><div class="v" style="${String(v).length > 12 ? "font-size:13px;padding-top:6px" : ""}">${v}</div><div class="k">${k}</div></div>`).join("");
}
function countLbl() {
  $("#countLbl").textContent = `${fmtN(state.filtered.length)} / ${fmtN(state.tweets.length)} gösteriliyor · ${fmtN(state.selected.size)} seçili`;
}
function renderList() {
  const list = $("#list"), arr = state.filtered;
  countLbl();
  if (!state.tweets.length) {
    list.innerHTML = state.job?.active ? '<div class="empty">Toplama başladı, gönderiler birkaç saniye içinde burada görünecek…</div>' : '<div class="empty">Bu hesap için henüz gönderi yok.</div>';
    $("#pager").innerHTML = ""; return;
  }
  if (!arr.length) { list.innerHTML = '<div class="empty">Filtrelere uyan gönderi yok.</div>'; $("#pager").innerHTML = ""; return; }
  const slice = arr.slice(0, state.page * PAGE_SIZE);
  const user = state.user?.username || "i";
  list.innerHTML = slice.map((t) => `
    <div class="tw ${state.selected.has(t.id) ? "sel" : ""}" data-id="${t.id}">
      <input type="checkbox" ${state.selected.has(t.id) ? "checked" : ""}>
      <div>
        <div class="meta">
          <span class="tag ${t.type}">${TYPE_TR[t.type]}</span>
          ${t.hasMedia ? `<span class="tag media">${t.media.map((m) => (m.type === "photo" ? "📷" : m.type === "video" ? "🎬" : "GIF")).join(" ")}</span>` : ""}
          <span>${fmtD(t.created_at)}</span>
          ${t.replyTo && t.type === "reply" ? `<span>→ @${esc(t.replyTo)}</span>` : ""}
        </div>
        <div class="text">${linkify(t.text)}</div>
        ${t.media.length ? `<div class="thumbs">${t.media.map((m) => m.thumb
          ? `<a href="${esc(m.url)}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(m.thumb)}" alt=""></a>`
          : `<div class="noimg">${m.type === "photo" ? "Fotoğraf" : "Video"}</div>`).join("")}</div>` : ""}
        <div class="metrics">
          <span>♥ ${fmtN(t.likes)}</span><span>↻ ${fmtN(t.retweets)}</span><span>💬 ${fmtN(t.replies)}</span>
          <span>❝ ${fmtN(t.quotes)}</span><span>👁 ${fmtN(t.impressions)}</span>
          <a href="https://x.com/${esc(user)}/status/${t.id}" target="_blank" rel="noopener">X'te aç ↗</a>
        </div>
      </div>
    </div>`).join("");
  const pager = $("#pager");
  pager.innerHTML = "";
  if (slice.length < arr.length) {
    const b = document.createElement("button");
    b.textContent = `Daha fazla göster (${fmtN(arr.length - slice.length)} kaldı)`;
    b.onclick = () => { state.page++; renderList(); };
    pager.appendChild(b);
  }
}
$("#list").addEventListener("click", (e) => {
  const card = e.target.closest(".tw");
  if (!card || e.target.closest("a")) return;
  const id = card.dataset.id;
  state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  card.classList.toggle("sel", state.selected.has(id));
  card.querySelector("input").checked = state.selected.has(id);
  countLbl(); renderExportSum();
});

/* ---------- export ---------- */
function exportRows() {
  let rows = state.scope === "selected" ? state.filtered.filter((t) => state.selected.has(t.id)) : state.filtered.slice();
  if (!$("#exMedia").checked) rows = rows.filter((t) => !t.hasMedia);
  return rows;
}
function renderExportSum() {
  const all = state.scope === "selected" ? state.filtered.filter((t) => state.selected.has(t.id)) : state.filtered;
  const rows = exportRows();
  const ex = all.length - rows.length;
  $("#exportSum").innerHTML = `<b>${fmtN(rows.length)}</b> gönderi export edilecek` + (ex > 0 ? ` · ${fmtN(ex)} medyalı gönderi hariç` : "");
  $("#exportBtn").disabled = rows.length === 0;
}
function buildTable(rows) {
  const user = state.user?.username || "i";
  const head = ["id", "tarih", "tur", "metin", "yanitlanan", "link", "medya_var"];
  if ($("#exMetrics").checked) head.push("begeni", "retweet", "yanit", "alinti", "goruntulenme", "yer_imi");
  if ($("#exMediaUrls").checked) head.push("medya_turleri", "medya_baglantilari");
  const body = rows.map((t) => {
    const r = [t.id, new Date(t.created_at).toLocaleString("tr-TR"), TYPE_TR[t.type], t.text, t.replyTo ? "@" + t.replyTo : "",
      `https://x.com/${user}/status/${t.id}`, t.hasMedia ? "evet" : "hayır"];
    if ($("#exMetrics").checked) r.push(t.likes, t.retweets, t.replies, t.quotes, t.impressions, t.bookmarks);
    if ($("#exMediaUrls").checked) r.push(t.media.map((m) => m.type).join(", "), t.media.map((m) => m.url).join(" | "));
    return r;
  });
  return { head, body };
}
function download(name, content, mime) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
$("#exportBtn").onclick = () => {
  const rows = exportRows();
  if (!rows.length) return;
  const fmt = $("#fmt").value, base = `${state.user?.username || "tweets"}_${new Date().toISOString().slice(0, 10)}`;
  const { head, body } = buildTable(rows);
  if (fmt === "csv") {
    const cell = (v) => { const s = String(v ?? ""); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    download(base + ".csv", "﻿" + [head, ...body].map((r) => r.map(cell).join(";")).join("\r\n"), "text/csv;charset=utf-8");
  } else if (fmt === "xls") {
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"></head><body><table border="1">
      <tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
      ${body.map((r) => `<tr>${r.map((c, i) => `<td${i === 0 ? ` style="mso-number-format:'\\@'"` : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}
      </table></body></html>`;
    download(base + ".xls", "﻿" + html, "application/vnd.ms-excel");
  } else if (fmt === "json") {
    const out = rows.map((t) => {
      const o = { id: t.id, created_at: t.created_at, type: t.type, text: t.text, reply_to: t.replyTo, url: `https://x.com/${state.user?.username}/status/${t.id}`, has_media: t.hasMedia };
      if ($("#exMetrics").checked) Object.assign(o, { likes: t.likes, retweets: t.retweets, replies: t.replies, quotes: t.quotes, impressions: t.impressions, bookmarks: t.bookmarks });
      if ($("#exMediaUrls").checked) o.media = t.media.map((m) => ({ type: m.type, url: m.url }));
      return o;
    });
    download(base + ".json", JSON.stringify({ user: state.user?.username, exported_at: new Date().toISOString(), count: out.length, tweets: out }, null, 2), "application/json");
  } else {
    download(base + ".txt", rows.map((t) => `[${new Date(t.created_at).toLocaleString("tr-TR")}] (${TYPE_TR[t.type]})\n${t.text}\n`).join("\n---\n\n"), "text/plain;charset=utf-8");
  }
};

/* ---------- olaylar ---------- */
const MODE_HINT = {
  profile: "Profil sayfasını aşağı kaydırır. Hızlıdır ama X genellikle birkaç yüz ila birkaç bin gönderiden sonra daha eskisini göstermez.",
  deep: "Önce profili, sonra X aramasında ay ay geriye giderek hesabın ilk gönderisine kadar tarar. Saatler sürebilir; çalışırken başka işlerinize devam edebilirsiniz.",
};
segBind("modeSeg", (v) => { state.mode = v; $("#modeHint").textContent = MODE_HINT[v]; });
$("#modeHint").textContent = MODE_HINT.profile;
segBind("mediaSeg", (v) => { state.mediaFilter = v; applyFilters(); });
segBind("scopeSeg", (v) => { state.scope = v; renderExportSum(); });
["#q", "#sort", "#dFrom", "#dTo", "#minLikes"].forEach((s) => $(s).addEventListener("input", () => applyFilters()));
$$(".ft").forEach((c) => c.addEventListener("change", () => applyFilters()));
["#exMedia", "#exMediaUrls", "#exMetrics"].forEach((s) => $(s).addEventListener("change", renderExportSum));
$("#resetFilters").onclick = () => {
  $$(".ft").forEach((c) => (c.checked = true));
  $("#q").value = ""; $("#dFrom").value = ""; $("#dTo").value = ""; $("#minLikes").value = 0;
  $$("#mediaSeg button").forEach((b, i) => b.classList.toggle("on", i === 0));
  state.mediaFilter = "all"; applyFilters();
};
$("#selAll").onclick = () => { state.filtered.forEach((t) => state.selected.add(t.id)); renderList(); renderExportSum(); };
$("#selNone").onclick = () => { state.selected.clear(); renderList(); renderExportSum(); };
$("#startBtn").onclick = start;
$("#stopBtn").onclick = () => chrome.runtime.sendMessage({ cmd: "stop" });
$("#username").addEventListener("keydown", (e) => { if (e.key === "Enter") start(); });
$("#savedSel").onchange = (e) => {
  const u = e.target.value; e.target.value = "";
  if (!u) return;
  $("#username").value = "@" + u; clearMsg(); loadAccount(u);
};
$("#delBtn").onclick = async () => {
  if (!state.current) return;
  if (state.job?.active && state.job.username.toLowerCase() === state.current) return showMsg("Toplama devam ederken silinemez.");
  await chrome.storage.local.remove("data:" + state.current);
  state.tweets = []; state.user = null; state.current = null;
  $("#profileCard").style.display = "none"; $("#toolbar").style.display = "none"; $("#delBtn").style.display = "none";
  renderList(); renderExportSum(); refreshSaved();
  showMsg("Hesabın kayıtlı verileri silindi.", "info");
};

let reloadTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.job) renderJob(changes.job.newValue);
  const dataKeys = Object.keys(changes).filter((k) => k.startsWith("data:"));
  if (dataKeys.length) {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      refreshSaved();
      if (state.current && dataKeys.includes("data:" + state.current)) loadAccount(state.current, true);
    }, 700);
  }
});
setInterval(() => { if (state.job?.active) renderJob(state.job); }, 1000);

(async () => {
  renderExportSum();
  await refreshSaved();
  const { job } = await chrome.storage.local.get("job");
  if (job) {
    renderJob(job);
    if (!state.current) { $("#username").value = "@" + job.username; loadAccount(job.username); }
  }
})();

/* =====================================================================
   PH-Coach · App
   Login (Account + Emoji-Code) → Fachwahl → Theorie · Lernkarten · Prüfungssimulator
   Adminbereich: #/admin
   ===================================================================== */
(function () {
  "use strict";
  const API = window.PHC_API, STORE = window.PHC_STORE, C = window.PHC_CONFIG;
  const EM = C.EMOJIS, CODE_LEN = C.CODE_LENGTH || 4;
  const FAECHER = ["nmg", "sport"];
  const fach = (id) => (window.PHC_INHALT || {})[id];
  const $app = document.getElementById("app");

  const RATINGS = [
    { id: "ja",    label: "Gewusst",          kurz: "Gewusst",    key: "1", cls: "r-ja" },
    { id: "teils", label: "Teils gewusst",    kurz: "Teils",      key: "2", cls: "r-teils" },
    { id: "nein",  label: "Nicht gewusst",    kurz: "Nicht",      key: "3", cls: "r-nein" },
    { id: "blank", label: "Gar nicht gewusst", kurz: "Gar nicht", key: "4", cls: "r-blank" }
  ];

  const S = {
    token: STORE.get("phc-token"),
    account: null,
    prog: {},          // "fach|art|id" → data
    loginSel: null,    // gewählter Account beim Login
    code: [],
    accounts: null,
    karten: null,      // laufende Lernkarten-Runde
    admin: { code: [], editId: null, list: null, prog: null, showCodes: {} }
  };

  /* ---------------- Hilfen ---------------- */
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pinToEmoji = (pin) => String(pin || "").split("-").map(i => EM[+i] || "?").join("");
  const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fmtDate = (iso) => { if (!iso) return "–"; const d = new Date(iso); return d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" }) + ", " + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }); };
  const noteFmt = (n) => (Math.round(n * 10) / 10).toFixed(1);
  const noteHalb = (n) => (Math.round(n * 2) / 2).toFixed(1);
  const go = (h) => { if (location.hash === h) render(); else location.hash = h; };

  function toast(msg, bad) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ""; }, 2600);
  }

  function ask(text, ok, danger) {
    return new Promise(res => {
      const d = document.createElement("div");
      d.className = "modal-back";
      d.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><p>${text}</p><div class="row end">
        <button class="btn ghost" data-m="0">Abbrechen</button><button class="btn ${danger ? "danger" : "primary"}" data-m="1">${esc(ok || "OK")}</button></div></div>`;
      d.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b || e.target === d) { d.remove(); res(b && b.dataset.m === "1"); } });
      document.body.appendChild(d);
      d.querySelector('[data-m="1"]').focus();
    });
  }

  /* Fortschritt */
  const pkey = (f, k, i) => f + "|" + k + "|" + i;
  const getP = (f, k, i) => S.prog[pkey(f, k, i)];
  const listP = (f, k) => Object.keys(S.prog).filter(x => x.startsWith(f + "|" + k + "|")).map(x => ({ id: x.split("|").slice(2).join("|"), data: S.prog[x] }));
  async function setP(f, k, i, data) {
    S.prog[pkey(f, k, i)] = data;
    try { await API.save(S.token, f, k, i, data); } catch (e) { handleErr(e, "Konnte nicht speichern."); }
  }
  async function delP(f, k, i) {
    Object.keys(S.prog).forEach(x => { if (x.startsWith(f + "|" + k + "|") && (i == null || x === pkey(f, k, i))) delete S.prog[x]; });
    try { await API.remove(S.token, f, k, i == null ? null : i); } catch (e) { handleErr(e, "Konnte nicht speichern."); }
  }
  function handleErr(e, msg) {
    console.error(e);
    if (e && e.code === "SITZUNG") { logout(true); toast("Bitte neu anmelden.", true); return; }
    toast(msg || "Etwas hat nicht geklappt.", true);
  }

  /* Statistik pro Fach */
  const allePakete = (F) => F.kapitel.flatMap(k => (k.pakete || []).map(p => Object.assign({ kap: k }, p)));
  function stats(fid, prog) {
    prog = prog || S.prog;
    const g = (k, i) => prog[pkey(fid, k, i)];
    const F = fach(fid);
    const pk = allePakete(F);
    const read = pk.filter(p => g("read", p.id)).length;
    const sternPk = pk.filter(p => p.stern), sternRead = sternPk.filter(p => g("read", p.id)).length;
    const kapDone = F.kapitel.filter(k => (k.pakete || []).length && k.pakete.every(p => g("read", p.id))).length;
    const cnt = { ja: 0, teils: 0, nein: 0, blank: 0, neu: 0 };
    F.karten.forEach(c => { const p = g("card", c.id); const r = p && cnt[p.r] != null ? p.r : "neu"; cnt[r]++; });
    const exams = Object.keys(prog).filter(x => x.startsWith(fid + "|exam|")).map(x => prog[x]).filter(d => d && d.max).sort((a, b) => (b.ende || "").localeCompare(a.ende || ""));
    const best = exams.reduce((m, d) => Math.max(m, d.note), 0);
    const bestPct = exams.reduce((m, d) => Math.max(m, d.max ? d.punkte / d.max : 0), 0);
    return { read, pakete: pk.length, sternPk: sternPk.length, sternRead, kapDone, kapitel: F.kapitel.length, cnt, karten: F.karten.length, exams, best, bestPct, last: exams[0] };
  }
  const isBestanden = (F) => F.pruefung && F.pruefung.modus === "bestanden";
  const examLabel = (F, e) => isBestanden(F) ? `${e.punkte}/${e.max} P.` : noteFmt(e.note);
  const examOk = (F, e) => isBestanden(F) ? e.punkte >= (F.pruefung.bestehen || 0.6) * e.max : e.note >= 4;

  /* ---------------- Bausteine ---------------- */
  const LOGO = `<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="11" fill="#1C2230"/><path d="M11 21.5l6 6 12-14" fill="none" stroke="#F2B33D" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  function bild(b, extra) {
    if (!b) return "";
    if (b.src) return `<figure class="figure ${extra || ""}"><img src="${esc(b.src)}" alt="${esc(b.beschreibung || b.titel || "")}" loading="lazy">${b.beschreibung ? `<figcaption>${esc(b.beschreibung)}</figcaption>` : ""}</figure>`;
    return `<figure class="figure ph ${extra || ""}"><div class="ph-box">
      <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="9" width="38" height="30" rx="5" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="17" cy="20" r="4" fill="currentColor"/><path d="M8 36l11-10 8 7 6-5 10 8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>
      <strong>${esc(b.titel || "Grafik")}</strong><span>${esc(b.beschreibung || "Grafik folgt")}</span></div></figure>`;
  }

  function bar(parts) {
    const total = parts.reduce((s, p) => s + p.n, 0) || 1;
    return `<div class="stackbar">${parts.map(p => p.n ? `<span class="${p.cls}" style="width:${100 * p.n / total}%" title="${esc(p.label)}: ${p.n}"></span>` : "").join("")}</div>`;
  }
  const progress = (v) => `<div class="pbar"><span style="width:${Math.max(0, Math.min(100, v))}%"></span></div>`;

  function header(fid) {
    const F = fid ? fach(fid) : null;
    const a = S.account || {};
    return `<header class="top">
      <a class="brand" href="#/${fid || "fach"}">${LOGO}<span>PH-Coach</span></a>
      <div class="top-right">
        <a class="icon-btn ${socialCount() ? "has-new" : ""}" href="#/freunde" title="${socialCount() ? "Freunde & Chat: " + esc(socialText()) : "Freunde & Chat"}" aria-label="Freunde und Chat">👥<span class="badge" id="socBadge" ${socialCount() ? "" : "hidden"}>${socialCount()}</span></a>
        ${F ? `<div class="dd" data-dd>
          <button class="chip-btn" data-act="dd" aria-haspopup="true"><span class="dot"></span>${esc(F.icon)} ${esc(F.name)} <span class="caret">▾</span></button>
          <div class="dd-menu" role="menu"><div class="dd-title">Fach wechseln</div>
            ${FAECHER.map(x => `<button role="menuitem" class="dd-item ${x === fid ? "on" : ""}" data-act="switch" data-f="${x}" data-fach="${x}"><span>${esc(fach(x).icon)}</span><span><b>${esc(fach(x).name)}</b><small>${esc(fach(x).lang)}</small></span></button>`).join("")}
          </div></div>` : ""}
        <div class="dd" data-dd>
          <button class="avatar-btn" data-act="dd" aria-haspopup="true" title="${esc(a.name)}"><span class="av">${esc(a.avatar || "🎓")}</span><span class="nm">${esc(a.name || "")}</span></button>
          <div class="dd-menu right" role="menu">
            <div class="dd-title">${esc(a.name || "")}</div>
            <button class="dd-item" data-act="nav" data-h="#/profil"><span>👤</span><span><b>Mein Profil</b><small>Was du schon geschafft hast</small></span></button>
            <button class="dd-item" data-act="nav" data-h="#/freunde"><span>👥</span><span><b>Freunde & Chat</b><small id="socMenu" ${socialCount() ? "" : "hidden"}>${socialText()}</small></span></button>
            <button class="dd-item" data-act="nav" data-h="#/konto"><span>⚙️</span><span><b>Profilbild & Code ändern</b></span></button>
            <button class="dd-item" data-act="nav" data-h="#/fach"><span>🧭</span><span><b>Fachauswahl</b></span></button>
            <button class="dd-item" data-act="theme"><span>${isDark() ? "☀️" : "🌙"}</span><span><b>${isDark() ? "Heller Modus" : "Darkmode"}</b></span></button>
            <button class="dd-item" data-act="logout"><span>🚪</span><span><b>Abmelden</b></span></button>
          </div></div>
      </div></header>`;
  }

  function crumbs(fid, items) {
    return `<nav class="crumbs"><a href="#/${fid}">Übersicht</a>${items.map(i => i.h ? ` <span>›</span> <a href="${i.h}">${esc(i.t)}</a>` : ` <span>›</span> <b>${esc(i.t)}</b>`).join("")}</nav>`;
  }

  const demoBadge = () => API.mode === "demo" ? `<div class="demo-badge" title="Daten bleiben nur in diesem Browser">Demo-Modus</div>` : "";
  const platzhalterHinweis = (F) => F.platzhalter ? `<div class="note-ph"><b>Platzhalter:</b> Die Inhalte für ${esc(F.name)} folgen. Aufbau und Funktionen kannst du schon ausprobieren.</div>` : "";

  function page(fid, inner, cls) {
    document.body.dataset.fach = fid || "";
    $app.innerHTML = header(fid) + `<main class="wrap ${cls || ""}">${inner}</main>` + demoBadge();
    window.scrollTo(0, 0);
  }

  /* ================================================================== */
  /*  LOGIN                                                              */
  /* ================================================================== */
  async function viewLogin() {
    document.body.dataset.fach = "";
    if (!S.accounts) {
      $app.innerHTML = `<main class="login"><div class="login-card"><p class="muted">Accounts werden geladen …</p></div></main>`;
      try { S.accounts = await API.listAccounts(); } catch (e) { S.accounts = []; toast("Verbindung fehlgeschlagen.", true); }
    }
    const sel = S.loginSel && S.accounts.find(a => a.id === S.loginSel);
    let inner;
    if (!sel) {
      const last = STORE.get("phc-last");
      inner = `<h1>Wer lernt heute?</h1><p class="muted">Wähle deinen Account und gib deinen Emoji-Code ein.</p>
        ${S.accounts.length ? `<div class="acc-grid">${S.accounts.map(a => `
          <button class="acc ${a.id === last ? "last" : ""}" data-act="pick" data-id="${a.id}"><span class="av">${esc(a.avatar)}</span><span class="nm">${esc(a.name)}</span></button>`).join("")}</div>`
        : `<div class="empty">Noch keine Accounts. Im Adminbereich kannst du welche erstellen.</div>`}`;
    } else {
      inner = `<button class="back" data-act="unpick">‹ Anderer Account</button>
        <div class="who"><span class="av big">${esc(sel.avatar)}</span><h1>${esc(sel.name)}</h1></div>
        <p class="muted center">Dein Emoji-Code (${CODE_LEN} Zeichen)</p>
        <div class="slots" id="slots">${Array.from({ length: CODE_LEN }, (_, i) => `<span class="slot ${S.code[i] != null ? "full" : ""} ${i === S.code.length - 1 ? "new" : ""}">${S.code[i] != null ? EM[S.code[i]] : ""}</span>`).join("")}</div>
        <div class="keypad">${EM.map((e, i) => `<button class="key" data-act="key" data-i="${i}" aria-label="Emoji ${i + 1}">${e}</button>`).join("")}
        </div><div class="row center"><button class="btn ghost small" data-act="keydel">⌫ Löschen</button></div>
        <p class="err" id="err"></p>`;
    }
    $app.innerHTML = `<main class="login"><div class="login-card">
      <div class="login-brand">${LOGO}<div><b>PH-Coach</b><small>Prüfungsvorbereitung · PH FHNW</small></div></div>
      ${inner}</div>
      <a class="admin-link" href="#/admin">Adminbereich</a></main>${themeFloat()}${demoBadge()}`;
  }

  async function tryLogin() {
    const id = S.loginSel, pin = S.code.join("-");
    const err = document.getElementById("err");
    try {
      const r = await API.login(id, pin);
      if (r && r.token) {
        S.token = r.token; STORE.set("phc-token", r.token); STORE.set("phc-last", id);
        S.code = []; S.loginSel = null;
        await loadMe();
        const f = S.account.prefs && S.account.prefs.fach;
        go(f && fach(f) ? "#/" + f : "#/fach");
        return;
      }
      S.code = []; viewLogin().then(() => {
        const e2 = document.getElementById("err");
        const msg = r && r.error === "GESPERRT" ? "Zu viele Versuche. Warte 2 Minuten." : r && r.error === "PIN_FALSCH" ? "Der Code stimmt nicht. Nochmals versuchen." : "Anmelden hat nicht geklappt.";
        if (e2) { e2.textContent = msg; }
        const sl = document.getElementById("slots"); if (sl) { sl.classList.add("shake"); }
      });
    } catch (e) { S.code = []; if (err) err.textContent = "Verbindung fehlgeschlagen."; console.error(e); }
  }

  async function loadMe() {
    const me = await API.me(S.token);
    S.account = me.account; S.account.prefs = S.account.prefs || {};
    S.prog = {};
    (me.progress || []).forEach(p => { S.prog[pkey(p.subject, p.kind, p.item_id)] = p.data; });
  }

  async function logout(silent) {
    if (S.token && !silent) API.logout(S.token);
    S.token = null; S.account = null; S.prog = {}; S.karten = null; S.accounts = null; S.social = null; S.socPrev = null; stopChat(); hideNotif(); updateSocBadge();
    STORE.del("phc-token");
    go("#/");
  }

  async function setFach(f) {
    S.account.prefs = Object.assign({}, S.account.prefs, { fach: f });
    API.prefs(S.token, S.account.prefs).catch(e => handleErr(e));
  }

  /* ================================================================== */
  /*  FACHWAHL                                                           */
  /* ================================================================== */
  function viewFachwahl() {
    const cards = FAECHER.map(f => {
      const F = fach(f), st = stats(f);
      return `<button class="fach-card f-${f}" data-act="choose" data-f="${f}">
        <span class="fach-icon">${esc(F.icon)}</span>
        <span class="fach-name">${esc(F.name)}</span><span class="fach-lang">${esc(F.lang)}</span>
        <span class="fach-meta"><span>📖 ${st.read}/${st.pakete} Lernpakete</span><span>🃏 ${st.cnt.ja}/${st.karten} gewusst</span><span>📝 ${st.last ? "Letzte Prüfung: " + examLabel(F, st.last) : "Noch keine Prüfung"}</span></span>
        <span class="go">Los geht's →</span></button>`;
    }).join("");
    page("", `<section class="hero"><h1>Hallo ${esc(S.account.name.split(" ")[0])} ${esc(S.account.avatar)}</h1>
      <p class="lead">Wofür bereitest du dich vor? Du kannst das Fach später oben rechts jederzeit wechseln.</p></section>
      <div class="fach-grid">${cards}</div>
      ${motivKnopf("")}`);
  }

  /* «Keine Motivation»: öffnet das Motivationsvideo (js/motivation.js) */
  const motivKnopf = (fid) => window.PHC_MOTIVATION ? `<div class="motiv-wrap"><button class="motiv-btn" data-act="motiv" data-f="${fid}">🔥 Keine Motivation</button><small>Drück drauf, mit Ton!</small></div>` : "";
  function motivation(fid) {
    const fa = fid ? [fid] : FAECHER;
    const sts = fa.map(f => stats(f));
    const F = fid ? fach(fid) : null;
    let tage = null;
    const datum = F && F.pruefung && F.pruefung.datum;
    if (datum) { const heute = new Date(); heute.setHours(0, 0, 0, 0); const d = new Date(datum); d.setHours(0, 0, 0, 0); tage = Math.round((d - heute) / 86400000); }
    let weiter = null;
    if (fid) { const p = allePakete(F).find(x => !getP(fid, "read", x.id)); if (p) weiter = "#/" + fid + "/theorie/" + p.kap.id + "/" + p.id; }
    window.PHC_MOTIVATION.open({
      name: S.account.name, pakete: sts.reduce((n, x) => n + x.read, 0), karten: sts.reduce((n, x) => n + x.cnt.ja, 0), tage, weiter,
      onGo: () => go(weiter || (fid ? "#/" + fid + "/theorie" : "#/fach"))
    });
  }

  /* ================================================================== */
  /*  ÜBERSICHT EINES FACHS                                              */
  /* ================================================================== */
  /* ---------- Zusammenfassung als PDF (erzeugt mit werkzeuge/zusammenfassung/make.py) ---------- */
  const zfInfo = (fid) => (window.PHC_ZF || {})[fid];
  const zfHref = (z) => esc(z.datei) + "?v=" + esc(z.v || "");
  function zfBox(fid) {
    const z = zfInfo(fid); if (!z) return "";
    const was = fid === "nmg" ? "alle Kapitel, Merksätze, Knöpkes Sternfolien und Lernkarten" : "alle Themen, Merksätze, Abbildungen und Lernkarten";
    return `<div class="zf-box"><span class="zf-ic">📄</span>
      <div class="zf-txt"><b>Zusammenfassung ${esc(fach(fid).name)}</b><small>${was} · zum Lesen am Handy oder Ausdrucken</small>
        <small class="zf-meta">PDF · ${z.seiten} Seiten · ${String(z.mb).replace(".", ",")} MB · Stand ${esc(z.stand)}</small></div>
      <a class="btn primary zf-btn" href="${zfHref(z)}" download="${esc(z.datei.split("/").pop())}" data-zf="${fid}">⬇️ Zusammenfassung laden</a></div>`;
  }
  const zfLink = (fid) => { const z = zfInfo(fid); return z ? `<p class="zf-link"><a class="btn ghost small" href="${zfHref(z)}" download="${esc(z.datei.split("/").pop())}">📄 Zusammenfassung als PDF laden</a></p>` : ""; };

  function viewDashboard(fid) {
    const F = fach(fid), st = stats(fid);
    const nextP = allePakete(F).find(p => !getP(fid, "read", p.id));
    const rparts = RATINGS.map(r => ({ n: st.cnt[r.id], cls: r.cls, label: r.label })).concat([{ n: st.cnt.neu, cls: "r-neu", label: "Neu" }]);
    page(fid, `${platzhalterHinweis(F)}
      <section class="hero"><p class="eyebrow">${esc(F.icon)} ${esc(F.lang)}</p><h1>${esc(F.name)}</h1>
        <p class="lead">Lies die Theorie, festige sie mit Lernkarten und teste dich im Prüfungssimulator.</p></section>
      ${F.pruefung && F.pruefung.termin ? `<div class="note-exam">📅 <b>Prüfung:</b> ${esc(F.pruefung.termin)}</div>` : ""}
      <div class="tiles">
        <a class="tile" href="#/${fid}/theorie">
          <div class="tile-head"><span class="tile-ic">📖</span><span class="step">1</span></div>
          <h2>Theorie lernen</h2><p>Alle Semesterthemen in kleinen Lernpaketen zum Abhaken.</p>
          <div class="tile-stat"><b>${st.read}</b> von ${st.pakete} Lernpaketen erledigt</div>${progress(pct(st.read, st.pakete))}
          <span class="tile-go">${nextP ? "Weiter: " + esc(nextP.titel) : "Alles erledigt ✓"} →</span></a>
        <a class="tile" href="#/${fid}/karten">
          <div class="tile-head"><span class="tile-ic">🃏</span><span class="step">2</span></div>
          <h2>Lernkarten & Quiz</h2><p>Karteikarten oder Multiple-Choice-Quiz – in Sets nach Wahl.</p>
          <div class="tile-stat"><b>${st.cnt.ja}</b> von ${st.karten} Karten gewusst</div>${bar(rparts)}
          <span class="tile-go">Karten üben →</span></a>
        <a class="tile" href="#/${fid}/pruefung">
          <div class="tile-head"><span class="tile-ic">📝</span><span class="step">3</span></div>
          <h2>Prüfungssimulator</h2><p>${esc((F.pruefung && F.pruefung.kurz) || "Prüfungsähnliche Fragen mit Zeitlimit.")}</p>
          <div class="tile-stat">${st.last ? (isBestanden(F) ? `Letzte: <b>${st.last.punkte}/${st.last.max}</b> Punkte · ${examOk(F, st.last) ? "bestanden ✓" : "noch nicht bestanden"}` : `Letzte Note <b>${noteFmt(st.last.note)}</b> · Beste <b>${noteFmt(st.best)}</b>`) : "Noch keine Prüfung geschrieben"}</div>
          ${st.exams.length ? sparkline(st.exams.slice(0, 8).reverse().map(e => e.note)) : progress(0)}
          <span class="tile-go">Prüfung starten →</span></a>
      </div>
      ${zfBox(fid)}
      ${motivKnopf(fid)}`);
  }

  function sparkline(notes) {
    if (notes.length < 2) return progress(pct(notes[0] - 1, 5));
    const w = 200, h = 34, xs = (i) => 4 + i * (w - 8) / (notes.length - 1), ys = (n) => h - 4 - (n - 1) / 5 * (h - 8);
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${ys(4)}" y2="${ys(4)}" class="spark-4"/><polyline points="${notes.map((n, i) => xs(i) + "," + ys(n)).join(" ")}"/>${notes.map((n, i) => `<circle cx="${xs(i)}" cy="${ys(n)}" r="3"/>`).join("")}</svg>`;
  }

  /* ================================================================== */
  /*  THEORIE                                                            */
  /* ================================================================== */
  const theoStern = {};
  const sternBadge = (t) => `<span class="star-badge" title="Blauer Stern: besonders prüfungsrelevant">⭐ ${t || "Sternstoff"}</span>`;
  function kapStats(fid, k) {
    const pk = k.pakete || [];
    return { done: pk.filter(p => getP(fid, "read", p.id)).length, total: pk.length, stars: pk.filter(p => p.stern).length };
  }
  function viewTheorie(fid) {
    const F = fach(fid), st = stats(fid), only = !!theoStern[fid];
    const hasStars = allePakete(F).some(p => p.stern);
    const kaps = F.kapitel.filter(k => !only || (k.pakete || []).some(p => p.stern));
    page(fid, `${crumbs(fid, [{ t: "Theorie lernen" }])}
      <section class="hero small"><h1>📖 Theorie lernen</h1><p class="lead">${st.read} von ${st.pakete} Lernpaketen erledigt. Jedes Paket dauert nur wenige Minuten.</p>${progress(pct(st.read, st.pakete))}${zfLink(fid)}</section>
      ${platzhalterHinweis(F)}
      ${hasStars ? `<div class="row wrapline filterbar"><label class="switch"><input type="checkbox" data-act="theostern" data-f="${fid}" ${only ? "checked" : ""}><span></span>Nur ⭐ Sternstoff zeigen</label><span class="muted small">⭐ = auf den Folien mit blauem Stern markiert (Knöpke): für die Prüfung besonders relevant.</span></div>` : ""}
      <ol class="chapters">${kaps.map(k => {
        const i = F.kapitel.indexOf(k), ks = kapStats(fid, k), done = ks.total && ks.done === ks.total;
        return `<li><a class="chapter ${done ? "done" : ""}" href="#/${fid}/theorie/${k.id}">
          <span class="ch-nr">${done ? "✓" : i + 1}</span>
          <span class="ch-body"><b>${esc(k.titel)}</b><small>${k.dozent ? esc(k.dozent) + " · " : ""}${ks.total} Pakete${ks.stars ? " · ⭐ " + ks.stars + " Stern-Pakete" : ""}</small>${progress(pct(ks.done, ks.total))}</span>
          <span class="ch-state">${ks.done}/${ks.total}</span></a></li>`;
      }).join("")}</ol>`);
  }

  function viewKapitel(fid, kid) {
    const F = fach(fid), idx = F.kapitel.findIndex(k => k.id === kid);
    if (idx < 0) return go("#/" + fid + "/theorie");
    const k = F.kapitel[idx], only = !!theoStern[fid];
    const pk = (k.pakete || []).filter(p => !only || p.stern);
    const ks = kapStats(fid, k);
    const prev = F.kapitel[idx - 1], next = F.kapitel[idx + 1];
    page(fid, `${crumbs(fid, [{ t: "Theorie lernen", h: "#/" + fid + "/theorie" }, { t: "Kapitel " + (idx + 1) }])}
      <section class="hero small"><p class="eyebrow">Kapitel ${idx + 1} von ${F.kapitel.length}${k.dozent ? " · " + esc(k.dozent) : ""}</p><h1>${esc(k.titel)}</h1>
        ${k.kurz ? `<p class="lead">${esc(k.kurz)}</p>` : ""}${progress(pct(ks.done, ks.total))}<p class="muted small">${ks.done} von ${ks.total} Paketen erledigt${only ? " · Filter: nur ⭐ Sternstoff" : ""}</p></section>
      ${k.hinweis ? `<div class="note-info">${k.hinweis}</div>` : ""}
      <ol class="pakete">${pk.map(p => {
        const n = (k.pakete || []).indexOf(p) + 1, d = getP(fid, "read", p.id);
        return `<li><a class="paket ${d ? "done" : ""} ${p.stern ? "starred" : ""}" href="#/${fid}/theorie/${k.id}/${p.id}">
          <span class="pk-check">${d ? "✓" : n}</span>
          <span class="pk-body"><b>${esc(p.titel)}</b><small>${p.stern ? "⭐ Sternstoff · " : ""}ca. ${paketMinuten(p)} Min.${videoSek(fid, p.id) ? " · 🎬 Video " + mmss(videoSek(fid, p.id)) : ""}${(p.folien || []).length ? " · " + p.folien.length + " Originalfolie" + (p.folien.length > 1 ? "n" : "") : ""}</small></span>
          <span class="pk-go">${d ? "Erledigt" : "Lesen"} ›</span></a></li>`;
      }).join("")}</ol>
      <div class="pager">
        ${prev ? `<a class="btn ghost" href="#/${fid}/theorie/${prev.id}">‹ ${esc(prev.titel)}</a>` : "<span></span>"}
        ${next ? `<a class="btn ghost" href="#/${fid}/theorie/${next.id}">${esc(next.titel)} ›</a>` : `<a class="btn ghost" href="#/${fid}/karten">Zu den Lernkarten ›</a>`}
      </div>`, "narrow");
  }
  /* Erklärvideos: videos/<fach>/<paket>.mp4 (+ .vtt Untertitel, .jpg Vorschau); Liste in js/inhalt/videos.js */
  const videoSek = (fid, pid) => ((window.PHC_VIDEOS || {})[fid] || {})[pid] || 0;
  const mmss = (s) => Math.floor(s / 60) + ":" + String(Math.round(s % 60)).padStart(2, "0");
  function videoBox(fid, p) {
    const sek = videoSek(fid, p.id); if (!sek) return "";
    const b = "videos/" + fid + "/" + p.id;
    return `<figure class="video-box"><video controls preload="none" playsinline poster="${b}.jpg?v=${window.PHC_V || 1}">
        <source src="${b}.mp4?v=${window.PHC_V || 1}" type="video/mp4"><track kind="captions" src="${b}.vtt?v=${window.PHC_V || 1}" srclang="de" label="Deutsch"></video>
      <figcaption>🎬 Erklärvideo · ${mmss(sek)} Min. · Untertitel über das CC-Symbol im Player</figcaption></figure>`;
  }
  function paketMinuten(p) {
    const words = String(p.html || "").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length + String(p.merke || "").split(/\s+/).length;
    return Math.max(2, Math.round(words / 130 + (p.folien || []).length * 0.7));
  }

  function viewPaket(fid, kid, pid) {
    const F = fach(fid), k = F.kapitel.find(x => x.id === kid);
    if (!k) return go("#/" + fid + "/theorie");
    const list = (k.pakete || []).filter(p => !theoStern[fid] || p.stern);
    const i = list.findIndex(p => p.id === pid); if (i < 0) return go("#/" + fid + "/theorie/" + kid);
    const p = list[i], prev = list[i - 1], next = list[i + 1], d = getP(fid, "read", p.id);
    const kidx = F.kapitel.indexOf(k);
    page(fid, `${crumbs(fid, [{ t: "Theorie", h: "#/" + fid + "/theorie" }, { t: "Kapitel " + (kidx + 1), h: "#/" + fid + "/theorie/" + kid }, { t: "Paket " + (i + 1) }])}
      <article class="article paket-view ${p.stern ? "starred" : ""}">
        <p class="eyebrow">${esc(k.titel)} · Paket ${i + 1} von ${list.length}</p>
        <h1>${esc(p.titel)}</h1>
        ${p.stern ? `<p>${sternBadge("Sternstoff – auf jeden Fall lernen")}</p>` : ""}
        ${videoBox(fid, p)}
        <div class="prose">${p.html || ""}</div>
        ${(p.bilder || (p.bild ? [p.bild] : [])).map(b => bild(b)).join("")}
        ${p.merke ? `<div class="merke"><b>Merke</b><p>${p.merke}</p></div>` : ""}
        ${(p.folien || []).length ? `<div class="folien"><h3>${p.stern ? "⭐ Originalfolie" + (p.folien.length > 1 ? "n" : "") + " mit Stern" : "Originalfolie" + (p.folien.length > 1 ? "n" : "")}</h3>${p.folien.map(f => `<a class="folie" href="${esc(f.src)}" target="_blank" rel="noopener"><img src="${esc(f.src)}" alt="${esc(f.titel || "Folie")}" loading="lazy"><span>${esc(f.titel || "")} <i>🔍 gross</i></span></a>`).join("")}</div>` : ""}
        <div class="read-box ${d ? "is-read" : ""}">
          <div><b>${d ? "Paket erledigt ✓" : "Alles verstanden?"}</b><small>${d ? "Abgehakt am " + fmtDate(d.t) : "Hake das Paket ab – der Fortschritt wird gespeichert."}</small></div>
          ${d ? `<button class="btn ghost" data-act="pundo" data-f="${fid}" data-p="${p.id}">Rückgängig</button>`
              : `<button class="btn primary" data-act="pdone" data-f="${fid}" data-p="${p.id}" data-next="${next ? "#/" + fid + "/theorie/" + kid + "/" + next.id : "#/" + fid + "/theorie/" + kid}">✓ Erledigt${next ? " – weiter" : ""}</button>`}
        </div>
        <div class="pager">
          ${prev ? `<a class="btn ghost" href="#/${fid}/theorie/${kid}/${prev.id}">‹ Vorheriges</a>` : `<a class="btn ghost" href="#/${fid}/theorie/${kid}">‹ Übersicht</a>`}
          ${next ? `<a class="btn ghost" href="#/${fid}/theorie/${kid}/${next.id}">Nächstes ›</a>` : `<a class="btn ghost" href="#/${fid}/theorie/${kid}">Kapitel-Übersicht ›</a>`}
        </div>
      </article>`, "narrow");
  }

  /* ================================================================== */
  /*  LERNKARTEN                                                         */
  /* ================================================================== */
  const kartenWahl = {}; // pro Fach
  function wahl(fid) {
    if (!kartenWahl[fid]) kartenWahl[fid] = { kap: new Set(fach(fid).kapitel.map(k => k.id)), modus: "alle", stern: false, art: "karten", anzahl: 20, set: "alle" };
    return kartenWahl[fid];
  }
  const QUIZTYPEN = ["einfach", "mehrfach", "richtigfalsch", "luecke", "zuordnung"];
  function quizPool(fid) {
    const F = fach(fid), w = wahl(fid);
    return F.pruefung.pool.filter(q => QUIZTYPEN.includes(q.typ) && w.kap.has(q.kapitel) && (!w.stern || q.stern));
  }
  function kartenAuswahl(fid) {
    const F = fach(fid), w = wahl(fid);
    return F.karten.filter(c => w.kap.has(c.kapitel) && (!w.stern || c.stern)).filter(c => {
      const p = getP(fid, "card", c.id);
      if (w.modus === "neu") return !p;
      if (w.modus === "schwach") return !p || p.r !== "ja";
      return true;
    });
  }
  // Reihenfolge: zuerst Schwaches und Neues, innerhalb gemischt
  function kartenReihenfolge(fid, list) {
    const rank = { blank: 0, nein: 1, neu: 2, teils: 3, ja: 4 };
    return shuffle(list).map(c => ({ c, r: rank[(getP(fid, "card", c.id) || { r: "neu" }).r] + Math.random() * 1.5 }))
      .sort((a, b) => a.r - b.r).map(x => x.c);
  }
  function kartenSets(F) {
    const sets = [{ id: "alle", label: "Alle Kapitel" }];
    if (F.karten.some(c => c.stern)) sets.push({ id: "stern", label: "⭐ Sternstoff" });
    [...new Set(F.kapitel.map(k => k.dozent).filter(Boolean))].forEach(d => sets.push({ id: "doz:" + d, label: "👤 " + d }));
    return sets;
  }
  function setWaehlen(fid, id) {
    const F = fach(fid), w = wahl(fid); w.set = id; w.stern = false;
    if (id === "alle") w.kap = new Set(F.kapitel.map(k => k.id));
    else if (id === "stern") { w.stern = true; w.kap = new Set(F.kapitel.map(k => k.id)); }
    else if (id.startsWith("doz:")) w.kap = new Set(F.kapitel.filter(k => k.dozent === id.slice(4)).map(k => k.id));
  }

  function viewKarten(fid) {
    const F = fach(fid), st = stats(fid), w = wahl(fid);
    const isQuiz = w.art === "quiz";
    const auswahl = isQuiz ? quizPool(fid) : kartenAuswahl(fid);
    const n = w.anzahl ? Math.min(w.anzahl, auswahl.length) : auswahl.length;
    const box = (lbl, n, cls) => `<div class="statbox ${cls}"><b>${n}</b><span>${lbl}</span></div>`;
    page(fid, `${crumbs(fid, [{ t: "Lernkarten" }])}
      <section class="hero small"><h1>🃏 Lernkarten & Quiz</h1><p class="lead">Wähle ein Set und eine Lernform. Karteikarten: umdrehen und selbst einschätzen. Quiz: Fragen wie an der Prüfung, mit sofortiger Rückmeldung.</p></section>
      ${platzhalterHinweis(F)}
      <div class="statboxes">${RATINGS.map(r => box(r.label, st.cnt[r.id], r.cls)).join("")}${box("Neu", st.cnt.neu, "r-neu")}</div>
      <div class="panel">
        <h3>1 · Lernform</h3>
        <div class="seg big">${[["karten", "🃏 Karteikarten"], ["quiz", "✅ Quiz (Multiple Choice)"]].map(([id, l]) =>
          `<button class="${w.art === id ? "on" : ""}" data-act="kart" data-f="${fid}" data-m="${id}">${l}</button>`).join("")}</div>
        <h3>2 · Set</h3>
        <div class="chips">${kartenSets(F).map(s => `<button class="chip ${w.set === s.id ? "on" : ""}" data-act="kset" data-f="${fid}" data-s="${esc(s.id)}">${esc(s.label)}</button>`).join("")}</div>
        <details class="kapwahl" ${w.set === "eigen" ? "open" : ""}><summary>Eigenes Set: Kapitel einzeln wählen</summary>
          <div class="chips">${F.kapitel.map((k, i) => `<button class="chip small ${w.kap.has(k.id) ? "on" : ""}" data-act="kap" data-f="${fid}" data-k="${k.id}">${i + 1} · ${esc(k.titel)}</button>`).join("")}
          <button class="chip link" data-act="kapall" data-f="${fid}">${w.kap.size === F.kapitel.length ? "Keine" : "Alle"}</button></div>
          <label class="switch small"><input type="checkbox" data-act="kstern" data-f="${fid}" ${w.stern ? "checked" : ""}><span></span>Nur ⭐ Sternstoff</label>
        </details>
        ${isQuiz ? "" : `<h3>3 · Welche Karten?</h3>
        <div class="seg">${[["alle", "Alle"], ["schwach", "Was noch nicht sitzt"], ["neu", "Nur neue"]].map(([id, l]) =>
          `<button class="${w.modus === id ? "on" : ""}" data-act="modus" data-f="${fid}" data-m="${id}">${l}</button>`).join("")}</div>`}
        <h3>${isQuiz ? "3" : "4"} · Wie viele?</h3>
        <div class="seg">${[[10, "10"], [20, "20"], [0, "Alle"]].map(([v, l]) =>
          `<button class="${w.anzahl === v ? "on" : ""}" data-act="kanz" data-f="${fid}" data-v="${v}">${l}</button>`).join("")}</div>
        <div class="row between wrapline start-row">
          <span class="muted">${n} ${isQuiz ? "Quizfrage" + (n === 1 ? "" : "n") : "Karte" + (n === 1 ? "" : "n")} in dieser Runde${auswahl.length > n ? ` (aus ${auswahl.length})` : ""}</span>
          <button class="btn primary big" data-act="${isQuiz ? "qstart" : "kstart"}" data-f="${fid}" ${n ? "" : "disabled"}>${isQuiz ? "Quiz starten" : "Karten lernen"} →</button>
        </div>
      </div>
      <div class="row end"><button class="btn ghost small" data-act="kreset" data-f="${fid}">Bewertungen zurücksetzen</button></div>`);
  }

  function startKarten(fid) {
    const w = wahl(fid);
    let list = kartenReihenfolge(fid, kartenAuswahl(fid));
    if (w.anzahl) list = list.slice(0, w.anzahl);
    if (!list.length) return;
    S.karten = { fid, queue: list.map(c => c.id), pos: 0, flipped: false, done: {}, again: {}, total: list.length };
    go("#/" + fid + "/karten/lernen");
  }

  function viewKartenLernen(fid) {
    const K = S.karten, F = fach(fid);
    if (!K || K.fid !== fid) return go("#/" + fid + "/karten");
    if (K.pos >= K.queue.length) return viewKartenEnde(fid);
    const card = F.karten.find(c => c.id === K.queue[K.pos]);
    const kap = F.kapitel.find(k => k.id === card.kapitel);
    const kapNr = F.kapitel.indexOf(kap) + 1;
    const prev = getP(fid, "card", card.id);
    const doneN = Object.keys(K.done).length;
    page(fid, `${crumbs(fid, [{ t: "Lernkarten", h: "#/" + fid + "/karten" }, { t: "Lernen" }])}
      <div class="study">
        <div class="study-top"><span>Karte ${Math.min(K.pos + 1, K.queue.length)} von ${K.queue.length}</span>
          <button class="btn ghost small" data-act="kend">Runde beenden</button></div>
        ${progress(pct(doneN, K.total))}
        <div class="flip ${K.flipped ? "flipped" : ""}" id="flip" data-act="flip" tabindex="0" aria-label="Karte umdrehen">
          <div class="face front">
            <div class="face-tag">Kapitel ${kapNr} · ${esc(kap ? kap.titel : "")}${prev ? ` <span class="was ${RATINGS.find(r => r.id === prev.r).cls}">zuletzt: ${RATINGS.find(r => r.id === prev.r).kurz}</span>` : ` <span class="was r-neu">neu</span>`}</div>
            ${bild(card.bildFrage, "card-img")}
            <div class="face-q">${esc(card.frage)}</div>
            <div class="face-hint">Tippen oder Leertaste: Antwort zeigen</div>
          </div>
          <div class="face back">
            <div class="face-tag">Antwort</div>
            <div class="face-q small">${esc(card.frage)}</div>
            ${bild(card.bildAntwort, "card-img")}
            <div class="face-a">${card.antwortHtml || esc(card.antwort)}</div>
          </div>
        </div>
        <div class="rate ${K.flipped ? "show" : ""}" id="rate">
          ${K.flipped ? rateHtml() : `<div class="row center"><button class="btn primary big" data-act="flip">Antwort zeigen</button></div>`}
        </div>
      </div>`, "narrow");
  }

  function rateHtml() {
    return `<p class="muted center">Wie gut wusstest du es?</p><div class="rate-btns">${RATINGS.map(r =>
      `<button class="rbtn ${r.cls}" data-act="rate" data-r="${r.id}"><kbd>${r.key}</kbd>${r.label}</button>`).join("")}</div>`;
  }
  // Karte umdrehen mit Animation (ohne neu zu zeichnen); Klick auf umgedrehte Karte dreht zurück
  function flipKarte(toggle) {
    const K = S.karten, el = document.getElementById("flip"); if (!K || !el) return;
    if (K.flipped && !toggle) return;
    K.flipped = !K.flipped;
    el.classList.toggle("flipped", K.flipped);
    const rate = document.getElementById("rate");
    if (K.flipped && rate) { rate.innerHTML = rateHtml(); rate.classList.add("show"); }
  }

  async function rateKarte(r) {
    const K = S.karten; if (!K || !K.flipped) return;
    const id = K.queue[K.pos];
    const old = getP(K.fid, "card", id) || { n: 0, h: [] };
    const data = { r, n: (old.n || 0) + 1, t: new Date().toISOString(), h: [r].concat(old.h || []).slice(0, 6) };
    if (!(id in K.done)) K.done[id] = r; else K.done[id] = r;
    // Nicht / gar nicht gewusst: in dieser Runde nochmals zeigen (einmal)
    if ((r === "nein" || r === "blank") && !K.again[id]) {
      K.again[id] = 1;
      const at = Math.min(K.queue.length, K.pos + 4);
      K.queue.splice(at, 0, id);
    }
    K.pos++; K.flipped = false;
    setP(K.fid, "card", id, data);
    viewKartenLernen(K.fid);
  }

  function viewKartenEnde(fid) {
    const K = S.karten;
    const c = { ja: 0, teils: 0, nein: 0, blank: 0 };
    Object.values(K.done).forEach(r => c[r]++);
    const n = Object.keys(K.done).length;
    const schwach = Object.keys(K.done).filter(id => K.done[id] !== "ja");
    page(fid, `${crumbs(fid, [{ t: "Lernkarten", h: "#/" + fid + "/karten" }, { t: "Runde fertig" }])}
      <section class="done-card">
        <div class="big-emoji">${c.ja === n && n ? "🏆" : "💪"}</div>
        <h1>Runde geschafft!</h1>
        <p class="lead">${n} Karte${n === 1 ? "" : "n"} bearbeitet${n ? `, davon ${c.ja} gewusst (${pct(c.ja, n)} %)` : ""}.</p>
        ${bar(RATINGS.map(r => ({ n: c[r.id], cls: r.cls, label: r.label })))}
        <div class="legend">${RATINGS.map(r => `<span><i class="${r.cls}"></i>${r.label}: ${c[r.id]}</span>`).join("")}</div>
        <div class="row center wrapline">
          ${schwach.length ? `<button class="btn primary" data-act="kagain" data-f="${fid}">${schwach.length} schwierige Karte${schwach.length === 1 ? "" : "n"} nochmals</button>` : ""}
          <a class="btn ghost" href="#/${fid}/karten">Neue Runde</a><a class="btn ghost" href="#/${fid}">Zur Übersicht</a>
        </div></section>`, "narrow");
  }

  /* ---------------- Quiz (Multiple Choice üben) ---------------- */
  function startQuiz(fid) {
    const w = wahl(fid);
    let pool = shuffle(quizPool(fid));
    // Schwaches zuerst
    pool.sort((a, b) => ((getP(fid, "card", "q:" + a.id) || {}).r === "ja") - ((getP(fid, "card", "q:" + b.id) || {}).r === "ja"));
    if (w.anzahl) pool = pool.slice(0, w.anzahl);
    if (!pool.length) return;
    S.quiz = { fid, ids: pool.map(q => q.id), pos: 0, answers: {}, checked: false, res: {} };
    go("#/" + fid + "/karten/quiz");
  }
  function viewQuiz(fid) {
    const Q = S.quiz, F = fach(fid);
    if (!Q || Q.fid !== fid) return go("#/" + fid + "/karten");
    if (Q.pos >= Q.ids.length) return viewQuizEnde(fid);
    const q = frage(fid, Q.ids[Q.pos]), a = Q.answers[q.id];
    const kap = F.kapitel.find(k => k.id === q.kapitel);
    let fb = "";
    if (Q.checked) {
      const p = Q.res[q.id], full = p >= q.punkte;
      fb = `<div class="feedback ${full ? "ok" : p > 0 ? "mid" : "low"}"><b>${full ? "Richtig! ✓" : p > 0 ? "Teilweise richtig" : "Leider falsch"}</b> <span>${String(p).replace(".", ",")} / ${q.punkte} Pkt.</span>
        ${loesungBlock(q, a)}${q.erklaerung ? `<p class="expl">💡 ${esc(q.erklaerung)}</p>` : ""}</div>`;
    }
    page(fid, `${crumbs(fid, [{ t: "Lernkarten", h: "#/" + fid + "/karten" }, { t: "Quiz" }])}
      <div class="study">
        <div class="study-top"><span>Frage ${Q.pos + 1} von ${Q.ids.length}</span><button class="btn ghost small" data-act="qend">Quiz beenden</button></div>
        ${progress(pct(Q.pos, Q.ids.length))}
        <div class="qcard quiz ${q.stern ? "starred" : ""}"><div class="qhead"><span class="qnr">${typName[q.typ]}</span><span class="qmeta">${q.stern ? "⭐ " : ""}Kap. ${F.kapitel.indexOf(kap) + 1} · ${q.punkte} Pkt.${q.niveau ? " · " + (q.niveau === "B" ? "Verstehen" : "Anwenden") : ""}</span></div>
          <p class="qtext">${esc(q.frage)}</p>${bild(q.bild)}${qInput(q, a, "quiz", Q.checked)}</div>
        ${fb}
        <div class="row center">${Q.checked ? `<button class="btn primary big" data-act="qnext">${Q.pos + 1 < Q.ids.length ? "Nächste Frage →" : "Auswertung →"}</button>`
          : `<button class="btn primary big" data-act="qcheck">Antwort prüfen</button>`}</div>
      </div>`, "narrow");
  }
  function viewQuizEnde(fid) {
    const Q = S.quiz;
    const ids = Q.ids.filter(id => Q.res[id] != null);
    const max = ids.reduce((s, id) => s + frage(fid, id).punkte, 0), sum = ids.reduce((s, id) => s + Q.res[id], 0);
    const falsch = ids.filter(id => Q.res[id] < frage(fid, id).punkte);
    page(fid, `${crumbs(fid, [{ t: "Lernkarten", h: "#/" + fid + "/karten" }, { t: "Quiz fertig" }])}
      <section class="done-card"><div class="big-emoji">${falsch.length ? "💪" : "🏆"}</div><h1>Quiz geschafft!</h1>
        <p class="lead">${ids.length} Fragen · ${String(Math.round(sum * 2) / 2).replace(".", ",")} von ${max} Punkten (${pct(sum, max)} %)</p>${progress(pct(sum, max))}
        <div class="row center wrapline" style="margin-top:18px">
          ${falsch.length ? `<button class="btn primary" data-act="qagain">${falsch.length} Frage${falsch.length === 1 ? "" : "n"} nochmals üben</button>` : ""}
          <a class="btn ghost" href="#/${fid}/karten">Neues Set</a><a class="btn ghost" href="#/${fid}">Zur Übersicht</a></div></section>`, "narrow");
  }
  function quizCheck() {
    const Q = S.quiz; if (!Q || Q.checked) return;
    const q = frage(Q.fid, Q.ids[Q.pos]);
    const p = autoPunkte(q, Q.answers[q.id]) || 0;
    Q.res[q.id] = p; Q.checked = true;
    setP(Q.fid, "card", "q:" + q.id, { r: p >= q.punkte ? "ja" : p > 0 ? "teils" : "nein", t: new Date().toISOString() });
    viewQuiz(Q.fid);
  }
  function loesungBlock(q, a) {
    if (q.typ === "richtigfalsch") return `<table class="rf small"><tbody>${q.aussagen.map((s, i) => {
      const g = a && a[i]; const ok = g === s.richtig;
      return `<tr><td>${esc(s.text)}</td><td class="${g == null ? "" : ok ? "ok" : "low"}">${g == null ? "–" : g ? "richtig" : "falsch"}</td><td class="muted nowrap">Lösung: ${s.richtig ? "richtig" : "falsch"}</td></tr>`;
    }).join("")}</tbody></table>`;
    if (q.typ === "zuordnung") return `<table class="rf small zu-tab"><tbody>${q.paare.map((p, i) => {
      const g = a && a[i]; const ok = g === p.b;
      return `<tr><td>${esc(p.a)}</td><td class="${!g ? "" : ok ? "ok" : "low"}">${g ? esc(g) : "–"}</td><td class="muted">Lösung: ${esc(p.b)}</td></tr>`;
    }).join("")}</tbody></table>`;
    return `<div class="two"><div class="ans"><small>Deine Antwort</small><p>${zeigeAntwort(q, a)}</p></div><div class="ans muster"><small>Lösung</small><p>${zeigeLoesung(q)}</p></div></div>`;
  }

  /* ================================================================== */
  /*  PRÜFUNGSSIMULATOR                                                  */
  /* ================================================================== */
  const examKey = () => "phc-exam-" + (S.account ? S.account.id : "");
  const loadExam = () => { try { return JSON.parse(STORE.get(examKey()) || "null"); } catch (e) { return null; } };
  const saveExam = (x) => x ? STORE.set(examKey(), JSON.stringify(x)) : STORE.del(examKey());
  const pruefWahl = {};
  function pwahl(fid) {
    if (!pruefWahl[fid]) pruefWahl[fid] = { kap: new Set(fach(fid).kapitel.map(k => k.id)), zeit: true };
    return pruefWahl[fid];
  }
  const frage = (fid, id) => fach(fid).pruefung.pool.find(q => q.id === id);

  const examPool = (F, w) => F.pruefung.pool.filter(q => w.kap.has(q.kapitel) && (!F.pruefung.typen || F.pruefung.typen.includes(q.typ)));
  function viewPruefung(fid) {
    const F = fach(fid), P = F.pruefung, w = pwahl(fid), st = stats(fid);
    const pool = examPool(F, w);
    const anz = P.punkteZiel ? "≈" + P.punkteZiel + " P." : Math.min(P.anzahl, pool.length);
    const running = loadExam();
    page(fid, `${crumbs(fid, [{ t: "Prüfungssimulator" }])}
      <section class="hero small"><h1>📝 Prüfungssimulator</h1><p class="lead">${isBestanden(F) ? "Fragen wie an der Prüfung. Am Schluss siehst du deine Punkte und ob es zum Bestehen reicht." : "Fragen wie an der Prüfung. Am Schluss bekommst du eine theoretische Note (Skala 1–6)."}</p></section>
      ${platzhalterHinweis(F)}
      ${P.info ? `<div class="note-info"><b>So ist die echte Prüfung:</b> ${P.info}</div>` : ""}
      ${running && running.fid === fid && !running.ende ? `<div class="note-run"><b>Du hast eine Prüfung angefangen.</b> <a class="btn primary small" href="#/${fid}/pruefung/laeuft">Weiterschreiben</a> <button class="btn ghost small" data-act="xdiscard">Verwerfen</button></div>` : ""}
      <div class="panel">
        <div class="exam-facts"><div><b>${P.punkteZiel ? P.punkteZiel : anz}</b><span>${P.punkteZiel ? "Punkte" : "Fragen"}</span></div><div><b>${w.zeit ? P.minuten + " Min." : "–"}</b><span>Zeit</span></div><div><b>${pool.length}</b><span>Fragen im Pool</span></div></div>
        <h3>Prüfungsstoff</h3>
        <div class="chips">${F.kapitel.map((k, i) => `<button class="chip small ${w.kap.has(k.id) ? "on" : ""}" data-act="pkap" data-f="${fid}" data-k="${k.id}">${i + 1} · ${esc(k.titel)}</button>`).join("")}</div>
        <label class="switch"><input type="checkbox" data-act="pzeit" data-f="${fid}" ${w.zeit ? "checked" : ""}><span></span>Mit Zeitlimit (${P.minuten} Minuten)</label>
        <div class="row between wrapline start-row"><span class="muted">${P.typen && !P.typen.includes("offen") ? "Multiple Choice: falsche Kreuze geben Abzug (wie an der echten Prüfung). Zuordnungen: kein Abzug." : "Offene Fragen bewertest du nach der Abgabe selbst anhand der Musterlösung und der Bewertungshinweise."}</span>
          <button class="btn primary big" data-act="xstart" data-f="${fid}" ${pool.length ? "" : "disabled"}>Prüfung starten →</button></div>
      </div>
      <h2 class="sec">Bisherige Prüfungen</h2>
      ${st.exams.length ? `<div class="history">${st.exams.map(e => `<a class="hist" href="#/${fid}/pruefung/ergebnis/${e.id}">
        <span class="hist-note ${examOk(F, e) ? "ok" : "low"} ${isBestanden(F) ? "wide" : ""}">${isBestanden(F) ? pct(e.punkte, e.max) + "%" : noteFmt(e.note)}</span>
        <span><b>${fmtDate(e.ende)}</b><small>${e.punkte} / ${e.max} Punkte · ${e.fragen.length} Fragen${e.offen ? " · Selbsteinschätzung offen" : ""}</small></span><span class="go">Ansehen ›</span></a>`).join("")}</div>`
      : `<div class="empty">Noch keine Prüfung geschrieben.</div>`}`);
  }

  function startExam(fid) {
    const F = fach(fid), P = F.pruefung, w = pwahl(fid);
    const byKap = {};
    examPool(F, w).forEach(q => { (byKap[q.kapitel] = byKap[q.kapitel] || []).push(q); });
    Object.keys(byKap).forEach(k => { byKap[k] = shuffle(byKap[k]); });
    const order = F.kapitel.map(k => k.id).filter(k => byKap[k]);
    const pick = [];
    if (P.punkteZiel) {
      // Punkte gleichmässig auf die Kapitel/Themen verteilen
      const ziel = P.punkteZiel, proKap = ziel / order.length;
      order.forEach(k => { let sum = 0; byKap[k] = byKap[k].filter(q => { if (sum + q.punkte <= proKap + 0.01) { pick.push(q); sum += q.punkte; return false; } return true; }); });
      let total = pick.reduce((s, q) => s + q.punkte, 0);
      const rest = shuffle(order.flatMap(k => byKap[k])).sort((a, b) => a.punkte - b.punkte);
      for (const q of rest) { if (total >= ziel) break; if (total + q.punkte <= ziel) { pick.push(q); total += q.punkte; } }
    } else {
      const total = order.reduce((s, k) => s + byKap[k].length, 0), anz = Math.min(P.anzahl, total);
      while (pick.length < anz) { for (const k of shuffle(order)) { if (pick.length < anz && byKap[k].length) pick.push(byKap[k].pop()); } }
    }
    const kapIdx = (q) => order.indexOf(q.kapitel);
    pick.sort((a, b) => kapIdx(a) - kapIdx(b));
    const x = { id: "e" + Date.now(), fid, fragen: pick.map(q => q.id), antworten: {}, start: new Date().toISOString(),
      bis: w.zeit ? Date.now() + P.minuten * 60000 : null, minuten: w.zeit ? P.minuten : null };
    saveExam(x);
    go("#/" + fid + "/pruefung/laeuft");
  }

  const zOpts = (q) => q.kategorien || [...new Set(q.paare.map(p => p.b))].sort((x, y) => x.localeCompare(y, "de"));
  function qInput(q, a, nr, readonly) {
    const dis = readonly ? "disabled" : "";
    if (q.typ === "einfach") return `<div class="opts">${q.optionen.map((o, i) =>
      `<label class="opt"><input type="radio" name="q${nr}-${q.id}" data-q="${q.id}" data-t="einfach" value="${i}" ${a === i ? "checked" : ""} ${dis}><span>${esc(o)}</span></label>`).join("")}</div>`;
    if (q.typ === "mehrfach") return `<p class="hint">Mehrere Antworten möglich – falsche Kreuze geben Abzug.</p><div class="opts">${q.optionen.map((o, i) =>
      `<label class="opt"><input type="checkbox" data-q="${q.id}" data-t="mehrfach" value="${i}" ${(a || []).includes(i) ? "checked" : ""} ${dis}><span>${esc(o)}</span></label>`).join("")}</div>`;
    if (q.typ === "richtigfalsch") return `<table class="rf"><thead><tr><th></th><th>richtig</th><th>falsch</th></tr></thead><tbody>${q.aussagen.map((s, i) =>
      `<tr><td>${esc(s.text)}</td>${[true, false].map(v => `<td><input type="radio" name="q${nr}-${q.id}-${i}" data-q="${q.id}" data-t="rf" data-i="${i}" value="${v}" ${a && a[i] === v ? "checked" : ""} ${dis} aria-label="${v ? "richtig" : "falsch"}"></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (q.typ === "zuordnung") { const opts = zOpts(q); return `<p class="hint">Ordne jedem Begriff das Passende zu (kein Abzug für Fehler).</p><div class="zu">${q.paare.map((p, i) =>
      `<label class="zu-row"><span>${esc(p.a)}</span><select data-q="${q.id}" data-t="zu" data-i="${i}" ${dis}><option value="">– wählen –</option>${opts.map(o => `<option ${a && a[i] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`).join("")}</div>`; }
    if (q.typ === "luecke") return `<input class="inp" type="text" data-q="${q.id}" data-t="luecke" value="${esc(a || "")}" placeholder="Fachbegriff eintragen" autocomplete="off" autocapitalize="off" ${dis}>`;
    if (q.typ === "offen") return `<textarea class="inp" rows="4" data-q="${q.id}" data-t="offen" placeholder="Deine Antwort …" ${dis}>${esc(a || "")}</textarea>`;
    return "";
  }
  const answered = (q, a) => a != null && (Array.isArray(a) ? a.length > 0 : typeof a === "object" ? Object.keys(a).length > 0 : String(a).trim() !== "");
  const typName = { einfach: "Single Choice", mehrfach: "Multiple Choice", richtigfalsch: "Richtig / falsch", luecke: "Kurzantwort", zuordnung: "Zuordnung", offen: "Offene Frage" };

  function viewExamRun(fid) {
    const x = loadExam();
    if (!x || x.fid !== fid || x.ende) return go("#/" + fid + "/pruefung");
    const F = fach(fid);
    const qs = x.fragen.map(id => frage(fid, id)).filter(Boolean);
    const total = qs.reduce((s, q) => s + q.punkte, 0);
    page(fid, `<div class="exam-bar"><div class="exam-bar-in">
        <span><b>${esc(F.name)}</b> · Prüfung</span>
        <span id="xcount">${qs.filter(q => answered(q, x.antworten[q.id])).length} / ${qs.length} beantwortet</span>
        ${x.bis ? `<span class="timer" id="timer">–:–</span>` : ""}
        <button class="btn primary" data-act="xsubmit">Abgeben</button></div></div>
      <section class="hero small"><h1>📝 Prüfung ${esc(F.name)}</h1><p class="lead">${qs.length} Fragen · ${total} Punkte${x.minuten ? " · " + x.minuten + " Minuten" : " · ohne Zeitlimit"}. Deine Antworten werden laufend gespeichert.</p></section>
      <ol class="questions">${qs.map((q, i) => {
        const kap = F.kapitel.find(k => k.id === q.kapitel);
        return `<li class="qcard" id="q-${q.id}"><div class="qhead"><span class="qnr">Frage ${i + 1}</span><span class="qmeta">${typName[q.typ]} · ${q.punkte} Pkt.${kap ? " · Kap. " + (F.kapitel.indexOf(kap) + 1) : ""}</span></div>
          <p class="qtext">${esc(q.frage)}</p>${bild(q.bild)}${qInput(q, x.antworten[q.id], i)}</li>`;
      }).join("")}</ol>
      <div class="row center"><button class="btn primary big" data-act="xsubmit">Prüfung abgeben</button></div>`, "narrow exam");
    tickTimer();
  }

  function tickTimer() {
    clearInterval(tickTimer._i);
    const upd = () => {
      const x = loadExam(), el = document.getElementById("timer");
      if (!x || !x.bis || !el) { clearInterval(tickTimer._i); return; }
      const left = Math.max(0, x.bis - Date.now());
      const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
      el.textContent = "⏱ " + m + ":" + String(s).padStart(2, "0");
      el.classList.toggle("warn", left < 5 * 60000);
      if (left <= 0) { clearInterval(tickTimer._i); toast("Die Zeit ist um – Prüfung abgegeben."); submitExam(true); }
    };
    upd(); tickTimer._i = setInterval(upd, 1000);
  }

  function readAnswer(el, cur) {
    const id = el.dataset.q, t = el.dataset.t;
    if (t === "einfach") return +el.value;
    if (t === "mehrfach") return Array.from(el.closest(".opts").querySelectorAll(`input[data-q="${id}"]:checked`)).map(i => +i.value);
    if (t === "rf") { const a = Object.assign({}, cur || {}); a[el.dataset.i] = el.value === "true"; return a; }
    if (t === "zu") { const a = Object.assign({}, cur || {}); if (el.value) a[el.dataset.i] = el.value; else delete a[el.dataset.i]; return a; }
    return el.value;
  }
  function onExamInput(el) {
    const id = el.dataset.q;
    if (/\/karten\/quiz/.test(location.hash) && S.quiz) { if (!S.quiz.checked) S.quiz.answers[id] = readAnswer(el, S.quiz.answers[id]); return; }
    const x = loadExam(); if (!x) return;
    x.antworten[id] = readAnswer(el, x.antworten[id]);
    saveExam(x);
    const qs = x.fragen.map(i => frage(x.fid, i)).filter(Boolean);
    const c = document.getElementById("xcount"); if (c) c.textContent = qs.filter(q => answered(q, x.antworten[q.id])).length + " / " + qs.length + " beantwortet";
  }

  const norm = (s) => String(s || "").toLowerCase().trim().replace(/\s+/g, " ").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[.,;:!?«»"']/g, "");
  function autoPunkte(q, a) {
    const half = (v) => Math.floor(v * 2) / 2;
    if (q.typ === "einfach") return a === q.loesung ? q.punkte : 0;
    if (q.typ === "mehrfach") {
      const sel = a || [], ok = q.loesung;
      const right = sel.filter(i => ok.includes(i)).length, wrong = sel.length - right;
      return half(Math.max(0, (right - wrong) / ok.length) * q.punkte);
    }
    if (q.typ === "richtigfalsch") {
      const n = q.aussagen.length; let r = 0, f = 0;
      q.aussagen.forEach((s, i) => { if (a && a[i] != null) { if (a[i] === s.richtig) r++; else f++; } });
      return half(Math.max(0, (r - f) / n) * q.punkte);
    }
    if (q.typ === "luecke") return (q.loesung || []).some(l => norm(l) === norm(a)) ? q.punkte : 0;
    if (q.typ === "zuordnung") { const n = q.paare.length; const r = q.paare.filter((p, i) => a && a[i] === p.b).length; return half(r / n * q.punkte); }
    return null; // offen → Selbsteinschätzung
  }

  function berechne(x) {
    let punkte = 0, max = 0, offen = 0;
    x.fragen.forEach(id => {
      const q = frage(x.fid, id); if (!q) return;
      max += q.punkte;
      if (q.typ === "offen") { if (x.selbst && x.selbst[id] != null) punkte += x.selbst[id]; else offen++; }
      else punkte += x.auto[id] || 0;
    });
    x.punkte = Math.round(punkte * 2) / 2; x.max = max; x.offen = offen;
    x.note = max ? Math.max(1, Math.min(6, 1 + 5 * punkte / max)) : 1;
    return x;
  }

  async function submitExam(force) {
    const x = loadExam(); if (!x || x.ende) return;
    if (!force) {
      const qs = x.fragen.map(i => frage(x.fid, i)).filter(Boolean);
      const open = qs.filter(q => !answered(q, x.antworten[q.id])).length;
      if (!(await ask(open ? `Noch <b>${open}</b> Frage${open === 1 ? "" : "n"} ohne Antwort. Trotzdem abgeben?` : "Prüfung jetzt abgeben?", "Abgeben"))) return;
    }
    clearInterval(tickTimer._i);
    x.ende = new Date().toISOString();
    x.auto = {}; x.selbst = {};
    x.fragen.forEach(id => { const q = frage(x.fid, id); if (q && q.typ !== "offen") x.auto[id] = autoPunkte(q, x.antworten[id]); });
    berechne(x);
    saveExam(null);
    await setP(x.fid, "exam", x.id, x);
    go("#/" + x.fid + "/pruefung/ergebnis/" + x.id);
  }

  function zeigeAntwort(q, a) {
    if (q.typ === "einfach") return a == null ? "<i>keine Antwort</i>" : esc(q.optionen[a]);
    if (q.typ === "mehrfach") return a && a.length ? a.map(i => esc(q.optionen[i])).join(", ") : "<i>keine Antwort</i>";
    if (q.typ === "luecke") return a ? esc(a) : "<i>keine Antwort</i>";
    if (q.typ === "zuordnung") return a ? q.paare.map((p, i) => esc(p.a) + " → " + (a[i] ? esc(a[i]) : "–")).join("<br>") : "<i>keine Antwort</i>";
    return "";
  }
  function zeigeLoesung(q) {
    if (q.typ === "einfach") return esc(q.optionen[q.loesung]);
    if (q.typ === "mehrfach") return q.loesung.map(i => esc(q.optionen[i])).join(", ");
    if (q.typ === "luecke") return q.loesung.map(esc).join(" / ");
    if (q.typ === "zuordnung") return q.paare.map(p => esc(p.a) + " → " + esc(p.b)).join("<br>");
    return "";
  }

  function viewErgebnis(fid, id) {
    const x = getP(fid, "exam", id);
    if (!x) return go("#/" + fid + "/pruefung");
    const F = fach(fid);
    const qs = x.fragen.map(i => frage(fid, i)).filter(Boolean);
    // Auswertung pro Kapitel
    const proKap = {};
    qs.forEach(q => {
      const p = q.typ === "offen" ? (x.selbst && x.selbst[q.id]) : x.auto[q.id];
      const k = proKap[q.kapitel] = proKap[q.kapitel] || { p: 0, m: 0 };
      k.m += q.punkte; k.p += p || 0;
    });
    const offeneFragen = qs.filter(q => q.typ === "offen");
    const fertig = !x.offen;
    page(fid, `${crumbs(fid, [{ t: "Prüfungssimulator", h: "#/" + fid + "/pruefung" }, { t: "Ergebnis" }])}
      <section class="result">
        ${isBestanden(F) ? `<div class="grade ${examOk(F, x) ? "ok" : "low"}"><span class="grade-lbl">${fertig ? "Punkte" : "Vorläufig"}</span><b id="gnote">${pct(x.punkte, x.max)}%</b><small>${examOk(F, x) ? "bestanden" : "nicht bestanden"}</small></div>`
          : `<div class="grade ${x.note >= 4 ? "ok" : "low"}"><span class="grade-lbl">${fertig ? "Note" : "Vorläufige Note"}</span><b id="gnote">${noteFmt(x.note)}</b><small>gerundet: ${noteHalb(x.note)}</small></div>`}
        <div class="result-txt">
          <h1>${fertig ? (isBestanden(F) ? (examOk(F, x) ? "Bestanden 👍" : "Noch nicht bestanden 💪") : (x.note >= 5 ? "Stark! 🎉" : x.note >= 4 ? "Bestanden 👍" : "Da geht noch was 💪")) : "Fast fertig"}</h1>
          <p class="lead"><b id="gpunkte">${x.punkte}</b> von ${x.max} Punkten · ${qs.length} Fragen · ${fmtDate(x.ende)}</p>
          ${!fertig ? `<p class="warnline">Bewerte unten noch <b>${x.offen}</b> offene Frage${x.offen === 1 ? "" : "n"} selbst – erst dann steht die Note fest.</p>` : ""}
          <p class="muted small">${isBestanden(F) ? `Bestehensgrenze: ${Math.round((F.pruefung.bestehen || 0.6) * 100)} % = ${Math.ceil((F.pruefung.bestehen || 0.6) * x.max * 2) / 2} von ${x.max} Punkten.` : "Theoretische Note nach linearer Skala: Note = 1 + 5 × Punkte / Maximum."}</p>
        </div>
      </section>
      <h2 class="sec">Nach Kapitel</h2>
      <div class="kapres">${F.kapitel.filter(k => proKap[k.id]).map(k => {
        const r = proKap[k.id], v = pct(r.p, r.m);
        return `<a class="kapres-row" href="#/${fid}/theorie/${k.id}"><span>${esc(k.titel)}</span>${progress(v)}<b class="${v >= 67 ? "ok" : v >= 50 ? "mid" : "low"}">${v} %</b><span class="go">Theorie ›</span></a>`;
      }).join("")}</div>
      ${offeneFragen.length ? `<h2 class="sec">Selbsteinschätzung offene Fragen</h2>` + offeneFragen.map(q => {
        const v = x.selbst && x.selbst[q.id];
        const steps = []; for (let s = 0; s <= q.punkte; s += 0.5) steps.push(s);
        return `<div class="qcard"><div class="qhead"><span class="qnr">Frage ${x.fragen.indexOf(q.id) + 1}</span><span class="qmeta">Offene Frage · ${q.punkte} Pkt.</span></div>
          <p class="qtext">${esc(q.frage)}</p>
          <div class="two"><div class="ans"><small>Deine Antwort</small><p>${x.antworten[q.id] ? esc(x.antworten[q.id]).replace(/\n/g, "<br>") : "<i>keine Antwort</i>"}</p></div>
            <div class="ans muster"><small>Musterlösung / Bewertungshinweise</small><div>${q.muster || ""}</div></div></div>
          <div class="selfrate"><span>Wie viele Punkte gibst du dir?</span>${steps.map(s =>
            `<button class="pt ${v === s ? "on" : ""}" data-act="selbst" data-f="${fid}" data-x="${x.id}" data-q="${q.id}" data-v="${s}">${String(s).replace(".", ",")}</button>`).join("")}</div></div>`;
      }).join("") : ""}
      <h2 class="sec">Alle Fragen</h2>
      <ol class="review">${qs.filter(q => q.typ !== "offen").map(q => {
        const p = x.auto[q.id] || 0, a = x.antworten[q.id];
        const cls = p >= q.punkte ? "ok" : p > 0 ? "mid" : "low";
        const body = loesungBlock(q, a);
        return `<li class="qcard rv ${cls}"><div class="qhead"><span class="qnr">Frage ${x.fragen.indexOf(q.id) + 1}</span><span class="qpts ${cls}">${String(p).replace(".", ",")} / ${q.punkte} Pkt.</span></div>
          <p class="qtext">${esc(q.frage)}</p>${body}${q.erklaerung ? `<p class="expl">💡 ${esc(q.erklaerung)}</p>` : ""}</li>`;
      }).join("")}</ol>
      <div class="row center wrapline"><a class="btn primary" href="#/${fid}/pruefung">Neue Prüfung</a><a class="btn ghost" href="#/${fid}">Zur Übersicht</a>
        <button class="btn ghost" data-act="xdel" data-f="${fid}" data-x="${x.id}">Ergebnis löschen</button></div>`, "narrow");
  }

  /* ================================================================== */
  /*  ADMIN                                                              */
  /* ================================================================== */
  const AVATAR_GRUPPEN = [
    ["Tiere", "🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐶 🐱 🐰 🐹 🦔 🐿️ 🐔 🐧 🦉 🦆 🦅 🦜 🦩 🐝 🦋 🐞 🐌 🐢 🦎 🐍 🐙 🐬 🐳 🦈 🦄 🐴 🦒 🦓 🐘 🦥"],
    ["Menschen & Figuren", "🎓 🧑‍🏫 👩‍🏫 👨‍🏫 🧑‍🎓 👩‍🎓 👨‍🎓 🧑‍🔬 🧑‍🎨 🧑‍🚀 🧑‍🍳 🧑‍🌾 🦸 🧙 🧚 🧜 🥷 🤓 😎 🥳 🤠 😺 👻 🤖 👽 🐲"],
    ["Natur", "🌍 🌈 🌻 🌵 🍀 🌸 🌷 🌲 🍁 🍄 🌙 ⭐ ☀️ ⚡ 🔥 ❄️ 🌊 🏔️ 🌋 🪐"],
    ["Essen", "🍎 🍋 🍓 🍉 🍒 🥑 🍕 🍔 🌮 🍩 🧁 🍪 🍫 🥨 🧀 ☕ 🧋"],
    ["Sport & Freizeit", "🏃 ⚽ 🏀 🏐 🎾 🚴 🏊 ⛷️ 🛹 🧗 🎯 🎨 🎹 🎸 🥁 🎧 📚 🎲 🧩 🎮 🚀 ✈️ 🚲 🧠 💡 🔭"]
  ].map(([t, l]) => [t, l.split(" ")]);
  const AVATARE = AVATAR_GRUPPEN.flatMap(g => g[1]);
  const randCode = () => Array.from({ length: CODE_LEN }, () => Math.floor(Math.random() * EM.length));

  async function viewAdmin(reload) {
    document.body.dataset.fach = "";
    const shell = (inner) => {
      $app.innerHTML = `<header class="top"><a class="brand" href="#/">${LOGO}<span>PH-Coach</span></a><div class="top-right"><button class="icon-btn" data-act="theme" aria-label="Darkmode umschalten">${isDark() ? "☀️" : "🌙"}</button><span class="admin-tag">Adminbereich</span></div></header>
        <main class="wrap">${inner}</main>${demoBadge()}`;
    };
    if (reload || !S.admin.user) {
      $app.innerHTML = `<main class="login"><div class="login-card"><p class="muted">Adminbereich wird geladen …</p></div></main>`;
      try { S.admin.user = await API.admin.session(); } catch (e) { S.admin.user = null; }
      S.admin.ok = S.admin.user ? await API.admin.isAdmin().catch(() => false) : false;
    }
    const user = S.admin.user;
    if (!user) {
      shell(`<div class="login-card admin-login"><h1>Adminbereich</h1>
        <p class="muted">${API.mode === "demo" ? "Demo-Modus: einfach auf «Anmelden» tippen." : "Melde dich mit deinem Supabase-Login an (gleich wie bei Astrolab)."}</p>
        <form id="adminForm" class="form"><label>E-Mail<input class="inp" type="email" name="email" autocomplete="username" ${API.mode === "demo" ? "" : "required"}></label>
        <label>Passwort<input class="inp" type="password" name="pw" autocomplete="current-password" ${API.mode === "demo" ? "" : "required"}></label>
        <button class="btn primary big" type="submit">Anmelden</button><p class="err" id="aerr"></p></form>
        <a class="back" href="#/">‹ Zurück zum Portal</a></div>`);
      return;
    }
    if (!S.admin.ok) {
      shell(`<div class="login-card admin-login"><h1>Kein Zugriff</h1><p class="muted">Dieses Login ist nicht als Admin für PH-Coach eingetragen.</p>
        <button class="btn ghost" data-act="alogout">Abmelden</button></div>`);
      return;
    }
    if (reload || !S.admin.list) {
      try {
        [S.admin.list, S.admin.prog] = await Promise.all([API.admin.accounts(), API.admin.progress()]);
      } catch (e) { handleErr(e, "Daten konnten nicht geladen werden."); S.admin.list = S.admin.list || []; S.admin.prog = S.admin.prog || []; }
    }
    if (!S.admin.code.length) S.admin.code = randCode();
    if (!S.admin.avatar) S.admin.avatar = AVATARE[0];

    const progFor = (aid, f) => {
      const F = fach(f), rows = S.admin.prog.filter(p => p.account_id === aid && p.subject === f);
      const read = rows.filter(r => r.kind === "read").length, nPk = allePakete(F).length;
      const ja = rows.filter(r => r.kind === "card" && !String(r.item_id).startsWith("q:") && r.data && r.data.r === "ja").length;
      const ex = rows.filter(r => r.kind === "exam" && r.data && r.data.max);
      const best = ex.reduce((m, r) => Math.max(m, isBestanden(F) ? r.data.punkte / r.data.max : r.data.note), 0);
      return `<div class="aprog"><b>${esc(F.icon)} ${esc(F.name)}</b><span>📖 ${read}/${nPk}</span><span>🃏 ${ja}/${F.karten.length}</span><span>📝 ${ex.length ? ex.length + "× · beste " + (isBestanden(F) ? Math.round(best * 100) + " %" : noteFmt(best)) : "–"}</span></div>`;
    };

    const L = S.admin.list;
    shell(`<section class="hero small"><h1>Adminbereich</h1><p class="lead">Accounts erstellen und verwalten. Angemeldet als ${esc(user.email || "Admin")}.</p>
        <div class="row"><a class="btn ghost small" href="#/">Zum Portal</a><button class="btn ghost small" data-act="alogout">Abmelden</button></div></section>
      <div class="panel">
        <h2>Neuer Account</h2>
        <form id="newAcc" class="form grid2">
          <label>Name<input class="inp" name="name" maxlength="40" placeholder="z. B. Lea M." value="${esc(S.admin.name || "")}" required></label>
          <div><span class="lbl">Avatar</span><div class="avpick">${AVATARE.map(a => `<button type="button" class="${S.admin.avatar === a ? "on" : ""}" data-act="apickav" data-a="${a}">${a}</button>`).join("")}</div></div>
          <div class="full"><span class="lbl">Emoji-Code</span>
            <div class="row wrapline"><div class="slots small">${S.admin.code.map(i => `<span class="slot full">${EM[i]}</span>`).join("")}${Array.from({ length: CODE_LEN - S.admin.code.length }, () => `<span class="slot"></span>`).join("")}</div>
              <button type="button" class="btn ghost small" data-act="arand">🎲 Zufällig</button><button type="button" class="btn ghost small" data-act="aclear">Selbst wählen</button></div>
            ${S.admin.code.length < CODE_LEN ? `<div class="keypad mini">${EM.map((e, i) => `<button type="button" class="key" data-act="akey" data-i="${i}">${e}</button>`).join("")}</div>` : ""}
          </div>
          <div class="full row end"><button class="btn primary" type="submit" ${S.admin.code.length === CODE_LEN ? "" : "disabled"}>Account erstellen</button></div>
        </form>
      </div>
      <h2 class="sec">Accounts (${L.length})</h2>
      ${L.length ? `<div class="alist">${L.map(a => S.admin.editId === a.id ? editRow(a) : `
        <div class="arow">
          <span class="av">${esc(a.avatar)}</span>
          <div class="ainfo"><b>${esc(a.name)}</b><small>Code: ${S.admin.showCodes[a.id] ? `<span class="code">${pinToEmoji(a.pin)}</span>` : `<button class="linkbtn" data-act="ashow" data-id="${a.id}">anzeigen</button>`} · zuletzt aktiv: ${fmtDate(a.last_login)}</small></div>
          <div class="aprogs">${FAECHER.map(f => progFor(a.id, f)).join("")}</div>
          <div class="aact">
            <button class="btn ghost small" data-act="acopy" data-id="${a.id}" title="Login-Infos kopieren">📋 Infos</button>
            <button class="btn ghost small" data-act="aedit" data-id="${a.id}">Bearbeiten</button>
          </div>
        </div>`).join("")}</div>` : `<div class="empty">Noch keine Accounts.</div>`}`);
  }

  function editRow(a) {
    const ed = S.admin.edit;
    return `<div class="arow editing"><form id="editAcc" class="form grid2" data-id="${a.id}">
      <label>Name<input class="inp" name="name" maxlength="40" value="${esc(ed.name)}" required></label>
      <div><span class="lbl">Avatar</span><div class="avpick">${AVATARE.map(x => `<button type="button" class="${ed.avatar === x ? "on" : ""}" data-act="eav" data-a="${x}">${x}</button>`).join("")}</div></div>
      <div class="full"><span class="lbl">Emoji-Code</span><div class="row wrapline"><div class="slots small">${ed.code.map(i => `<span class="slot full">${EM[i]}</span>`).join("")}${Array.from({ length: CODE_LEN - ed.code.length }, () => `<span class="slot"></span>`).join("")}</div>
        <button type="button" class="btn ghost small" data-act="erand">🎲 Neuer Code</button><button type="button" class="btn ghost small" data-act="eclear">Selbst wählen</button></div>
        ${ed.code.length < CODE_LEN ? `<div class="keypad mini">${EM.map((e, i) => `<button type="button" class="key" data-act="ekey" data-i="${i}">${e}</button>`).join("")}</div>` : ""}</div>
      <div class="full row between wrapline">
        <div class="row wrapline"><button type="button" class="btn ghost small danger-txt" data-act="areset" data-id="${a.id}">Fortschritt zurücksetzen</button>
          <button type="button" class="btn ghost small danger-txt" data-act="adel" data-id="${a.id}">Account löschen</button></div>
        <div class="row"><button type="button" class="btn ghost" data-act="ecancel">Abbrechen</button><button class="btn primary" type="submit" ${ed.code.length === CODE_LEN ? "" : "disabled"}>Speichern</button></div>
      </div></form></div>`;
  }

  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast("Kopiert ✓"); }
    catch (e) { await ask("<b>Zum Kopieren:</b><br><textarea class='inp' rows='5' readonly>" + esc(t) + "</textarea>", "Fertig"); }
  }

  /* ================================================================== */
  /*  DARKMODE                                                           */
  /* ================================================================== */
  const isDark = () => document.documentElement.dataset.theme === "dark";
  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    STORE.set("phc-theme", t);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#12151C" : "#F5F2EC";
  }
  const themeFloat = () => `<button class="icon-btn theme-float" data-act="theme" title="${isDark() ? "Heller Modus" : "Darkmode"}" aria-label="Darkmode umschalten">${isDark() ? "☀️" : "🌙"}</button>`;

  /* ================================================================== */
  /*  FREUNDE · CHAT · PROFIL                                            */
  /* ================================================================== */
  const curF = () => (S.account && S.account.prefs.fach && fach(S.account.prefs.fach)) ? S.account.prefs.fach : "";
  // Ungelesene Nachrichten (ohne den gerade offenen Chat) und offene Freundschaftsanfragen
  const unread = (f) => (S.chat && S.chat.mit === f.id) ? 0 : (+f.ungelesen || 0);
  const msgCount = () => S.social ? S.social.freunde.reduce((n, f) => n + unread(f), 0) : 0;
  const socialCount = () => S.social ? S.social.eingang.length + msgCount() : 0;
  const socialText = () => {
    const m = msgCount(), a = S.social ? S.social.eingang.length : 0, t = [];
    if (m) t.push(m === 1 ? "1 neue Nachricht" : m + " neue Nachrichten");
    if (a) t.push(a === 1 ? "1 Anfrage" : a + " Anfragen");
    return t.join(" · ");
  };
  const BASIS_TITEL = document.title;
  function updateSocBadge(neu) {
    const n = S.token ? socialCount() : 0;
    const b = document.getElementById("socBadge");
    if (b) {
      b.textContent = n > 99 ? "99+" : n; b.hidden = !n;
      b.parentElement.classList.toggle("has-new", !!n);
      b.parentElement.title = n ? "Freunde & Chat: " + socialText() : "Freunde & Chat";
      if (neu) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    }
    const m = document.getElementById("socMenu");
    if (m) { m.textContent = socialText(); m.hidden = !n; }
    document.title = (n ? "(" + (n > 99 ? "99+" : n) + ") " : "") + BASIS_TITEL;
  }

  /* Benachrichtigung oben rechts, wenn eine Nachricht oder Anfrage neu dazukommt */
  function hideNotif() { const el = document.getElementById("notif"); if (el) { el.classList.remove("show"); clearTimeout(hideNotif._t); } }
  function showNotif(list) {
    if (!S.account || !list.length) return;
    let el = document.getElementById("notif");
    if (!el) { el = document.createElement("div"); el.id = "notif"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    const msgs = list.filter(x => x.typ === "msg"), reqs = list.filter(x => x.typ === "req");
    let av, titel, text, ziel;
    if (msgs.length === 1 && !reqs.length) {
      const x = msgs[0]; av = x.p.avatar; ziel = "#/chat/" + x.p.id;
      titel = "💬 Neue Nachricht von " + x.p.name;
      text = x.n > 1 ? x.n + " ungelesene Nachrichten · Tippen zum Lesen" : "Tippen zum Lesen";
    } else if (msgs.length) {
      const n = msgs.reduce((s, x) => s + x.n, 0); av = "💬"; ziel = "#/freunde";
      titel = n + " neue Nachrichten";
      text = "von " + msgs.map(x => x.p.name).join(", ") + (reqs.length ? " · dazu " + reqs.length + " Freundschaftsanfrage" + (reqs.length > 1 ? "n" : "") : "");
    } else {
      av = reqs[0].p.avatar; ziel = "#/freunde";
      titel = reqs.length === 1 ? "📬 " + reqs[0].p.name + " möchte mit dir befreundet sein" : "📬 " + reqs.length + " neue Freundschaftsanfragen";
      text = "Tippen zum Annehmen";
    }
    el.innerHTML = `<button class="notif-go" data-act="notifgo" data-h="${esc(ziel)}"><span class="av">${esc(av || "🎓")}</span><span class="notif-txt"><b>${esc(titel)}</b><small>${esc(text)}</small></span></button><button class="notif-x" data-act="notifx" aria-label="Benachrichtigung schliessen">✕</button>`;
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    clearTimeout(hideNotif._t); hideNotif._t = setTimeout(hideNotif, 9000);
  }
  const fmtTag = (iso) => iso ? new Date(iso).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" }) : "–";
  const fmtZeit = (iso) => new Date(iso).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });

  async function refreshSocial() {
    if (!S.token || !API.social) return;
    const tok = S.token;
    try { const so = await API.social(tok); if (S.token !== tok) return; S.social = so; S.socialFehlt = false; }
    catch (e) { if (e.code === "FEHLT") S.socialFehlt = true; else if (e.code === "SITZUNG") handleErr(e); else console.error(e); }
    let neu = [];
    if (S.social) {
      const prev = S.socPrev || { m: {}, e: new Set() };
      for (const f of S.social.freunde) { const u = unread(f); if (u > (prev.m[f.id] || 0)) neu.push({ typ: "msg", p: f, n: u }); }
      for (const x of S.social.eingang) if (!prev.e.has(x.id)) neu.push({ typ: "req", p: x });
      S.socPrev = { m: Object.fromEntries(S.social.freunde.map(f => [f.id, unread(f)])), e: new Set(S.social.eingang.map(x => x.id)) };
      // Im offenen Chat mit genau dieser Person braucht es keine Meldung
      neu = neu.filter(x => !(x.typ === "msg" && location.hash === "#/chat/" + x.p.id));
      if (neu.length) showNotif(neu);
    }
    updateSocBadge(neu.length > 0);
  }
  // Alle 15 Sekunden nachschauen (auch während eines Chats) und sofort, wenn man zur Seite zurückkehrt
  setInterval(() => { if (S.token && S.account && document.visibilityState === "visible") refreshSocial(); }, 15000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.token && S.account) refreshSocial(); });

  const fehltHinweis = () => `<div class="note-info"><b>Freunde & Chat werden gerade eingerichtet.</b> Die Datenbank für diese Funktion ist noch nicht aktiviert – bald geht's los.</div>`;
  const personAv = (p) => `<span class="av">${esc(p.avatar || "🎓")}</span>`;

  async function viewFreunde() {
    const fid = curF();
    if (!S.social) {
      page(fid, `<section class="hero small"><h1>👥 Freunde & Chat</h1></section><div class="empty">Lädt …</div>`, "narrow");
      await refreshSocial();
      if (location.hash !== "#/freunde") return;
    }
    if (!S.accounts) { try { S.accounts = await API.listAccounts(); } catch (e) { S.accounts = []; } }
    const so = S.social || { freunde: [], eingang: [], ausgang: [] };
    const bekannt = new Set([S.account.id, ...so.freunde.map(x => x.id), ...so.eingang.map(x => x.id), ...so.ausgang.map(x => x.id)]);
    const andere = (S.accounts || []).filter(a => !bekannt.has(a.id));
    const sec = (titel, n, inner) => `<section class="soc-sec"><h2>${titel} <span class="count">${n}</span></h2>${inner}</section>`;
    page(fid, `${crumbs(fid, [{ t: "Freunde & Chat" }])}
      <section class="hero small"><h1>👥 Freunde & Chat</h1>
        <p class="lead">Schickt euch Freundschaftsanfragen. Freunde können miteinander chatten und sehen auf dem Profil, was die anderen schon geschafft haben.</p>
        <div class="row wrapline"><a class="btn ghost" href="#/profil">👤 Mein Profil ansehen</a></div></section>
      ${S.socialFehlt ? fehltHinweis() : `
      ${so.eingang.length ? sec("📬 Anfragen an dich", so.eingang.length, `<div class="soc-list">${so.eingang.map(p => `
        <div class="person">${personAv(p)}<span class="who-txt"><b>${esc(p.name)}</b><small>möchte mit dir befreundet sein · ${fmtTag(p.seit)}</small></span>
          <span class="acts"><button class="btn primary small" data-act="fr" data-a="annehmen" data-id="${p.id}">✓ Annehmen</button><button class="btn ghost small" data-act="fr" data-a="ablehnen" data-id="${p.id}">Ablehnen</button></span></div>`).join("")}</div>`) : ""}
      ${sec("💬 Deine Freunde", so.freunde.length, so.freunde.length ? `<div class="soc-list">${so.freunde.slice().sort((x, y) => (+y.ungelesen || 0) - (+x.ungelesen || 0)).map(p => `
        <div class="person ${+p.ungelesen ? "unread" : ""}"><a class="who-link" href="#/profil/${p.id}">${personAv(p)}<span class="who-txt"><b>${esc(p.name)}</b><small>${+p.ungelesen ? `<span class="pill new">💬 ${p.ungelesen} neu</span> ` : ""}${p.letzte ? "Letzte Nachricht " + fmtDate(p.letzte) : "Befreundet seit " + fmtTag(p.seit)}</small></span></a>
          <span class="acts"><a class="btn primary small" href="#/chat/${p.id}">💬 Chat</a><a class="btn ghost small" href="#/profil/${p.id}">👤 Profil</a></span></div>`).join("")}</div>`
        : `<div class="empty">Noch keine Freunde. Schick unten eine Anfrage an deine Mitstudierenden!</div>`)}
      ${so.ausgang.length ? sec("⏳ Gesendete Anfragen", so.ausgang.length, `<div class="soc-list">${so.ausgang.map(p => `
        <div class="person">${personAv(p)}<span class="who-txt"><b>${esc(p.name)}</b><small>Anfrage gesendet · wartet auf Antwort</small></span>
          <span class="acts"><button class="btn ghost small" data-act="fr" data-a="entfernen" data-id="${p.id}">Zurückziehen</button></span></div>`).join("")}</div>`) : ""}
      ${sec("🔎 Mitstudierende finden", andere.length, andere.length ? `
        ${andere.length > 6 ? `<input class="inp soc-search" id="socSearch" type="search" placeholder="Name suchen …" autocomplete="off">` : ""}
        <div class="soc-list" id="findList">${andere.map(p => `
        <div class="person" data-name="${esc(p.name.toLowerCase())}">${personAv(p)}<span class="who-txt"><b>${esc(p.name)}</b></span>
          <span class="acts"><button class="btn small" data-act="fr" data-a="anfragen" data-id="${p.id}">➕ Anfrage senden</button></span></div>`).join("")}</div>`
        : `<div class="empty">Alle Accounts sind schon in deiner Liste.</div>`)}`}`, "narrow");
  }

  async function friendAction(id, aktion) {
    const p = [...(S.social ? [...S.social.freunde, ...S.social.eingang, ...S.social.ausgang] : []), ...(S.accounts || [])].find(x => x.id === id) || { name: "" };
    if (aktion === "entfernen" && S.social && S.social.freunde.some(x => x.id === id) &&
      !(await ask(`Freundschaft mit <b>${esc(p.name)}</b> beenden? Ihr könnt dann nicht mehr chatten und seht eure Profile nicht mehr.`, "Beenden", true))) return;
    try {
      S.social = await API.friend(S.token, id, aktion);
      toast({ anfragen: "Anfrage an " + p.name + " gesendet ✓", annehmen: "Ihr seid jetzt befreundet 🎉", ablehnen: "Anfrage abgelehnt", entfernen: "Erledigt" }[aktion]);
      render();
    } catch (e) { handleErr(e, e.code === "ZU_VIELE_ANFRAGEN" ? "Du hast zu viele offene Anfragen." : "Hat nicht geklappt."); }
  }

  /* ---------- Chat ---------- */
  function stopChat() { if (S.chat) { clearInterval(S.chat.timer); S.chat = null; } }

  async function viewChat(id) {
    const fid = curF();
    if (!S.social) await refreshSocial();
    if (S.socialFehlt) return page(fid, `${crumbs(fid, [{ t: "Freunde & Chat", h: "#/freunde" }, { t: "Chat" }])}${fehltHinweis()}`, "narrow");
    const p = S.social && S.social.freunde.find(x => x.id === id);
    if (!p) return page(fid, `${crumbs(fid, [{ t: "Freunde & Chat", h: "#/freunde" }, { t: "Chat" }])}<div class="empty">Chatten könnt ihr erst, wenn ihr befreundet seid.<br><br><a class="btn" href="#/freunde">Zu den Freunden</a></div>`, "narrow");
    page(fid, `${crumbs(fid, [{ t: "Freunde & Chat", h: "#/freunde" }, { t: p.name }])}
      <div class="chat">
        <div class="chat-head"><a class="row" href="#/profil/${p.id}"><span class="av">${esc(p.avatar)}</span><span><b>${esc(p.name)}</b><br><small class="muted">Profil ansehen ›</small></span></a></div>
        <div class="chat-msgs" id="msgs" aria-live="polite"><div class="chat-empty">Lädt …</div></div>
        <form class="chat-form" id="chatForm" autocomplete="off"><textarea class="inp" name="text" rows="1" maxlength="1000" placeholder="Nachricht schreiben …" enterkeyhint="send" aria-label="Nachricht"></textarea><button class="btn primary" type="submit">Senden</button></form>
      </div>`, "narrow");
    S.chat = { mit: id, msgs: [], last: 0, timer: null };
    await loadChat(true);
    if (S.chat && S.chat.mit === id) S.chat.timer = setInterval(() => { if (document.visibilityState === "visible") loadChat(false); }, 4000);
    const ta = document.querySelector("#chatForm textarea"); if (ta && matchMedia("(min-width: 700px)").matches) ta.focus();
  }

  async function loadChat(first) {
    const c = S.chat; if (!c) return;
    try {
      const neu = await API.chat(S.token, c.mit, c.last);
      if (S.chat !== c) return;
      if (neu.length) { c.msgs = c.msgs.concat(neu); c.last = neu[neu.length - 1].id; }
      if (neu.length || first) drawMsgs();
      if (neu.some(m => !m.mir) && S.social) { const f = S.social.freunde.find(x => x.id === c.mit); if (f) f.ungelesen = 0; if (S.socPrev) S.socPrev.m[c.mit] = 0; updateSocBadge(); }
    } catch (e) {
      if (e.code === "KEINE_FREUNDE") { stopChat(); S.social = null; toast("Ihr seid nicht mehr befreundet.", true); go("#/freunde"); }
      else if (first) handleErr(e, "Chat konnte nicht geladen werden.");
    }
  }

  function drawMsgs() {
    const el = document.getElementById("msgs"); if (!el || !S.chat) return;
    if (!S.chat.msgs.length) { el.innerHTML = `<div class="chat-empty"><p style="font-size:36px;margin:0">👋</p>Noch keine Nachrichten.<br>Schreib die erste!</div>`; return; }
    let tag = "";
    el.innerHTML = S.chat.msgs.map(m => {
      const t = fmtTag(m.at), sep = t !== tag ? `<div class="msg-day">${t}</div>` : ""; tag = t;
      return `${sep}<div class="msg ${m.mir ? "mine" : ""}">${esc(m.text)}<time>${fmtZeit(m.at)}</time></div>`;
    }).join("");
    el.scrollTop = el.scrollHeight;
  }

  async function sendChat(form) {
    const ta = form.text, text = ta.value.trim();
    if (!text || !S.chat) return;
    const btn = form.querySelector("button"); btn.disabled = true;
    try { await API.send(S.token, S.chat.mit, text); ta.value = ""; await loadChat(false); }
    catch (e) { handleErr(e, e.code === "ZU_SCHNELL" ? "Langsam 🙂 – kurz warten und nochmals senden." : "Nachricht nicht gesendet."); }
    btn.disabled = false; ta.focus();
  }

  /* ---------- Profil ---------- */
  function erfolge(st) {
    const sum = (k) => FAECHER.reduce((n, f) => n + (typeof k === "function" ? k(st[f], fach(f)) : st[f][k]), 0);
    const nmg = st.nmg, sp = st.sport;
    return [
      ["📖", "Erstes Lernpaket", sum("read") >= 1],
      ["🏁", "Erstes Kapitel abgeschlossen", sum("kapDone") >= 1],
      ["📚", "25 Lernpakete erledigt", sum("read") >= 25],
      ["⭐", "Alle Sternpakete (NMG)", nmg.sternPk > 0 && nmg.sternRead === nmg.sternPk],
      ["🃏", "50 Karten gewusst", sum((x) => x.cnt.ja) >= 50],
      ["📝", "Erste Probeprüfung", sum((x) => x.exams.length) >= 1],
      ["🎯", "Probeprüfung bestanden", FAECHER.some(f => st[f].exams.some(e => examOk(fach(f), e)))],
      ["🌍", "NMG-Theorie komplett", nmg.read === nmg.pakete],
      ["🏃", "Sport-Theorie komplett", sp.read === sp.pakete]
    ];
  }

  async function viewProfil(id) {
    const fid = curF(), ich = !id || id === S.account.id;
    let acc, prog;
    if (ich) {
      acc = Object.assign({}, S.account); prog = S.prog;
      if (!S.meMeta) { try { S.meMeta = (await API.profile(S.token, S.account.id)).account; } catch (e) { S.meMeta = {}; } }
      Object.assign(acc, { created_at: S.meMeta.created_at });
    } else {
      page(fid, `<div class="empty">Profil wird geladen …</div>`, "narrow");
      try {
        const r = await API.profile(S.token, id);
        acc = r.account; prog = {};
        (r.progress || []).forEach(p => { prog[pkey(p.subject, p.kind, p.item_id)] = p.data; });
      } catch (e) {
        if (e.code === "SITZUNG") return handleErr(e);
        return page(fid, `${crumbs(fid, [{ t: "Freunde & Chat", h: "#/freunde" }, { t: "Profil" }])}${e.code === "FEHLT" ? fehltHinweis() : `<div class="empty">🔒 Profile sehen nur Freunde.<br><br><a class="btn" href="#/freunde">Freundschaftsanfrage senden</a></div>`}`, "narrow");
      }
      if (location.hash !== "#/profil/" + id) return;
    }
    const st = {}; FAECHER.forEach(f => { st[f] = stats(f, prog); });
    const tot = (k) => FAECHER.reduce((n, f) => n + (typeof k === "function" ? k(st[f]) : st[f][k]), 0);
    const freund = !ich && S.social && S.social.freunde.find(x => x.id === id);
    const fachBox = (f) => {
      const F = fach(f), x = st[f];
      const g = (k, i) => prog[pkey(f, k, i)];
      const rparts = RATINGS.map(r => ({ n: x.cnt[r.id], cls: r.cls, label: r.label })).concat([{ n: x.cnt.neu, cls: "r-neu", label: "Neu" }]);
      const bestTxt = !x.exams.length ? "noch keine" : isBestanden(F)
        ? `${x.exams.length}× · bestes Resultat ${Math.round(x.bestPct * 100)} %${x.exams.some(e => examOk(F, e)) ? " · bestanden ✓" : ""}`
        : `${x.exams.length}× · beste Note ${noteFmt(x.best)}`;
      return `<section class="prof-fach f-${f}"><h2>${esc(F.icon)} ${esc(F.name)}</h2>
        <div class="prof-row"><span>📖 Lernpakete</span>${progress(pct(x.read, x.pakete))}<b>${x.read}/${x.pakete}</b></div>
        ${x.sternPk ? `<div class="prof-row"><span>⭐ Sternstoff</span>${progress(pct(x.sternRead, x.sternPk))}<b>${x.sternRead}/${x.sternPk}</b></div>` : ""}
        <div class="prof-row"><span>🃏 Lernkarten</span>${bar(rparts)}<b>${x.cnt.ja} gewusst</b></div>
        <div class="prof-row"><span>📝 Probeprüfungen</span><span class="muted">${bestTxt}</span><span>${x.last ? fmtTag(x.last.ende) : ""}</span></div>
        <h3>Kapitel</h3><div class="kap-chips">${F.kapitel.map(k => {
          const n = (k.pakete || []).filter(p => g("read", p.id)).length, all = (k.pakete || []).length;
          return `<span class="kap-chip ${all && n === all ? "done" : n ? "part" : ""}" title="${n}/${all} Pakete">${all && n === all ? "✓ " : ""}${esc(k.titel)}${n && n < all ? ` · ${n}/${all}` : ""}</span>`;
        }).join("")}</div></section>`;
    };
    page(fid, `${crumbs(fid, ich ? [{ t: "Mein Profil" }] : [{ t: "Freunde & Chat", h: "#/freunde" }, { t: acc.name }])}
      <div class="prof-head"><span class="av">${esc(acc.avatar || "🎓")}</span>
        <div><h1>${esc(acc.name)}</h1><div class="meta">${acc.created_at ? "Dabei seit " + fmtTag(acc.created_at) : ""}${!ich && acc.last_login ? " · zuletzt angemeldet " + fmtTag(acc.last_login) : ""}</div></div>
        <div class="acts">${ich ? `<a class="btn ghost" href="#/konto">⚙️ Profilbild & Code</a><a class="btn ghost" href="#/freunde">👥 Freunde & Chat${socialCount() ? ` <span class="pill">${socialCount()}</span>` : ""}</a>`
          : freund ? `<a class="btn primary" href="#/chat/${id}">💬 Chat</a><button class="btn ghost" data-act="fr" data-a="entfernen" data-id="${id}">Freundschaft beenden</button>` : ""}</div></div>
      <div class="kpis">
        <div class="kpi"><b>${tot("read")}</b><span>Lernpakete erledigt</span></div>
        <div class="kpi"><b>${tot("kapDone")}</b><span>Kapitel abgeschlossen</span></div>
        <div class="kpi"><b>${tot(x => x.cnt.ja)}</b><span>Karten gewusst</span></div>
        <div class="kpi"><b>${tot(x => x.exams.length)}</b><span>Probeprüfungen</span></div>
      </div>
      <h3>Erfolge</h3><div class="erfolge">${erfolge(st).map(([ic, t, on]) => `<div class="erfolg ${on ? "" : "off"}"><span class="e-ic">${ic}</span><span>${esc(t)}</span></div>`).join("")}</div>
      ${FAECHER.map(fachBox).join("")}`, "narrow");
  }

  /* ---------- Eigenes Konto: Profilbild und Emoji-Code ---------- */
  const pinLeer = (msg, bad) => ({ stage: "alt", alt: [], neu: [], wdh: [], msg: msg || "", bad: !!bad, busy: false });
  function viewKonto() {
    const fid = curF(), a = S.account;
    S.pin = pinLeer();
    page(fid, `${crumbs(fid, [{ t: "Mein Profil", h: "#/profil" }, { t: "Profilbild & Code" }])}
      <section class="hero small"><h1>⚙️ Profilbild & Emoji-Code</h1><p class="lead">Hier änderst du dein Profilbild und den Emoji-Code, mit dem du dich anmeldest.</p></section>
      <section class="panel konto-sec"><h2>Profilbild</h2>
        <div class="konto-av"><span class="av" id="kAv">${esc(a.avatar)}</span><span class="muted">Tippe auf ein neues Bild. Es wird sofort gespeichert.</span></div>
        ${AVATAR_GRUPPEN.map(([t, l]) => `<h3>${esc(t)}</h3><div class="avpick big">${l.map(x =>
          `<button type="button" class="${x === a.avatar ? "on" : ""}" data-act="myav" data-a="${x}" aria-label="Profilbild ${x}">${x}</button>`).join("")}</div>`).join("")}
      </section>
      <section class="panel konto-sec"><h2>Emoji-Code ändern</h2>
        <p class="muted small">Zur Sicherheit brauchst du deinen bisherigen Code. Nach der Änderung werden deine anderen Geräte abgemeldet.</p>
        <div id="pinBox">${pinBoxHtml()}</div></section>`, "narrow");
  }
  function pinBoxHtml() {
    const P = S.pin, cur = P[P.stage];
    const titel = { alt: "1 · Gib deinen bisherigen Code ein", neu: "2 · Wähle deinen neuen Code", wdh: "3 · Wiederhole den neuen Code" }[P.stage];
    return `<p class="pin-step"><b>${titel}</b></p>
      <div class="slots">${Array.from({ length: CODE_LEN }, (_, i) => `<span class="slot ${cur[i] != null ? "full" : ""}">${cur[i] != null ? EM[cur[i]] : ""}</span>`).join("")}</div>
      <div class="keypad">${EM.map((e, i) => `<button class="key" data-act="pinkey" data-i="${i}" aria-label="Emoji ${i + 1}" ${P.busy ? "disabled" : ""}>${e}</button>`).join("")}</div>
      <div class="row center"><button class="btn ghost small" data-act="pindel">⌫ Löschen</button>${P.stage !== "alt" ? `<button class="btn ghost small" data-act="pinreset">Von vorne</button>` : ""}</div>
      ${P.msg ? `<p class="${P.bad ? "err" : "okline"}">${esc(P.msg)}</p>` : ""}`;
  }
  function drawPin() { const b = document.getElementById("pinBox"); if (b) b.innerHTML = pinBoxHtml(); }
  async function pinKey(i) {
    const P = S.pin; if (!P || P.busy) return;
    const cur = P[P.stage]; if (cur.length >= CODE_LEN) return;
    cur.push(i); P.msg = ""; P.bad = false;
    if (cur.length < CODE_LEN) return drawPin();
    if (P.stage === "alt") P.stage = "neu";
    else if (P.stage === "neu") {
      if (P.neu.join("-") === P.alt.join("-")) { P.msg = "Der neue Code ist gleich wie der bisherige. Wähle einen anderen."; P.bad = true; P.neu = []; }
      else P.stage = "wdh";
    } else if (P.wdh.join("-") !== P.neu.join("-")) {
      P.msg = "Die Wiederholung stimmt nicht überein. Wähle den neuen Code nochmals."; P.bad = true; P.neu = []; P.wdh = []; P.stage = "neu";
    } else {
      P.busy = true; drawPin();
      try {
        const r = await API.updateMe(S.token, { altPin: P.alt.join("-"), neuPin: P.neu.join("-") });
        if (r && r.error) S.pin = pinLeer(r.error === "GESPERRT" ? "Zu viele Fehlversuche. Warte zwei Minuten und versuche es dann nochmals." : "Der bisherige Code stimmt nicht. Versuche es nochmals.", true);
        else { S.pin = pinLeer("Gespeichert ✓ Dein neuer Code: " + P.neu.map(x => EM[x]).join(" ") + ". Präge ihn dir gut ein!"); toast("Emoji-Code geändert ✓"); }
      } catch (e) { S.pin = pinLeer(); handleErr(e, e.code === "FEHLT" ? "Diese Funktion ist noch nicht aktiviert." : "Der Code konnte nicht geändert werden."); }
    }
    drawPin();
  }
  async function setAvatar(x) {
    const alt = S.account.avatar; if (!x || x === alt) return;
    const zeige = (v) => {
      document.querySelectorAll('[data-act="myav"]').forEach(b => b.classList.toggle("on", b.dataset.a === v));
      const k = document.getElementById("kAv"); if (k) k.textContent = v;
      document.querySelectorAll(".avatar-btn .av").forEach(e => { e.textContent = v; });
    };
    S.account.avatar = x; zeige(x);
    try { await API.updateMe(S.token, { avatar: x }); S.accounts = null; toast("Profilbild gespeichert ✓"); }
    catch (e) { S.account.avatar = alt; zeige(alt); handleErr(e, e.code === "FEHLT" ? "Diese Funktion ist noch nicht aktiviert." : "Das Profilbild konnte nicht gespeichert werden."); }
  }

  /* ================================================================== */
  /*  ROUTER                                                             */
  /* ================================================================== */
  async function render() {
    clearInterval(tickTimer._i);
    stopChat();
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (parts[0] === "admin") return viewAdmin(true);
    if (!S.token) return viewLogin();
    if (!S.account) {
      try { await loadMe(); } catch (e) { S.token = null; STORE.del("phc-token"); return viewLogin(); }
    }
    const [f, sec, a, b] = parts;
    if (!f) { const p = S.account.prefs.fach; return go(p && fach(p) ? "#/" + p : "#/fach"); }
    if (!S.social && !S.socialLaedt) { S.socialLaedt = true; refreshSocial().finally(() => { S.socialLaedt = false; }); }
    if (f === "fach") return viewFachwahl();
    if (f === "freunde") return viewFreunde();
    if (f === "chat" && sec) return viewChat(sec);
    if (f === "profil") return viewProfil(sec);
    if (f === "konto") return viewKonto();
    if (!fach(f)) return go("#/fach");
    if (S.account.prefs.fach !== f) setFach(f);
    if (!sec) return viewDashboard(f);
    if (sec === "theorie") return a ? (b ? viewPaket(f, a, b) : viewKapitel(f, a)) : viewTheorie(f);
    if (sec === "karten") return a === "lernen" ? viewKartenLernen(f) : a === "quiz" ? viewQuiz(f) : viewKarten(f);
    if (sec === "pruefung") {
      if (a === "laeuft") return viewExamRun(f);
      if (a === "ergebnis" && b) return viewErgebnis(f, b);
      return viewPruefung(f);
    }
    go("#/" + f);
  }

  /* ================================================================== */
  /*  EREIGNISSE                                                         */
  /* ================================================================== */
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]");
    // Menüs schliessen, wenn daneben geklickt
    if (!el || el.dataset.act !== "dd") document.querySelectorAll(".dd.open").forEach(d => { if (!el || !d.contains(el)) d.classList.remove("open"); });
    if (!el) return;
    const act = el.dataset.act, d = el.dataset;
    if (el.tagName === "INPUT") return; // Eingaben über "change"
    switch (act) {
      case "dd": { const dd = el.closest(".dd"); const open = dd.classList.contains("open"); document.querySelectorAll(".dd.open").forEach(x => x.classList.remove("open")); if (!open) dd.classList.add("open"); break; }
      case "nav": go(d.h); break;
      case "logout": logout(); break;
      case "motiv": motivation(d.f); break;
      case "notifx": hideNotif(); break;
      case "notifgo": hideNotif(); go(d.h); break;
      case "theme": setTheme(isDark() ? "light" : "dark"); if (S.token || location.hash.startsWith("#/admin")) render(); else viewLogin(); break;
      case "fr": friendAction(d.id, d.a); break;
      case "myav": setAvatar(d.a); break;
      case "pinkey": pinKey(+d.i); break;
      case "pindel": { const P = S.pin; if (P && !P.busy) { P[P.stage].pop(); P.msg = ""; drawPin(); } break; }
      case "pinreset": S.pin = pinLeer(); drawPin(); break;
      /* Login */
      case "pick": S.loginSel = d.id; S.code = []; viewLogin(); break;
      case "unpick": S.loginSel = null; S.code = []; viewLogin(); break;
      case "key":
        if (S.code.length < CODE_LEN) { S.code.push(+d.i); viewLogin(); if (S.code.length === CODE_LEN) setTimeout(tryLogin, 180); }
        break;
      case "keydel": S.code.pop(); viewLogin(); break;
      /* Fach */
      case "choose": await setFach(d.f); go("#/" + d.f); break;
      case "switch": {
        const parts = location.hash.replace(/^#\/?/, "").split("/");
        const sec = ["theorie", "karten", "pruefung"].includes(parts[1]) ? "/" + parts[1] : "";
        if (parts[1] === "pruefung" && parts[2] === "laeuft") { toast("Erst die Prüfung abgeben."); break; }
        await setFach(d.f); go("#/" + d.f + sec); break;
      }
      /* Theorie */
      case "read": {
        if (getP(d.f, "read", d.k)) { await delP(d.f, "read", d.k); toast("Als ungelesen markiert"); }
        else { await setP(d.f, "read", d.k, { t: new Date().toISOString() }); toast("Kapitel als gelesen markiert ✓"); }
        render(); break;
      }
      /* Karten */
      case "kap": { const w = wahl(d.f); w.set = "eigen"; w.kap.has(d.k) ? w.kap.delete(d.k) : w.kap.add(d.k); render(); break; }
      case "kset": setWaehlen(d.f, d.s); render(); break;
      case "kart": wahl(d.f).art = d.m; render(); break;
      case "kanz": wahl(d.f).anzahl = +d.v; render(); break;
      case "qstart": startQuiz(d.f); break;
      case "qcheck": quizCheck(); break;
      case "qnext": if (S.quiz) { S.quiz.pos++; S.quiz.checked = false; viewQuiz(S.quiz.fid); } break;
      case "qend": if (S.quiz) { S.quiz.ids = S.quiz.ids.slice(0, S.quiz.pos + (S.quiz.checked ? 1 : 0)); S.quiz.pos = S.quiz.ids.length; viewQuiz(S.quiz.fid); } break;
      case "qagain": { const Q = S.quiz; const ids = Q.ids.filter(id => Q.res[id] != null && Q.res[id] < frage(Q.fid, id).punkte); S.quiz = { fid: Q.fid, ids: shuffle(ids), pos: 0, answers: {}, checked: false, res: {} }; render(); break; }
      case "pdone": await setP(d.f, "read", d.p, { t: new Date().toISOString() }); toast("Paket erledigt ✓"); go(d.next); break;
      case "pundo": await delP(d.f, "read", d.p); render(); break;
      case "kapall": { const w = wahl(d.f), F = fach(d.f); w.set = "eigen"; w.kap = w.kap.size === F.kapitel.length ? new Set() : new Set(F.kapitel.map(k => k.id)); render(); break; }
      case "modus": wahl(d.f).modus = d.m; render(); break;
      case "kstart": startKarten(d.f); break;
      case "kreset": if (await ask("Alle Lernkarten-Bewertungen in diesem Fach zurücksetzen?", "Zurücksetzen", true)) { await delP(d.f, "card", null); toast("Zurückgesetzt"); render(); } break;
      case "flip": flipKarte(el.id === "flip"); break;
      case "rate": rateKarte(d.r); break;
      case "kend": if (S.karten) { S.karten.queue = S.karten.queue.slice(0, S.karten.pos); viewKartenEnde(S.karten.fid); } break;
      case "kagain": {
        const K = S.karten; const ids = Object.keys(K.done).filter(id => K.done[id] !== "ja");
        S.karten = { fid: K.fid, queue: shuffle(ids), pos: 0, flipped: false, done: {}, again: {}, total: ids.length };
        render(); break;
      }
      /* Prüfung */
      case "pkap": { const w = pwahl(d.f); w.kap.has(d.k) ? w.kap.delete(d.k) : w.kap.add(d.k); render(); break; }
      case "xstart": startExam(d.f); break;
      case "xsubmit": submitExam(false); break;
      case "xdiscard": if (await ask("Angefangene Prüfung verwerfen?", "Verwerfen", true)) { saveExam(null); render(); } break;
      case "xdel": if (await ask("Dieses Ergebnis löschen?", "Löschen", true)) { await delP(d.f, "exam", d.x); go("#/" + d.f + "/pruefung"); } break;
      case "selbst": {
        const x = getP(d.f, "exam", d.x); if (!x) break;
        x.selbst = x.selbst || {}; x.selbst[d.q] = +d.v; berechne(x);
        await setP(d.f, "exam", d.x, x); const y = window.scrollY; render(); window.scrollTo(0, y); break;
      }
      /* Admin */
      case "alogout": await API.admin.logout(); S.admin = { code: [], editId: null, list: null, prog: null, showCodes: {} }; go("#/admin"); break;
      case "apickav": S.admin.avatar = d.a; keepAdminName(); viewAdmin(); break;
      case "arand": S.admin.code = randCode(); keepAdminName(); viewAdmin(); break;
      case "aclear": S.admin.code = []; keepAdminName(); viewAdmin(); break;
      case "akey": if (S.admin.code.length < CODE_LEN) S.admin.code.push(+d.i); keepAdminName(); viewAdmin(); break;
      case "ashow": S.admin.showCodes[d.id] = true; viewAdmin(); break;
      case "acopy": {
        const a = S.admin.list.find(x => x.id === d.id);
        const url = location.href.split("#")[0].replace(/[?&]demo=1/, "");
        copyText(`PH-Coach – Prüfungsvorbereitung\n${url}\n\nAccount: ${a.name}\nEmoji-Code: ${pinToEmoji(a.pin)}`);
        break;
      }
      case "aedit": { const a = S.admin.list.find(x => x.id === d.id); S.admin.editId = a.id; S.admin.edit = { name: a.name, avatar: a.avatar, code: a.pin.split("-").map(Number) }; viewAdmin(); break; }
      case "ecancel": S.admin.editId = null; viewAdmin(); break;
      case "eav": keepEditName(); S.admin.edit.avatar = d.a; viewAdmin(); break;
      case "erand": keepEditName(); S.admin.edit.code = randCode(); viewAdmin(); break;
      case "eclear": keepEditName(); S.admin.edit.code = []; viewAdmin(); break;
      case "ekey": keepEditName(); if (S.admin.edit.code.length < CODE_LEN) S.admin.edit.code.push(+d.i); viewAdmin(); break;
      case "areset": if (await ask("Gesamten Fortschritt dieses Accounts löschen (gelesene Kapitel, Lernkarten, Prüfungen)?", "Zurücksetzen", true)) { try { await API.admin.resetProgress(d.id); toast("Fortschritt gelöscht"); } catch (er) { handleErr(er); } viewAdmin(true); } break;
      case "adel": {
        const a = S.admin.list.find(x => x.id === d.id);
        if (await ask(`Account <b>${esc(a.name)}</b> mit allem Fortschritt endgültig löschen? Das lässt sich nicht rückgängig machen.`, "Endgültig löschen", true)) {
          try { await API.admin.remove(d.id); S.admin.editId = null; toast("Account gelöscht"); } catch (er) { handleErr(er); }
          viewAdmin(true);
        }
        break;
      }
    }
  });

  function keepAdminName() { const i = document.querySelector('#newAcc [name="name"]'); if (i) S.admin.name = i.value; }
  function keepEditName() { const i = document.querySelector('#editAcc [name="name"]'); if (i) S.admin.edit.name = i.value; }

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.matches("[data-q]")) onExamInput(el);
    if (el.dataset.act === "pzeit") { pwahl(el.dataset.f).zeit = el.checked; render(); }
    if (el.dataset.act === "theostern") { theoStern[el.dataset.f] = el.checked; render(); }
    if (el.dataset.act === "kstern") { const w = wahl(el.dataset.f); w.stern = el.checked; w.set = "eigen"; render(); }
  });
  document.addEventListener("input", (e) => {
    if (e.target.matches("input[data-q], textarea[data-q]")) onExamInput(e.target);
    if (e.target.id === "socSearch") { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll("#findList .person").forEach(p => { p.hidden = !!q && !p.dataset.name.includes(q); }); }
    if (e.target.matches("#chatForm textarea")) { e.target.style.height = "auto"; e.target.style.height = Math.min(140, e.target.scrollHeight) + "px"; }
  });

  document.addEventListener("submit", async (e) => {
    const f = e.target; e.preventDefault();
    if (f.id === "chatForm") { sendChat(f); return; }
    if (f.id === "adminForm") {
      const err = document.getElementById("aerr");
      try { await API.admin.login(f.email.value.trim(), f.pw.value); viewAdmin(true); }
      catch (er) { if (err) err.textContent = er.message || "Anmelden fehlgeschlagen."; }
    }
    if (f.id === "newAcc") {
      const name = f.name.value.trim(); if (!name || S.admin.code.length !== CODE_LEN) return;
      try {
        await API.admin.create({ name, avatar: S.admin.avatar, pin: S.admin.code.join("-") });
        toast("Account «" + name + "» erstellt ✓");
        S.admin.code = randCode(); S.admin.name = ""; S.accounts = null; viewAdmin(true);
      } catch (er) { handleErr(er, "Erstellen fehlgeschlagen."); }
    }
    if (f.id === "editAcc") {
      const ed = S.admin.edit; ed.name = f.name.value.trim();
      if (!ed.name || ed.code.length !== CODE_LEN) return;
      try {
        await API.admin.update(f.dataset.id, { name: ed.name, avatar: ed.avatar, pin: ed.code.join("-") });
        S.admin.editId = null; S.admin.showCodes[f.dataset.id] = true; S.accounts = null; toast("Gespeichert ✓"); viewAdmin(true);
      } catch (er) { handleErr(er, "Speichern fehlgeschlagen."); }
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("#chatForm textarea") && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendChat(e.target.form); return; }
    if (e.target.matches("input, textarea")) return;
    const parts = location.hash.split("/");
    if (parts[2] === "karten" && parts[3] === "lernen" && S.karten) {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); flipKarte(false); }
      const r = RATINGS.find(x => x.key === e.key); if (r && S.karten.flipped) rateKarte(r.id);
    }
    if (parts[3] === "quiz" && S.quiz && e.key === "Enter") { e.preventDefault(); S.quiz.checked ? document.querySelector('[data-act="qnext"]').click() : quizCheck(); }
    if (!S.token && S.loginSel) {
      if (e.key === "Backspace") { S.code.pop(); viewLogin(); }
    }
    if (e.key === "Escape") document.querySelectorAll(".dd.open").forEach(d => d.classList.remove("open"));
  });

  window.addEventListener("hashchange", render);
  render();
})();

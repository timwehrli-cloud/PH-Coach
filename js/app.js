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
  function stats(fid) {
    const F = fach(fid);
    const read = F.kapitel.filter(k => getP(fid, "read", k.id)).length;
    const cnt = { ja: 0, teils: 0, nein: 0, blank: 0, neu: 0 };
    F.karten.forEach(c => { const p = getP(fid, "card", c.id); cnt[p ? p.r : "neu"]++; });
    const exams = listP(fid, "exam").map(x => x.data).filter(d => d && d.note).sort((a, b) => (b.ende || "").localeCompare(a.ende || ""));
    const best = exams.reduce((m, d) => Math.max(m, d.note), 0);
    return { read, kapitel: F.kapitel.length, cnt, karten: F.karten.length, exams, best, last: exams[0] };
  }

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
        ${F ? `<div class="dd" data-dd>
          <button class="chip-btn" data-act="dd" aria-haspopup="true"><span class="dot"></span>${esc(F.icon)} ${esc(F.name)} <span class="caret">▾</span></button>
          <div class="dd-menu" role="menu"><div class="dd-title">Fach wechseln</div>
            ${FAECHER.map(x => `<button role="menuitem" class="dd-item ${x === fid ? "on" : ""}" data-act="switch" data-f="${x}" data-fach="${x}"><span>${esc(fach(x).icon)}</span><span><b>${esc(fach(x).name)}</b><small>${esc(fach(x).lang)}</small></span></button>`).join("")}
          </div></div>` : ""}
        <div class="dd" data-dd>
          <button class="avatar-btn" data-act="dd" aria-haspopup="true" title="${esc(a.name)}"><span class="av">${esc(a.avatar || "🎓")}</span><span class="nm">${esc(a.name || "")}</span></button>
          <div class="dd-menu right" role="menu">
            <div class="dd-title">${esc(a.name || "")}</div>
            <button class="dd-item" data-act="nav" data-h="#/fach"><span>🧭</span><span><b>Fachauswahl</b></span></button>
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
      <a class="admin-link" href="#/admin">Adminbereich</a></main>${demoBadge()}`;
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
    S.token = null; S.account = null; S.prog = {}; S.karten = null; S.accounts = null;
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
        <span class="fach-meta"><span>📖 ${st.read}/${st.kapitel} Kapitel</span><span>🃏 ${st.cnt.ja}/${st.karten} gewusst</span><span>📝 ${st.best ? "Beste Note " + noteFmt(st.best) : "Noch keine Prüfung"}</span></span>
        <span class="go">Los geht's →</span></button>`;
    }).join("");
    page("", `<section class="hero"><h1>Hallo ${esc(S.account.name.split(" ")[0])} ${esc(S.account.avatar)}</h1>
      <p class="lead">Wofür bereitest du dich vor? Du kannst das Fach später oben rechts jederzeit wechseln.</p></section>
      <div class="fach-grid">${cards}</div>`);
  }

  /* ================================================================== */
  /*  ÜBERSICHT EINES FACHS                                              */
  /* ================================================================== */
  function viewDashboard(fid) {
    const F = fach(fid), st = stats(fid);
    const next = F.kapitel.find(k => !getP(fid, "read", k.id));
    const rparts = RATINGS.map(r => ({ n: st.cnt[r.id], cls: r.cls, label: r.label })).concat([{ n: st.cnt.neu, cls: "r-neu", label: "Neu" }]);
    page(fid, `${platzhalterHinweis(F)}
      <section class="hero"><p class="eyebrow">${esc(F.icon)} ${esc(F.lang)}</p><h1>${esc(F.name)}</h1>
        <p class="lead">Lies die Theorie, festige sie mit Lernkarten und teste dich im Prüfungssimulator.</p></section>
      <div class="tiles">
        <a class="tile" href="#/${fid}/theorie">
          <div class="tile-head"><span class="tile-ic">📖</span><span class="step">1</span></div>
          <h2>Theorie lernen</h2><p>Alle Semesterthemen in Kapiteln zum Nachlesen.</p>
          <div class="tile-stat"><b>${st.read}</b> von ${st.kapitel} Kapiteln gelesen</div>${progress(pct(st.read, st.kapitel))}
          <span class="tile-go">${next ? "Weiter: " + esc(next.titel) : "Alles gelesen ✓"} →</span></a>
        <a class="tile" href="#/${fid}/karten">
          <div class="tile-head"><span class="tile-ic">🃏</span><span class="step">2</span></div>
          <h2>Lernkarten</h2><p>Frage, Antwort, Selbsteinschätzung – bis alles sitzt.</p>
          <div class="tile-stat"><b>${st.cnt.ja}</b> von ${st.karten} Karten gewusst</div>${bar(rparts)}
          <span class="tile-go">Karten üben →</span></a>
        <a class="tile" href="#/${fid}/pruefung">
          <div class="tile-head"><span class="tile-ic">📝</span><span class="step">3</span></div>
          <h2>Prüfungssimulator</h2><p>Prüfungsähnliche Fragen mit Zeitlimit und Note.</p>
          <div class="tile-stat">${st.last ? `Letzte Note <b>${noteFmt(st.last.note)}</b> · Beste <b>${noteFmt(st.best)}</b>` : "Noch keine Prüfung geschrieben"}</div>
          ${st.exams.length ? sparkline(st.exams.slice(0, 8).reverse().map(e => e.note)) : progress(0)}
          <span class="tile-go">Prüfung starten →</span></a>
      </div>`);
  }

  function sparkline(notes) {
    if (notes.length < 2) return progress(pct(notes[0] - 1, 5));
    const w = 200, h = 34, xs = (i) => 4 + i * (w - 8) / (notes.length - 1), ys = (n) => h - 4 - (n - 1) / 5 * (h - 8);
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${ys(4)}" y2="${ys(4)}" class="spark-4"/><polyline points="${notes.map((n, i) => xs(i) + "," + ys(n)).join(" ")}"/>${notes.map((n, i) => `<circle cx="${xs(i)}" cy="${ys(n)}" r="3"/>`).join("")}</svg>`;
  }

  /* ================================================================== */
  /*  THEORIE                                                            */
  /* ================================================================== */
  function viewTheorie(fid) {
    const F = fach(fid), st = stats(fid);
    page(fid, `${crumbs(fid, [{ t: "Theorie lernen" }])}
      <section class="hero small"><h1>📖 Theorie lernen</h1><p class="lead">${st.read} von ${st.kapitel} Kapiteln gelesen</p>${progress(pct(st.read, st.kapitel))}</section>
      ${platzhalterHinweis(F)}
      <ol class="chapters">${F.kapitel.map((k, i) => {
        const r = getP(fid, "read", k.id);
        return `<li><a class="chapter ${r ? "done" : ""}" href="#/${fid}/theorie/${k.id}">
          <span class="ch-nr">${i + 1}</span>
          <span class="ch-body"><b>${esc(k.titel)}</b><small>${esc(k.kurz || "")}</small></span>
          <span class="ch-state">${r ? "✓ Gelesen" : "Offen"}</span></a></li>`;
      }).join("")}</ol>`);
  }

  function viewKapitel(fid, kid) {
    const F = fach(fid), idx = F.kapitel.findIndex(k => k.id === kid);
    if (idx < 0) return go("#/" + fid + "/theorie");
    const k = F.kapitel[idx], prev = F.kapitel[idx - 1], next = F.kapitel[idx + 1];
    const read = getP(fid, "read", k.id);
    page(fid, `${crumbs(fid, [{ t: "Theorie lernen", h: "#/" + fid + "/theorie" }, { t: "Kapitel " + (idx + 1) }])}
      <div class="reader">
        <aside class="toc"><div class="toc-title">Kapitel</div>${F.kapitel.map((c, i) => `
          <a href="#/${fid}/theorie/${c.id}" class="${c.id === kid ? "on" : ""} ${getP(fid, "read", c.id) ? "done" : ""}"><span>${i + 1}</span>${esc(c.titel)}</a>`).join("")}</aside>
        <article class="article">
          <p class="eyebrow">Kapitel ${idx + 1} von ${F.kapitel.length}</p>
          <h1>${esc(k.titel)}</h1>
          ${k.kurz ? `<p class="lead">${esc(k.kurz)}</p>` : ""}
          ${(k.abschnitte || []).map(a => `<section class="abschnitt">
            ${a.titel ? `<h2>${esc(a.titel)}</h2>` : ""}<div class="prose">${a.html || ""}</div>
            ${bild(a.bild)}
            ${a.merke ? `<div class="merke"><b>Merke</b><p>${esc(a.merke)}</p></div>` : ""}</section>`).join("")}
          <div class="read-box ${read ? "is-read" : ""}">
            <div><b>${read ? "Als gelesen markiert ✓" : "Fertig mit dem Kapitel?"}</b><small>${read ? "Gespeichert am " + fmtDate(read.t) : "Markiere es, damit du den Überblick behältst."}</small></div>
            <button class="btn ${read ? "ghost" : "primary"}" data-act="read" data-f="${fid}" data-k="${k.id}">${read ? "Wieder als ungelesen" : "✓ Als gelesen markieren"}</button>
          </div>
          <div class="pager">
            ${prev ? `<a class="btn ghost" href="#/${fid}/theorie/${prev.id}">‹ ${esc(prev.titel)}</a>` : "<span></span>"}
            ${next ? `<a class="btn ghost" href="#/${fid}/theorie/${next.id}">${esc(next.titel)} ›</a>` : `<a class="btn ghost" href="#/${fid}/karten">Zu den Lernkarten ›</a>`}
          </div>
        </article></div>`, "wide");
  }

  /* ================================================================== */
  /*  LERNKARTEN                                                         */
  /* ================================================================== */
  const kartenWahl = {}; // pro Fach: { kap: Set, modus }
  function wahl(fid) {
    if (!kartenWahl[fid]) kartenWahl[fid] = { kap: new Set(fach(fid).kapitel.map(k => k.id)), modus: "alle" };
    return kartenWahl[fid];
  }
  function kartenAuswahl(fid) {
    const F = fach(fid), w = wahl(fid);
    return F.karten.filter(c => w.kap.has(c.kapitel)).filter(c => {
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

  function viewKarten(fid) {
    const F = fach(fid), st = stats(fid), w = wahl(fid);
    const auswahl = kartenAuswahl(fid);
    const box = (lbl, n, cls) => `<div class="statbox ${cls}"><b>${n}</b><span>${lbl}</span></div>`;
    page(fid, `${crumbs(fid, [{ t: "Lernkarten" }])}
      <section class="hero small"><h1>🃏 Lernkarten</h1><p class="lead">Lies die Frage, überlege dir die Antwort, dreh die Karte um – und schätze dich ehrlich ein.</p></section>
      ${platzhalterHinweis(F)}
      <div class="statboxes">${RATINGS.map(r => box(r.label, st.cnt[r.id], r.cls)).join("")}${box("Neu", st.cnt.neu, "r-neu")}</div>
      <div class="panel">
        <h3>Kapitel</h3>
        <div class="chips">${F.kapitel.map((k, i) => `<button class="chip ${w.kap.has(k.id) ? "on" : ""}" data-act="kap" data-f="${fid}" data-k="${k.id}">${i + 1} · ${esc(k.titel)}</button>`).join("")}
          <button class="chip link" data-act="kapall" data-f="${fid}">${w.kap.size === F.kapitel.length ? "Keine" : "Alle"}</button></div>
        <h3>Welche Karten?</h3>
        <div class="seg">${[["alle", "Alle Karten"], ["schwach", "Was noch nicht sitzt"], ["neu", "Nur neue"]].map(([id, l]) =>
          `<button class="${w.modus === id ? "on" : ""}" data-act="modus" data-f="${fid}" data-m="${id}">${l}</button>`).join("")}</div>
        <div class="row between wrapline start-row">
          <span class="muted">${auswahl.length} Karte${auswahl.length === 1 ? "" : "n"} ausgewählt</span>
          <button class="btn primary big" data-act="kstart" data-f="${fid}" ${auswahl.length ? "" : "disabled"}>Karten lernen →</button>
        </div>
      </div>
      <div class="row end"><button class="btn ghost small" data-act="kreset" data-f="${fid}">Bewertungen zurücksetzen</button></div>`);
  }

  function startKarten(fid) {
    const list = kartenReihenfolge(fid, kartenAuswahl(fid));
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

  function viewPruefung(fid) {
    const F = fach(fid), P = F.pruefung, w = pwahl(fid), st = stats(fid);
    const pool = P.pool.filter(q => w.kap.has(q.kapitel));
    const anz = Math.min(P.anzahl, pool.length);
    const running = loadExam();
    page(fid, `${crumbs(fid, [{ t: "Prüfungssimulator" }])}
      <section class="hero small"><h1>📝 Prüfungssimulator</h1><p class="lead">Fragen wie an der Prüfung – am Schluss bekommst du eine theoretische Note (Skala 1–6).</p></section>
      ${platzhalterHinweis(F)}
      ${running && running.fid === fid && !running.ende ? `<div class="note-run"><b>Du hast eine Prüfung angefangen.</b> <a class="btn primary small" href="#/${fid}/pruefung/laeuft">Weiterschreiben</a> <button class="btn ghost small" data-act="xdiscard">Verwerfen</button></div>` : ""}
      <div class="panel">
        <div class="exam-facts"><div><b>${anz}</b><span>Fragen</span></div><div><b>${w.zeit ? P.minuten + " Min." : "–"}</b><span>Zeit</span></div><div><b>${pool.length}</b><span>Fragen im Pool</span></div></div>
        <h3>Prüfungsstoff</h3>
        <div class="chips">${F.kapitel.map((k, i) => `<button class="chip ${w.kap.has(k.id) ? "on" : ""}" data-act="pkap" data-f="${fid}" data-k="${k.id}">${i + 1} · ${esc(k.titel)}</button>`).join("")}</div>
        <label class="switch"><input type="checkbox" data-act="pzeit" data-f="${fid}" ${w.zeit ? "checked" : ""}><span></span>Mit Zeitlimit (${P.minuten} Minuten)</label>
        <div class="row between wrapline start-row"><span class="muted">Offene Fragen bewertest du nach der Abgabe selbst anhand der Musterlösung.</span>
          <button class="btn primary big" data-act="xstart" data-f="${fid}" ${anz ? "" : "disabled"}>Prüfung starten →</button></div>
      </div>
      <h2 class="sec">Bisherige Prüfungen</h2>
      ${st.exams.length ? `<div class="history">${st.exams.map(e => `<a class="hist" href="#/${fid}/pruefung/ergebnis/${e.id}">
        <span class="hist-note ${e.note >= 4 ? "ok" : "low"}">${noteFmt(e.note)}</span>
        <span><b>${fmtDate(e.ende)}</b><small>${e.punkte} / ${e.max} Punkte · ${e.fragen.length} Fragen${e.offen ? " · Selbsteinschätzung offen" : ""}</small></span><span class="go">Ansehen ›</span></a>`).join("")}</div>`
      : `<div class="empty">Noch keine Prüfung geschrieben.</div>`}`);
  }

  function startExam(fid) {
    const F = fach(fid), P = F.pruefung, w = pwahl(fid);
    const byKap = {};
    P.pool.filter(q => w.kap.has(q.kapitel)).forEach(q => { (byKap[q.kapitel] = byKap[q.kapitel] || []).push(q); });
    Object.keys(byKap).forEach(k => { byKap[k] = shuffle(byKap[k]); });
    const pick = [], order = F.kapitel.map(k => k.id).filter(k => byKap[k]);
    const anz = Math.min(P.anzahl, order.reduce((s, k) => s + byKap[k].length, 0));
    // reihum aus jedem Kapitel eine Frage, damit der ganze Stoff vorkommt
    while (pick.length < anz) {
      for (const k of shuffle(order)) { if (pick.length < anz && byKap[k].length) pick.push(byKap[k].pop()); }
    }
    const kapIdx = (q) => order.indexOf(q.kapitel);
    pick.sort((a, b) => kapIdx(a) - kapIdx(b));
    const x = { id: "e" + Date.now(), fid, fragen: pick.map(q => q.id), antworten: {}, start: new Date().toISOString(),
      bis: w.zeit ? Date.now() + P.minuten * 60000 : null, minuten: w.zeit ? P.minuten : null };
    saveExam(x);
    go("#/" + fid + "/pruefung/laeuft");
  }

  function qInput(q, a, nr, readonly) {
    const dis = readonly ? "disabled" : "";
    if (q.typ === "einfach") return `<div class="opts">${q.optionen.map((o, i) =>
      `<label class="opt"><input type="radio" name="q${nr}" data-q="${q.id}" data-t="einfach" value="${i}" ${a === i ? "checked" : ""} ${dis}><span>${esc(o)}</span></label>`).join("")}</div>`;
    if (q.typ === "mehrfach") return `<p class="hint">Mehrere Antworten möglich.</p><div class="opts">${q.optionen.map((o, i) =>
      `<label class="opt"><input type="checkbox" data-q="${q.id}" data-t="mehrfach" value="${i}" ${(a || []).includes(i) ? "checked" : ""} ${dis}><span>${esc(o)}</span></label>`).join("")}</div>`;
    if (q.typ === "richtigfalsch") return `<table class="rf"><thead><tr><th></th><th>richtig</th><th>falsch</th></tr></thead><tbody>${q.aussagen.map((s, i) =>
      `<tr><td>${esc(s.text)}</td>${[true, false].map(v => `<td><input type="radio" name="q${nr}-${i}" data-q="${q.id}" data-t="rf" data-i="${i}" value="${v}" ${a && a[i] === v ? "checked" : ""} ${dis} aria-label="${v ? "richtig" : "falsch"}"></td>`).join("")}</tr>`).join("")}</tbody></table>`;
    if (q.typ === "luecke") return `<input class="inp" type="text" data-q="${q.id}" data-t="luecke" value="${esc(a || "")}" placeholder="Antwort eintragen" autocomplete="off" ${dis}>`;
    if (q.typ === "offen") return `<textarea class="inp" rows="4" data-q="${q.id}" data-t="offen" placeholder="Deine Antwort …" ${dis}>${esc(a || "")}</textarea>`;
    return "";
  }
  const answered = (q, a) => a != null && (Array.isArray(a) ? a.length > 0 : typeof a === "object" ? Object.keys(a).length > 0 : String(a).trim() !== "");
  const typName = { einfach: "Eine Antwort", mehrfach: "Mehrere Antworten", richtigfalsch: "Richtig / falsch", luecke: "Lückentext", offen: "Offene Frage" };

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

  function onExamInput(el) {
    const x = loadExam(); if (!x) return;
    const id = el.dataset.q, t = el.dataset.t;
    if (t === "einfach") x.antworten[id] = +el.value;
    else if (t === "mehrfach") x.antworten[id] = Array.from(document.querySelectorAll(`input[data-q="${id}"]:checked`)).map(i => +i.value);
    else if (t === "rf") { const a = x.antworten[id] || {}; a[el.dataset.i] = el.value === "true"; x.antworten[id] = a; }
    else x.antworten[id] = el.value;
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
    return "";
  }
  function zeigeLoesung(q) {
    if (q.typ === "einfach") return esc(q.optionen[q.loesung]);
    if (q.typ === "mehrfach") return q.loesung.map(i => esc(q.optionen[i])).join(", ");
    if (q.typ === "luecke") return q.loesung.map(esc).join(" / ");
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
        <div class="grade ${x.note >= 4 ? "ok" : "low"}"><span class="grade-lbl">${fertig ? "Note" : "Vorläufige Note"}</span><b id="gnote">${noteFmt(x.note)}</b><small>gerundet: ${noteHalb(x.note)}</small></div>
        <div class="result-txt">
          <h1>${fertig ? (x.note >= 5 ? "Stark! 🎉" : x.note >= 4 ? "Bestanden 👍" : "Da geht noch was 💪") : "Fast fertig"}</h1>
          <p class="lead"><b id="gpunkte">${x.punkte}</b> von ${x.max} Punkten · ${qs.length} Fragen · ${fmtDate(x.ende)}</p>
          ${!fertig ? `<p class="warnline">Bewerte unten noch <b>${x.offen}</b> offene Frage${x.offen === 1 ? "" : "n"} selbst – erst dann steht die Note fest.</p>` : ""}
          <p class="muted small">Theoretische Note nach linearer Skala: Note = 1 + 5 × Punkte / Maximum.</p>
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
            <div class="ans muster"><small>Musterlösung</small><p>${esc(q.muster || "")}</p></div></div>
          <div class="selfrate"><span>Wie viele Punkte gibst du dir?</span>${steps.map(s =>
            `<button class="pt ${v === s ? "on" : ""}" data-act="selbst" data-f="${fid}" data-x="${x.id}" data-q="${q.id}" data-v="${s}">${String(s).replace(".", ",")}</button>`).join("")}</div></div>`;
      }).join("") : ""}
      <h2 class="sec">Alle Fragen</h2>
      <ol class="review">${qs.filter(q => q.typ !== "offen").map(q => {
        const p = x.auto[q.id] || 0, a = x.antworten[q.id];
        const cls = p >= q.punkte ? "ok" : p > 0 ? "mid" : "low";
        let body;
        if (q.typ === "richtigfalsch") body = `<table class="rf small"><tbody>${q.aussagen.map((s, i) => {
          const g = a && a[i]; const ok = g === s.richtig;
          return `<tr><td>${esc(s.text)}</td><td class="${g == null ? "" : ok ? "ok" : "low"}">${g == null ? "–" : g ? "richtig" : "falsch"}</td><td class="muted nowrap">Lösung: ${s.richtig ? "richtig" : "falsch"}</td></tr>`;
        }).join("")}</tbody></table>`;
        else body = `<div class="two"><div class="ans"><small>Deine Antwort</small><p>${zeigeAntwort(q, a)}</p></div><div class="ans muster"><small>Lösung</small><p>${zeigeLoesung(q)}</p></div></div>`;
        return `<li class="qcard rv ${cls}"><div class="qhead"><span class="qnr">Frage ${x.fragen.indexOf(q.id) + 1}</span><span class="qpts ${cls}">${String(p).replace(".", ",")} / ${q.punkte} Pkt.</span></div>
          <p class="qtext">${esc(q.frage)}</p>${body}${q.erklaerung ? `<p class="expl">💡 ${esc(q.erklaerung)}</p>` : ""}</li>`;
      }).join("")}</ol>
      <div class="row center wrapline"><a class="btn primary" href="#/${fid}/pruefung">Neue Prüfung</a><a class="btn ghost" href="#/${fid}">Zur Übersicht</a>
        <button class="btn ghost" data-act="xdel" data-f="${fid}" data-x="${x.id}">Ergebnis löschen</button></div>`, "narrow");
  }

  /* ================================================================== */
  /*  ADMIN                                                              */
  /* ================================================================== */
  const AVATARE = ["🎓", "🧑‍🏫", "👩‍🏫", "👨‍🏫", "🦊", "🐻", "🐼", "🦉", "🐸", "🐙", "🦄", "🐝", "🐯", "🐨", "🌈", "🍀", "🎨", "🎯", "🏀", "🎹", "☕", "🌍", "🏃", "🧠"];
  const randCode = () => Array.from({ length: CODE_LEN }, () => Math.floor(Math.random() * EM.length));

  async function viewAdmin(reload) {
    document.body.dataset.fach = "";
    const shell = (inner) => {
      $app.innerHTML = `<header class="top"><a class="brand" href="#/">${LOGO}<span>PH-Coach</span></a><div class="top-right"><span class="admin-tag">Adminbereich</span></div></header>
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
      const read = rows.filter(r => r.kind === "read").length;
      const ja = rows.filter(r => r.kind === "card" && r.data && r.data.r === "ja").length;
      const ex = rows.filter(r => r.kind === "exam" && r.data && r.data.note);
      const best = ex.reduce((m, r) => Math.max(m, r.data.note), 0);
      return `<div class="aprog"><b>${esc(F.icon)} ${esc(F.name)}</b><span>📖 ${read}/${F.kapitel.length}</span><span>🃏 ${ja}/${F.karten.length}</span><span>📝 ${ex.length ? ex.length + "× · beste " + noteFmt(best) : "–"}</span></div>`;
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
  /*  ROUTER                                                             */
  /* ================================================================== */
  async function render() {
    clearInterval(tickTimer._i);
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (parts[0] === "admin") return viewAdmin(true);
    if (!S.token) return viewLogin();
    if (!S.account) {
      try { await loadMe(); } catch (e) { S.token = null; STORE.del("phc-token"); return viewLogin(); }
    }
    const [f, sec, a, b] = parts;
    if (!f) { const p = S.account.prefs.fach; return go(p && fach(p) ? "#/" + p : "#/fach"); }
    if (f === "fach") return viewFachwahl();
    if (!fach(f)) return go("#/fach");
    if (S.account.prefs.fach !== f) setFach(f);
    if (!sec) return viewDashboard(f);
    if (sec === "theorie") return a ? viewKapitel(f, a) : viewTheorie(f);
    if (sec === "karten") return a === "lernen" ? viewKartenLernen(f) : viewKarten(f);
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
      case "kap": { const w = wahl(d.f); w.kap.has(d.k) ? w.kap.delete(d.k) : w.kap.add(d.k); render(); break; }
      case "kapall": { const w = wahl(d.f), F = fach(d.f); w.kap = w.kap.size === F.kapitel.length ? new Set() : new Set(F.kapitel.map(k => k.id)); render(); break; }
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
  });
  document.addEventListener("input", (e) => { if (e.target.matches("input[data-q], textarea[data-q]")) onExamInput(e.target); });

  document.addEventListener("submit", async (e) => {
    const f = e.target; e.preventDefault();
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
    if (e.target.matches("input, textarea")) return;
    const parts = location.hash.split("/");
    if (parts[2] === "karten" && parts[3] === "lernen" && S.karten) {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); flipKarte(false); }
      const r = RATINGS.find(x => x.key === e.key); if (r && S.karten.flipped) rateKarte(r.id);
    }
    if (!S.token && S.loginSel) {
      if (e.key === "Backspace") { S.code.pop(); viewLogin(); }
    }
    if (e.key === "Escape") document.querySelectorAll(".dd.open").forEach(d => d.classList.remove("open"));
  });

  window.addEventListener("hashchange", render);
  render();
})();

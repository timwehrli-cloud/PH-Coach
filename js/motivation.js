/* =====================================================================
   PH-Coach · Motivationsvideo («Keine Motivation»-Knopf)
   Bildschirmfüllende Animation im Takt der Tonspur motivation/motivation.m4a|ogg.
   Zeitplan: js/motivation-daten.js (erzeugt von werkzeuge/motivation/make.py)
   Aufruf: PHC_MOTIVATION.open({ name, pakete, karten, tage, weiter, onGo })
   ===================================================================== */
(function () {
  "use strict";
  const D = window.PHC_MOTIV;
  const ruhig = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let st = null;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  const easeOutBack = (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function texte(ctx) {
    const name = esc(String(ctx.name || "").split(" ")[0].toUpperCase() || "DU");
    const stat = ctx.pakete > 0 ? `<span class="mv-num" data-n="${ctx.pakete}">0</span><br>LERNPAKET${ctx.pakete === 1 ? "" : "E"}<br>GESCHAFFT` : "DEIN START<br>IST HEUTE.";
    const statsub = ctx.pakete > 0 ? (ctx.karten > 0 ? `UND ${ctx.karten} KARTE${ctx.karten === 1 ? "" : "N"} GEWUSST!` : "UND ES WERDEN MEHR.") : "JEDER PROFI HAT MAL ANGEFANGEN.";
    let tage = "DIE PRÜFUNG<br>KOMMT.";
    if (ctx.tage != null && ctx.tage >= 0) tage = ctx.tage === 0 ? "HEUTE<br>IST PRÜFUNG!" : ctx.tage === 1 ? "MORGEN<br>IST PRÜFUNG." : `NOCH<br>${ctx.tage} TAGE.`;
    return { name, stat, statsub, tage, tagesub: "DU WIRST BEREIT SEIN." };
  }
  const fill = (s, T) => s.replace(/\{(\w+)\}/g, (_, k) => T[k] != null ? T[k] : "");

  function open(ctx) {
    if (!D || st) return;
    const T = texte(ctx || {});
    const el = document.createElement("div");
    el.className = "mv"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Motivationsvideo");
    el.innerHTML = `<canvas class="mv-c"></canvas><div class="mv-glow"></div><div class="mv-rays"></div>
      <div class="mv-center"><div class="mv-stage"><div class="mv-text"></div><div class="mv-sub"></div></div></div>
      <div class="mv-flash"></div><div class="mv-cap" aria-live="polite"></div><div class="mv-bar"><span></span></div>
      <button class="mv-btn mv-mute" aria-label="Ton aus">🔊</button><button class="mv-btn mv-x" aria-label="Schliessen">✕</button>
      <div class="mv-end" hidden><div class="mv-end-in"><div class="mv-end-ic">🔥</div><h2>Jetzt bist du dran${T.name !== "DU" ? ", " + T.name.charAt(0) + T.name.slice(1).toLowerCase() : ""}!</h2>
        <p>${ctx.weiter ? "Nur ein Paket. Nur fünf Minuten." : "Leg los. Du schaffst das."}</p>
        <div class="mv-end-row">${ctx.weiter ? `<button class="mv-go">🔥 Jetzt 5 Minuten lernen</button>` : ""}<button class="mv-again">↻ Nochmals</button><button class="mv-close">Schliessen</button></div></div></div>`;
    document.body.appendChild(el);
    document.documentElement.classList.add("mv-open");
    const audio = new Audio();
    audio.src = audio.canPlayType('audio/mp4; codecs="mp4a.40.2"') ? "motivation/motivation.m4a?v=1" : "motivation/motivation.ogg?v=1";
    audio.preload = "auto";
    st = { el, ctx, T, audio, audioOk: false, t0: performance.now(), raf: 0, P: [], scene: -1, hitIdx: 0, kickIdx: 0,
      lastHit: -9, lastKick: -9, ended: false, c: el.querySelector(".mv-c"), W: 0, H: 0, dpr: 1, lastT: 0 };
    const p = audio.play();
    if (p && p.then) p.then(() => { st && (st.audioOk = true); }).catch(() => { if (st) st.audioOk = false; });
    resize(); window.addEventListener("resize", resize);
    el.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    st.raf = requestAnimationFrame(frame);
    setTimeout(() => el.querySelector(".mv-x").focus(), 50);
  }

  function close() {
    if (!st) return;
    cancelAnimationFrame(st.raf);
    try { st.audio.pause(); st.audio.src = ""; } catch (e) {}
    window.removeEventListener("resize", resize);
    document.removeEventListener("keydown", onKey);
    st.el.remove(); document.documentElement.classList.remove("mv-open");
    st = null;
  }
  function restart() {
    if (!st) return;
    const ctx = st.ctx; close(); open(ctx);
  }
  function onKey(e) { if (e.key === "Escape") close(); }
  function onClick(e) {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("mv-x") || b.classList.contains("mv-close")) close();
    else if (b.classList.contains("mv-again")) restart();
    else if (b.classList.contains("mv-mute")) { st.audio.muted = !st.audio.muted; b.textContent = st.audio.muted ? "🔇" : "🔊"; b.setAttribute("aria-label", st.audio.muted ? "Ton an" : "Ton aus"); }
    else if (b.classList.contains("mv-go")) { const cb = st.ctx.onGo; close(); if (cb) cb(); }
  }

  function resize() {
    if (!st) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    st.dpr = dpr; st.W = window.innerWidth; st.H = window.innerHeight;
    st.c.width = Math.round(st.W * dpr); st.c.height = Math.round(st.H * dpr);
  }

  function zeit() {
    const a = st.audio;
    if (st.audioOk && !a.paused && !a.ended && a.currentTime > 0) return a.currentTime;
    if (st.audioOk && a.ended) return D.ende + (performance.now() - st.t0) / 1000 * 0;
    return (performance.now() - st.t0) / 1000;
  }

  /* ---------------- Partikel ---------------- */
  const FEUER = ["#ff2d1a", "#ff6a00", "#ffb100", "#ffd84d"];
  const KONFETTI = ["#ff2d55", "#ffcc00", "#34c759", "#0a84ff", "#bf5af2", "#ff9f0a", "#ffffff"];
  function ember(H, W, k) { st.P.push({ k: "e", x: rand(0, W), y: H + 10, vx: rand(-25, 25), vy: -rand(60, 180) * k, life: 0, max: rand(1.4, 3.2), s: rand(1, 3), c: pick(FEUER) }); }
  function flame(W, H) { st.P.push({ k: "f", x: rand(-20, W + 20), y: H + rand(0, 30), vx: rand(-30, 30), vy: -rand(140, 360), life: 0, max: rand(0.5, 1.1), s: rand(14, 38), c: pick(FEUER) }); }
  function burst(n, x, y, colors, sp) {
    for (let i = 0; i < n; i++) { const a = rand(0, Math.PI * 2), v = rand(sp * 0.3, sp); st.P.push({ k: "s", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(0.5, 1.2), s: rand(1.5, 3.5), c: pick(colors) }); }
  }
  function confetti(n, W, H) {
    for (let i = 0; i < n; i++) { const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), v = rand(350, 1000);
      st.P.push({ k: "c", x: W / 2 + rand(-60, 60), y: H * 0.62, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(2.5, 4.5), s: rand(6, 12), r: rand(0, 6), vr: rand(-12, 12), c: pick(KONFETTI) }); }
  }

  function zeichnePartikel(dt) {
    const g = st.c.getContext("2d"), dpr = st.dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, st.W, st.H);
    const neu = [];
    for (const p of st.P) {
      p.life += dt; if (p.life > p.max) continue;
      const f = 1 - p.life / p.max;
      if (p.k === "c") { p.vy += 900 * dt; p.vx *= 0.99; p.vy *= 0.99; p.r += p.vr * dt; }
      else if (p.k === "s") { p.vx *= 0.96; p.vy = p.vy * 0.96 + 300 * dt; }
      else if (p.k === "f") { p.vx *= 0.98; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      neu.push(p);
    }
    st.P = neu;
    g.globalCompositeOperation = "lighter";
    for (const p of st.P) {
      if (p.k === "c") continue;
      const f = 1 - p.life / p.max;
      if (p.k === "f") {
        const r = p.s * (0.4 + f);
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        gr.addColorStop(0, p.c); gr.addColorStop(1, "rgba(255,60,0,0)");
        g.globalAlpha = 0.55 * f; g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
      } else {
        g.globalAlpha = f; g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalCompositeOperation = "source-over";
    for (const p of st.P) {
      if (p.k !== "c") continue;
      g.globalAlpha = Math.min(1, (1 - p.life / p.max) * 3);
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
    }
    g.globalAlpha = 1;
  }

  /* ---------------- Ablauf ---------------- */
  function szeneBei(t) {
    let i = -1; D.szenen.forEach((s, k) => { if (t >= s.t) i = k; }); return i;
  }

  function frame() {
    if (!st) return;
    const t = zeit(), dt = clamp(t - st.lastT, 0, 0.05) || 0.016; st.lastT = t;
    const el = st.el, W = st.W, H = st.H;
    const txt = el.querySelector(".mv-text"), sub = el.querySelector(".mv-sub"), stage = el.querySelector(".mv-stage");

    // Szenenwechsel
    const i = szeneBei(t);
    if (i !== st.scene) {
      st.scene = i;
      const s = D.szenen[i];
      el.dataset.typ = s ? s.typ : "";
      txt.innerHTML = s ? fill(s.text, st.T) : ""; sub.innerHTML = s ? fill(s.sub, st.T) : "";
      el.querySelector(".mv-cap").textContent = s ? s.say : "";
      if (s && s.typ === "drop") confetti(ruhig ? 60 : 220, W, H);
    }
    const s = D.szenen[i];

    // Treffer (Boom) und Kicks
    while (st.hitIdx < D.hits.length && D.hits[st.hitIdx] <= t) {
      if (t - D.hits[st.hitIdx] < 0.3) { st.lastHit = D.hits[st.hitIdx]; burst(ruhig ? 15 : 70, W / 2, H / 2, FEUER, Math.max(W, H) * 0.9); }
      st.hitIdx++;
    }
    while (st.kickIdx < D.kicks.length && D.kicks[st.kickIdx] <= t) { st.lastKick = D.kicks[st.kickIdx]; st.kickIdx++; }
    const sh = (ruhig ? 0.15 : 1) * (22 * Math.exp(-(t - st.lastHit) / 0.22) + 5 * Math.exp(-(t - st.lastKick) / 0.1));
    const build = s && s.typ === "build" ? clamp((t - s.t) / s.dur, 0, 1) : 0;
    const shake = sh + (ruhig ? 0 : build * 10);
    el.style.setProperty("--sx", (rand(-1, 1) * shake).toFixed(1) + "px");
    el.style.setProperty("--sy", (rand(-1, 1) * shake).toFixed(1) + "px");
    el.style.setProperty("--flash", (Math.exp(-(t - st.lastHit) / 0.18) * (ruhig ? 0.15 : 0.55)).toFixed(3));
    el.style.setProperty("--kick", Math.exp(-(t - st.lastKick) / 0.16).toFixed(3));

    // Text-Animation
    if (s) {
      const lt = t - s.t, ein = clamp(lt / (s.typ === "intro" ? 0.6 : 0.22), 0, 1), aus = clamp((s.t + s.dur - t) / 0.25, 0, 1);
      let sc = 1, op = 1, blur = 0, rot = 0;
      if (s.typ === "intro") {
        op = ein; sc = 1 + 0.06 * Math.sin(lt * 3);
        const glitch = lt < 1.6 && Math.random() < 0.25;
        txt.classList.toggle("glitch", glitch || (Math.random() < 0.03));
      } else {
        txt.classList.remove("glitch");
        sc = (s.typ === "count" ? 3.2 : 2.6) - ((s.typ === "count" ? 2.2 : 1.6) * easeOutBack(ein));
        op = ein; blur = (1 - ein) * 12;
        sc *= 1 + 0.05 * Math.exp(-(t - st.lastKick) / 0.12);
        if (s.typ === "build") { sc *= 0.9 + 0.45 * build; rot = (ruhig ? 0 : Math.sin(lt * 30) * build * 1.5); }
        if (s.typ === "drop") { sc *= 1 + 0.03 * Math.sin(lt * 6); }
      }
      if (s.typ !== "drop") { sc *= 1 + (1 - aus) * 0.8; op *= aus; }
      stage.style.transform = `scale(${sc.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;
      stage.style.opacity = op.toFixed(3); stage.style.filter = blur > 0.3 ? `blur(${blur.toFixed(1)}px)` : "none";
      const num = txt.querySelector(".mv-num");
      if (num) num.textContent = Math.round(+num.dataset.n * clamp(lt / 1.3, 0, 1));
    }

    // Partikel
    const intensitaet = t < D.beatStart ? 0.5 : (t >= D.drop ? 3 : 1 + build * 2);
    for (let k = 0; k < (ruhig ? 1 : Math.round(intensitaet * 2)); k++) if (Math.random() < 0.7) ember(H, W, intensitaet);
    if (t >= D.drop && t < D.dropEnde + 2 && !ruhig) for (let k = 0; k < 6; k++) flame(W, H);
    if (s && s.typ === "drop" && Math.random() < 0.08) confetti(ruhig ? 2 : 12, W, H);
    zeichnePartikel(dt);

    // Fortschritt und Ende
    el.querySelector(".mv-bar span").style.width = (clamp(t / D.ende, 0, 1) * 100).toFixed(2) + "%";
    if (!st.ended && t >= D.dropEnde + 0.6) { st.ended = true; el.querySelector(".mv-end").hidden = false; }
    st.raf = requestAnimationFrame(frame);
  }

  window.PHC_MOTIVATION = { open, close };
})();

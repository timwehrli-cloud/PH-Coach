/* =====================================================================
   PH-Coach · Verbindung zur Datenbank
   live  → Supabase (pl_*-Funktionen, Admin über Supabase-Login)
   demo  → alles nur in diesem Browser (?demo=1 oder ohne Verbindung)
   ===================================================================== */
(function () {
  const C = window.PHC_CONFIG || {};

  /* Speicher, der auch dort nicht abstürzt, wo localStorage gesperrt ist */
  const mem = {};
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return k in mem ? mem[k] : null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
  };

  const wantDemo = /[?&]demo=1/.test(location.search) || window.PHC_FORCE_DEMO === true;
  const canLive = !!(window.supabase && C.SUPABASE_URL && C.SUPABASE_KEY);
  const mode = (!wantDemo && canLive) ? "live" : "demo";

  /* ------------------------------------------------------------------ */
  /*  LIVE                                                               */
  /* ------------------------------------------------------------------ */
  function liveBackend() {
    const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
      auth: { persistSession: true, storageKey: "phc-admin-auth" }
    });
    async function rpc(name, args) {
      const { data, error } = await sb.rpc(name, args || {});
      if (error) {
        const e = new Error(error.message || "Fehler");
        if (/SITZUNG_UNGUELTIG/.test(error.message || "")) e.code = "SITZUNG";
        else if (/Could not find the function|does not exist|PGRST202/i.test((error.message || "") + (error.code || ""))) e.code = "FEHLT";
        else { const m = (error.message || "").match(/KEINE_FREUNDE|KEIN_ZUGRIFF|ZU_SCHNELL|ZU_VIELE_ANFRAGEN|LEER|UNGUELTIG/); if (m) e.code = m[0]; }
        throw e;
      }
      return data;
    }
    async function q(promise) {
      const { data, error } = await promise;
      if (error) throw new Error(error.message);
      return data;
    }
    return {
      mode: "live",
      listAccounts: () => rpc("pl_list"),
      login: (id, pin) => rpc("pl_login", { p_account: id, p_pin: pin }),
      me: (t) => rpc("pl_me", { p_token: t }),
      save: (t, s, k, i, d) => rpc("pl_save", { p_token: t, p_subject: s, p_kind: k, p_item: i, p_data: d }),
      remove: (t, s, k, i) => rpc("pl_remove", { p_token: t, p_subject: s, p_kind: k, p_item: i == null ? null : i }),
      prefs: (t, p) => rpc("pl_prefs", { p_token: t, p_prefs: p }),
      logout: (t) => rpc("pl_logout", { p_token: t }).catch(() => {}),
      social: (t) => rpc("pl_social", { p_token: t }),
      friend: (t, mit, aktion) => rpc("pl_friend", { p_token: t, p_mit: mit, p_aktion: aktion }),
      chat: (t, mit, nach) => rpc("pl_chat", { p_token: t, p_mit: mit, p_nach: nach || 0 }),
      send: (t, an, text) => rpc("pl_send", { p_token: t, p_an: an, p_text: text }),
      profile: (t, id) => rpc("pl_profile", { p_token: t, p_id: id }),
      updateMe: (t, d) => rpc("pl_update_me", { p_token: t, p_avatar: d.avatar || null, p_old_pin: d.altPin || null, p_new_pin: d.neuPin || null }),

      admin: {
        async session() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
        async login(email, pw) {
          const { error } = await sb.auth.signInWithPassword({ email, password: pw });
          if (error) throw new Error(/Invalid login/i.test(error.message) ? "E-Mail oder Passwort stimmt nicht." : error.message);
        },
        async logout() { await sb.auth.signOut(); },
        async isAdmin() {
          const u = await this.session(); if (!u) return false;
          const rows = await q(sb.from("pl_admins").select("user_id").eq("user_id", u.id));
          return rows.length > 0;
        },
        accounts: () => q(sb.from("pl_accounts").select("id,name,avatar,pin,last_login,created_at").order("name")),
        progress: () => q(sb.from("pl_progress").select("account_id,subject,kind,item_id,data")),
        create: (row) => q(sb.from("pl_accounts").insert(row).select().single()),
        update: (id, patch) => q(sb.from("pl_accounts").update(patch).eq("id", id)),
        remove: (id) => q(sb.from("pl_accounts").delete().eq("id", id)),
        resetProgress: (id) => q(sb.from("pl_progress").delete().eq("account_id", id))
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /*  DEMO (nur dieses Gerät)                                            */
  /* ------------------------------------------------------------------ */
  function demoBackend() {
    const KEY = "phc-demo-db";
    const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now());
    function load() {
      let db = null;
      try { db = JSON.parse(store.get(KEY) || "null"); } catch (e) { db = null; }
      if (!db) {
        db = { accounts: [
          { id: uid(), name: "Tim (Demo)", avatar: "🧑‍🏫", pin: "0-2-4-5", prefs: {}, last_login: null, created_at: new Date().toISOString() },
          { id: uid(), name: "Mitstudentin (Demo)", avatar: "🦊", pin: "7-8-9-10", prefs: {}, last_login: null, created_at: new Date().toISOString() }
        ], sessions: {}, progress: [] };
        store.set(KEY, JSON.stringify(db));
      }
      if (!db.friends) {
        // Demo: die Mitstudentin hat dir schon eine Freundschaftsanfrage geschickt
        const [t1, t2] = db.accounts;
        db.friends = t1 && t2 ? [{ von: t2.id, an: t1.id, status: "offen", created_at: new Date().toISOString() }] : [];
        db.messages = []; db.msgId = 0;
        store.set(KEY, JSON.stringify(db));
      }
      return db;
    }
    let db = load();
    const persist = () => store.set(KEY, JSON.stringify(db));
    const byToken = (t) => {
      const a = db.accounts.find(x => x.id === db.sessions[t]);
      if (!a) { const e = new Error("SITZUNG_UNGUELTIG"); e.code = "SITZUNG"; throw e; }
      return a;
    };
    const wait = (v) => new Promise(r => setTimeout(() => r(v), 60));
    let adminOn = store.get("phc-demo-admin") === "1";
    return {
      mode: "demo",
      listAccounts: async () => wait(db.accounts.map(a => ({ id: a.id, name: a.name, avatar: a.avatar }))
        .sort((a, b) => a.name.localeCompare(b.name, "de"))),
      async login(id, pin) {
        const a = db.accounts.find(x => x.id === id);
        if (!a) return { error: "NICHT_GEFUNDEN" };
        if (a.pin !== pin) return { error: "PIN_FALSCH" };
        const t = uid(); db.sessions[t] = a.id; a.last_login = new Date().toISOString(); persist();
        return wait({ token: t });
      },
      async me(t) {
        const a = byToken(t);
        return wait({ account: { id: a.id, name: a.name, avatar: a.avatar, prefs: a.prefs || {} },
          progress: db.progress.filter(p => p.account_id === a.id) });
      },
      async save(t, s, k, i, d) {
        const a = byToken(t);
        const p = db.progress.find(x => x.account_id === a.id && x.subject === s && x.kind === k && x.item_id === i);
        if (p) { p.data = d; p.updated_at = new Date().toISOString(); }
        else db.progress.push({ account_id: a.id, subject: s, kind: k, item_id: i, data: d, updated_at: new Date().toISOString() });
        persist();
      },
      async remove(t, s, k, i) {
        const a = byToken(t);
        db.progress = db.progress.filter(x => !(x.account_id === a.id && x.subject === s && x.kind === k && (i == null || x.item_id === i)));
        persist();
      },
      async prefs(t, p) { const a = byToken(t); a.prefs = p; persist(); },
      async logout(t) { delete db.sessions[t]; persist(); },

      async social(t) {
        const a = byToken(t), acc = (id) => db.accounts.find(x => x.id === id) || {};
        const pub = (x, f) => ({ id: x.id, name: x.name, avatar: x.avatar, seit: f.created_at });
        const paar = (m, x) => (m.von === a.id && m.an === x) || (m.von === x && m.an === a.id);
        const freunde = db.friends.filter(f => f.status === "ok" && (f.von === a.id || f.an === a.id)).map(f => {
          const x = acc(f.von === a.id ? f.an : f.von), ms = db.messages.filter(m => paar(m, x.id));
          return Object.assign(pub(x, f), { ungelesen: ms.filter(m => m.von === x.id && !m.gelesen).length, letzte: ms.length ? ms[ms.length - 1].created_at : null });
        }).sort((p, q) => p.name.localeCompare(q.name, "de"));
        return wait({ freunde,
          eingang: db.friends.filter(f => f.an === a.id && f.status === "offen").map(f => pub(acc(f.von), f)),
          ausgang: db.friends.filter(f => f.von === a.id && f.status === "offen").map(f => pub(acc(f.an), f)) });
      },
      async friend(t, mit, aktion) {
        const a = byToken(t);
        if (!mit || mit === a.id || !db.accounts.some(x => x.id === mit)) throw new Error("UNGUELTIG");
        const paar = (f) => (f.von === a.id && f.an === mit) || (f.von === mit && f.an === a.id);
        const f = db.friends.find(paar);
        if (aktion === "anfragen") {
          if (f && f.von === mit && f.status === "offen") f.status = "ok";
          else if (!f) db.friends.push({ von: a.id, an: mit, status: "offen", created_at: new Date().toISOString() });
        } else if (aktion === "annehmen") { if (f && f.von === mit) f.status = "ok"; }
        else if (aktion === "ablehnen") { if (f && f.von === mit && f.status === "offen") db.friends = db.friends.filter(x => x !== f); }
        else if (aktion === "entfernen") db.friends = db.friends.filter(x => !paar(x));
        persist();
        return this.social(t);
      },
      async chat(t, mit, nach) {
        const a = byToken(t);
        if (!db.friends.some(f => f.status === "ok" && ((f.von === a.id && f.an === mit) || (f.von === mit && f.an === a.id)))) { const e = new Error("KEINE_FREUNDE"); e.code = "KEINE_FREUNDE"; throw e; }
        const ms = db.messages.filter(m => ((m.von === a.id && m.an === mit) || (m.von === mit && m.an === a.id)));
        ms.forEach(m => { if (m.an === a.id) m.gelesen = true; }); persist();
        return wait(ms.filter(m => m.id > (nach || 0)).slice(-200).map(m => ({ id: m.id, mir: m.von === a.id, text: m.text, at: m.created_at, gelesen: m.gelesen })));
      },
      async send(t, an, text) {
        const a = byToken(t); text = String(text || "").trim().slice(0, 1000);
        if (!text) throw new Error("LEER");
        if (!db.friends.some(f => f.status === "ok" && ((f.von === a.id && f.an === an) || (f.von === an && f.an === a.id)))) { const e = new Error("KEINE_FREUNDE"); e.code = "KEINE_FREUNDE"; throw e; }
        const m = { id: ++db.msgId, von: a.id, an, text, gelesen: false, created_at: new Date().toISOString() };
        db.messages.push(m); persist();
        // Demo: die andere Person antwortet kurz darauf
        if (!db.antwortet) { db.antwortet = true; setTimeout(() => { db.messages.push({ id: ++db.msgId, von: an, an: a.id, text: "Hoi! 👋 Das ist eine Demo-Antwort. Im echten Portal schreibt hier deine Freundin oder dein Freund.", gelesen: false, created_at: new Date().toISOString() }); persist(); }, 1500); }
        return { id: m.id };
      },
      async updateMe(t, d) {
        const a = byToken(t);
        if (d.avatar) a.avatar = d.avatar;
        if (d.neuPin) {
          if (a.pin !== d.altPin) return wait({ error: "PIN_FALSCH" });
          a.pin = d.neuPin;
          Object.keys(db.sessions).forEach(k => { if (db.sessions[k] === a.id && k !== t) delete db.sessions[k]; });
        }
        persist();
        return wait({ ok: true, avatar: a.avatar });
      },
      async profile(t, id) {
        const a = byToken(t);
        const ok = id === a.id || db.friends.some(f => f.status === "ok" && ((f.von === a.id && f.an === id) || (f.von === id && f.an === a.id)));
        if (!ok) { const e = new Error("KEIN_ZUGRIFF"); e.code = "KEIN_ZUGRIFF"; throw e; }
        const x = db.accounts.find(y => y.id === id);
        return wait({ account: { id: x.id, name: x.name, avatar: x.avatar, created_at: x.created_at, last_login: x.last_login },
          progress: db.progress.filter(p => p.account_id === id) });
      },

      admin: {
        async session() { return adminOn ? { email: "demo@ph-coach" } : null; },
        async login() { adminOn = true; store.set("phc-demo-admin", "1"); },
        async logout() { adminOn = false; store.del("phc-demo-admin"); },
        async isAdmin() { return adminOn; },
        async accounts() { return db.accounts.slice().sort((a, b) => a.name.localeCompare(b.name, "de")); },
        async progress() { return db.progress.slice(); },
        async create(row) { const a = Object.assign({ id: uid(), prefs: {}, last_login: null, created_at: new Date().toISOString() }, row); db.accounts.push(a); persist(); return a; },
        async update(id, patch) { Object.assign(db.accounts.find(a => a.id === id) || {}, patch); persist(); },
        async remove(id) { db.accounts = db.accounts.filter(a => a.id !== id); db.progress = db.progress.filter(p => p.account_id !== id);
          db.friends = (db.friends || []).filter(f => f.von !== id && f.an !== id); db.messages = (db.messages || []).filter(m => m.von !== id && m.an !== id); persist(); },
        async resetProgress(id) { db.progress = db.progress.filter(p => p.account_id !== id); persist(); }
      }
    };
  }

  window.PHC_STORE = store;
  window.PHC_API = mode === "live" ? liveBackend() : demoBackend();
})();

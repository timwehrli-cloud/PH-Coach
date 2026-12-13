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

      admin: {
        async session() { return adminOn ? { email: "demo@ph-coach" } : null; },
        async login() { adminOn = true; store.set("phc-demo-admin", "1"); },
        async logout() { adminOn = false; store.del("phc-demo-admin"); },
        async isAdmin() { return adminOn; },
        async accounts() { return db.accounts.slice().sort((a, b) => a.name.localeCompare(b.name, "de")); },
        async progress() { return db.progress.slice(); },
        async create(row) { const a = Object.assign({ id: uid(), prefs: {}, last_login: null, created_at: new Date().toISOString() }, row); db.accounts.push(a); persist(); return a; },
        async update(id, patch) { Object.assign(db.accounts.find(a => a.id === id) || {}, patch); persist(); },
        async remove(id) { db.accounts = db.accounts.filter(a => a.id !== id); db.progress = db.progress.filter(p => p.account_id !== id); persist(); },
        async resetProgress(id) { db.progress = db.progress.filter(p => p.account_id !== id); persist(); }
      }
    };
  }

  window.PHC_STORE = store;
  window.PHC_API = mode === "live" ? liveBackend() : demoBackend();
})();

-- =====================================================================
--  PH-Coach · Datenbank (liegt im Supabase-Projekt «astrolab», eigene pl_-Tabellen)
--  Idempotent: kann jederzeit erneut im SQL Editor ausgeführt werden.
--
--  pl_admins    wer den Adminbereich benutzen darf (Supabase-Login)
--  pl_accounts  Lern-Accounts: Name, Emoji-Avatar, Emoji-Code (4 aus 12)
--  pl_sessions  Anmeldungen auf einem Gerät
--  pl_progress  Fortschritt: gelesene Kapitel, Lernkarten-Bewertungen, Prüfungen
--
--  Lernende haben kein Supabase-Konto: Zugriff nur über die pl_*-Funktionen.
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists public.pl_admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table if not exists public.pl_accounts (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 40),
  avatar        text not null default '🎓' check (char_length(avatar) <= 16),
  pin           text not null check (pin ~ '^([0-9]|1[01])(-([0-9]|1[01])){3}$'),
  prefs         jsonb not null default '{}'::jsonb check (pg_column_size(prefs) < 10000),
  fails         int  not null default 0,
  locked_until  timestamptz,
  last_login    timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.pl_sessions (
  token       uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.pl_accounts on delete cascade,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index if not exists pl_sessions_account_idx on public.pl_sessions (account_id);

create table if not exists public.pl_progress (
  account_id  uuid not null references public.pl_accounts on delete cascade,
  subject     text not null check (subject in ('nmg', 'sport')),
  kind        text not null check (kind in ('read', 'card', 'exam')),
  item_id     text not null check (char_length(item_id) between 1 and 80),
  data        jsonb not null default '{}'::jsonb check (pg_column_size(data) < 60000),
  updated_at  timestamptz not null default now(),
  primary key (account_id, subject, kind, item_id)
);

-- ---------- Zugriffsregeln ----------
alter table public.pl_admins   enable row level security;
alter table public.pl_accounts enable row level security;
alter table public.pl_sessions enable row level security;
alter table public.pl_progress enable row level security;

create or replace function public._pl_is_admin()
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.pl_admins where user_id = auth.uid());
$$;

drop policy if exists "Admin: sich selbst" on public.pl_admins;
create policy "Admin: sich selbst" on public.pl_admins for select to authenticated using (user_id = auth.uid());
drop policy if exists "Admin: Accounts" on public.pl_accounts;
create policy "Admin: Accounts" on public.pl_accounts for all to authenticated
  using (public._pl_is_admin()) with check (public._pl_is_admin());
drop policy if exists "Admin: Fortschritt" on public.pl_progress;
create policy "Admin: Fortschritt" on public.pl_progress for all to authenticated
  using (public._pl_is_admin()) with check (public._pl_is_admin());
-- pl_sessions: absichtlich keine Regel → nur über Funktionen erreichbar.

-- ---------- Sitzung → Account ----------
create or replace function public._pl_from_token(p_token uuid)
returns public.pl_accounts language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  select ac.* into a from public.pl_sessions se join public.pl_accounts ac on ac.id = se.account_id
   where se.token = p_token and se.last_seen > now() - interval '180 days';
  if a.id is null then raise exception 'SITZUNG_UNGUELTIG'; end if;
  update public.pl_sessions set last_seen = now() where token = p_token;
  return a;
end $$;

-- ---------- Öffentliche Funktionen ----------
create or replace function public.pl_list()
returns json language sql security definer set search_path = public stable as $$
  select coalesce(json_agg(json_build_object('id', id, 'name', name, 'avatar', avatar) order by lower(name)), '[]'::json)
    from public.pl_accounts;
$$;

create or replace function public.pl_login(p_account uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts; t uuid;
begin
  select * into a from public.pl_accounts where id = p_account;
  if a.id is null then return json_build_object('error', 'NICHT_GEFUNDEN'); end if;
  if a.locked_until is not null and a.locked_until > now() then return json_build_object('error', 'GESPERRT'); end if;
  if a.pin <> p_pin then
    update public.pl_accounts
       set locked_until = case when fails + 1 >= 5 then now() + interval '2 minutes' else null end,
           fails = case when fails + 1 >= 5 then 0 else fails + 1 end
     where id = a.id;
    return json_build_object('error', 'PIN_FALSCH');
  end if;
  update public.pl_accounts set fails = 0, locked_until = null, last_login = now() where id = a.id;
  delete from public.pl_sessions where account_id = a.id and last_seen < now() - interval '180 days';
  insert into public.pl_sessions (account_id) values (a.id) returning token into t;
  return json_build_object('token', t);
end $$;

create or replace function public.pl_me(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  return json_build_object(
    'account', json_build_object('id', a.id, 'name', a.name, 'avatar', a.avatar, 'prefs', a.prefs),
    'progress', coalesce((select json_agg(json_build_object('subject', p.subject, 'kind', p.kind, 'item_id', p.item_id,
                  'data', p.data, 'updated_at', p.updated_at)) from public.pl_progress p where p.account_id = a.id), '[]'::json));
end $$;

create or replace function public.pl_save(p_token uuid, p_subject text, p_kind text, p_item text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  if (select count(*) from public.pl_progress where account_id = a.id) > 8000 then raise exception 'ZU_VIELE_DATEN'; end if;
  insert into public.pl_progress as p (account_id, subject, kind, item_id, data)
  values (a.id, p_subject, p_kind, p_item, coalesce(p_data, '{}'::jsonb))
  on conflict (account_id, subject, kind, item_id) do update set data = excluded.data, updated_at = now();
end $$;

-- p_item = null → alle Einträge dieser Art im Fach löschen (z. B. Lernkarten zurücksetzen)
create or replace function public.pl_remove(p_token uuid, p_subject text, p_kind text, p_item text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  delete from public.pl_progress
   where account_id = a.id and subject = p_subject and kind = p_kind and (p_item is null or item_id = p_item);
end $$;

create or replace function public.pl_prefs(p_token uuid, p_prefs jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  update public.pl_accounts set prefs = coalesce(p_prefs, '{}'::jsonb) where id = a.id;
end $$;

create or replace function public.pl_logout(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.pl_sessions where token = p_token;
$$;

-- ---------- Rechte ----------
revoke all on public.pl_admins, public.pl_accounts, public.pl_sessions, public.pl_progress from anon;
revoke all on public.pl_sessions from authenticated;
grant select on public.pl_admins to authenticated;
grant select, insert, update, delete on public.pl_accounts, public.pl_progress to authenticated;
revoke all on function public._pl_from_token(uuid) from public, anon, authenticated;
revoke all on function public._pl_is_admin() from public, anon;
grant execute on function public.pl_list()                                   to anon, authenticated;
grant execute on function public.pl_login(uuid, text)                        to anon, authenticated;
grant execute on function public.pl_me(uuid)                                 to anon, authenticated;
grant execute on function public.pl_save(uuid, text, text, text, jsonb)      to anon, authenticated;
grant execute on function public.pl_remove(uuid, text, text, text)           to anon, authenticated;
grant execute on function public.pl_prefs(uuid, jsonb)                       to anon, authenticated;
grant execute on function public.pl_logout(uuid)                             to anon, authenticated;
-- Admin eintragen (einmalig):
-- insert into public.pl_admins (user_id) values ('<auth-user-id>') on conflict do nothing;

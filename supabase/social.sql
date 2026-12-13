-- =====================================================================
--  PH-Coach · Freunde, Chat und Profile
--  pl_friends   Freundschaftsanfragen (offen) und Freundschaften (ok)
--  pl_messages  Chatnachrichten zwischen Freunden
--  Zugriff nur über die pl_*-Funktionen (RLS ohne Regeln = gesperrt).
--  Chats sind privat: auch der Adminbereich liest sie nicht.
-- =====================================================================
create table if not exists public.pl_friends (
  von         uuid not null references public.pl_accounts on delete cascade,
  an          uuid not null references public.pl_accounts on delete cascade,
  status      text not null default 'offen' check (status in ('offen', 'ok')),
  created_at  timestamptz not null default now(),
  primary key (von, an),
  check (von <> an)
);
create unique index if not exists pl_friends_paar on public.pl_friends (least(von, an), greatest(von, an));
create index if not exists pl_friends_an_idx on public.pl_friends (an);

create table if not exists public.pl_messages (
  id          bigserial primary key,
  von         uuid not null references public.pl_accounts on delete cascade,
  an          uuid not null references public.pl_accounts on delete cascade,
  text        text not null check (char_length(text) between 1 and 1000),
  gelesen     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists pl_messages_paar_idx on public.pl_messages (least(von, an), greatest(von, an), id);
create index if not exists pl_messages_ungelesen_idx on public.pl_messages (an) where not gelesen;

alter table public.pl_friends  enable row level security;
alter table public.pl_messages enable row level security;

create or replace function public._pl_sind_freunde(p_a uuid, p_b uuid)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.pl_friends
                  where status = 'ok' and least(von, an) = least(p_a, p_b) and greatest(von, an) = greatest(p_a, p_b));
$$;

-- Übersicht: Freunde (mit ungelesenen Nachrichten), eingehende und ausgehende Anfragen
create or replace function public.pl_social(p_token uuid)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  return json_build_object(
    'freunde', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar', x.avatar, 'seit', f.created_at,
               'ungelesen', (select count(*) from public.pl_messages m where m.von = x.id and m.an = a.id and not m.gelesen),
               'letzte', (select max(m.created_at) from public.pl_messages m
                           where least(m.von, m.an) = least(a.id, x.id) and greatest(m.von, m.an) = greatest(a.id, x.id)))
             order by lower(x.name))
        from public.pl_friends f
        join public.pl_accounts x on x.id = case when f.von = a.id then f.an else f.von end
       where f.status = 'ok' and (f.von = a.id or f.an = a.id)), '[]'::json),
    'eingang', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar', x.avatar, 'seit', f.created_at) order by f.created_at desc)
        from public.pl_friends f join public.pl_accounts x on x.id = f.von
       where f.an = a.id and f.status = 'offen'), '[]'::json),
    'ausgang', coalesce((
      select json_agg(json_build_object('id', x.id, 'name', x.name, 'avatar', x.avatar, 'seit', f.created_at) order by f.created_at desc)
        from public.pl_friends f join public.pl_accounts x on x.id = f.an
       where f.von = a.id and f.status = 'offen'), '[]'::json)
  );
end $$;

-- p_aktion: anfragen · annehmen · ablehnen · entfernen (auch: Anfrage zurückziehen)
create or replace function public.pl_friend(p_token uuid, p_mit uuid, p_aktion text)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  if p_mit is null or p_mit = a.id or not exists (select 1 from public.pl_accounts where id = p_mit) then
    raise exception 'UNGUELTIG';
  end if;
  if p_aktion = 'anfragen' then
    if exists (select 1 from public.pl_friends where von = p_mit and an = a.id and status = 'offen') then
      update public.pl_friends set status = 'ok' where von = p_mit and an = a.id;
    elsif not exists (select 1 from public.pl_friends where least(von, an) = least(a.id, p_mit) and greatest(von, an) = greatest(a.id, p_mit)) then
      if (select count(*) from public.pl_friends where von = a.id and status = 'offen') >= 50 then raise exception 'ZU_VIELE_ANFRAGEN'; end if;
      insert into public.pl_friends (von, an) values (a.id, p_mit);
    end if;
  elsif p_aktion = 'annehmen' then
    update public.pl_friends set status = 'ok' where von = p_mit and an = a.id and status = 'offen';
  elsif p_aktion = 'ablehnen' then
    delete from public.pl_friends where von = p_mit and an = a.id and status = 'offen';
  elsif p_aktion = 'entfernen' then
    delete from public.pl_friends where least(von, an) = least(a.id, p_mit) and greatest(von, an) = greatest(a.id, p_mit);
  else
    raise exception 'UNGUELTIG';
  end if;
  return public.pl_social(p_token);
end $$;

-- Nachrichten mit einem Freund (neueste 200; mit p_nach nur neuere); markiert eingehende als gelesen
create or replace function public.pl_chat(p_token uuid, p_mit uuid, p_nach bigint default 0)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  if not public._pl_sind_freunde(a.id, p_mit) then raise exception 'KEINE_FREUNDE'; end if;
  update public.pl_messages set gelesen = true where von = p_mit and an = a.id and not gelesen;
  return coalesce((
    select json_agg(json_build_object('id', t.id, 'mir', t.von = a.id, 'text', t.text, 'at', t.created_at, 'gelesen', t.gelesen) order by t.id)
      from (select * from public.pl_messages m
             where least(m.von, m.an) = least(a.id, p_mit) and greatest(m.von, m.an) = greatest(a.id, p_mit)
               and m.id > coalesce(p_nach, 0)
             order by m.id desc limit 200) t), '[]'::json);
end $$;

create or replace function public.pl_send(p_token uuid, p_an uuid, p_text text)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts; t text := btrim(coalesce(p_text, '')); n bigint;
begin
  a := public._pl_from_token(p_token);
  if not public._pl_sind_freunde(a.id, p_an) then raise exception 'KEINE_FREUNDE'; end if;
  if char_length(t) < 1 then raise exception 'LEER'; end if;
  if char_length(t) > 1000 then t := left(t, 1000); end if;
  if (select count(*) from public.pl_messages where von = a.id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'ZU_SCHNELL';
  end if;
  insert into public.pl_messages (von, an, text) values (a.id, p_an, t) returning id into n;
  -- pro Chat höchstens die neuesten 500 Nachrichten behalten
  delete from public.pl_messages where id in (
    select id from public.pl_messages
     where least(von, an) = least(a.id, p_an) and greatest(von, an) = greatest(a.id, p_an)
     order by id desc offset 500);
  return json_build_object('id', n);
end $$;

-- Profil: eigenes oder das eines Freundes (Fortschritt ohne Prüfungsantworten)
create or replace function public.pl_profile(p_token uuid, p_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts; x public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  if p_id <> a.id and not public._pl_sind_freunde(a.id, p_id) then raise exception 'KEIN_ZUGRIFF'; end if;
  select * into x from public.pl_accounts where id = p_id;
  return json_build_object(
    'account', json_build_object('id', x.id, 'name', x.name, 'avatar', x.avatar, 'created_at', x.created_at, 'last_login', x.last_login),
    'progress', coalesce((select json_agg(json_build_object('subject', p.subject, 'kind', p.kind, 'item_id', p.item_id,
                  'data', case when p.kind = 'exam' then p.data - 'antworten' - 'auto' - 'selbst' else p.data end,
                  'updated_at', p.updated_at))
                  from public.pl_progress p where p.account_id = x.id), '[]'::json));
end $$;

-- Hilfsfunktion nur intern (sonst liesse sich abfragen, wer mit wem befreundet ist)
revoke execute on function public._pl_sind_freunde(uuid, uuid) from public, anon, authenticated;

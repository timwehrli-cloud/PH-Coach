-- =====================================================================
--  PH-Coach · Eigenes Profil ändern: Profilbild (Emoji) und Emoji-Code
--  Der Code lässt sich nur mit dem bisherigen Code ändern (5 Fehlversuche → 2 Min. Sperre).
--  Nach einer Codeänderung werden alle anderen Geräte dieses Accounts abgemeldet.
-- =====================================================================
create or replace function public.pl_update_me(p_token uuid, p_avatar text default null, p_old_pin text default null, p_new_pin text default null)
returns json language plpgsql security definer set search_path = public as $$
declare a public.pl_accounts;
begin
  a := public._pl_from_token(p_token);
  if p_avatar is not null then
    if char_length(btrim(p_avatar)) < 1 or char_length(p_avatar) > 16 then raise exception 'UNGUELTIG'; end if;
    update public.pl_accounts set avatar = btrim(p_avatar) where id = a.id;
  end if;
  if p_new_pin is not null then
    if a.locked_until is not null and a.locked_until > now() then return json_build_object('error', 'GESPERRT'); end if;
    if p_old_pin is null or a.pin <> p_old_pin then
      update public.pl_accounts
         set locked_until = case when fails + 1 >= 5 then now() + interval '2 minutes' else null end,
             fails = case when fails + 1 >= 5 then 0 else fails + 1 end
       where id = a.id;
      return json_build_object('error', 'PIN_FALSCH');
    end if;
    if p_new_pin !~ '^([0-9]|1[01])(-([0-9]|1[01])){3}$' then raise exception 'UNGUELTIG'; end if;
    update public.pl_accounts set pin = p_new_pin, fails = 0, locked_until = null where id = a.id;
    delete from public.pl_sessions where account_id = a.id and token <> p_token;
  end if;
  select * into a from public.pl_accounts where id = a.id;
  return json_build_object('ok', true, 'avatar', a.avatar);
end $$;

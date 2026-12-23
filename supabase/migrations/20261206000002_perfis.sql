-- Perfis dos amigos e jornada.
-- Hábito pessoal passa a ser público por padrão (aparece no perfil, sem pontos nem feed).
-- Exceção: pessoal discreto começa em "só eu" e nunca mostra o texto, no máximo a sequência.
-- Hábitos pessoais que já existiam continuam como estavam.

create or replace function app.after_habit_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null then
    insert into public.habit_participants (habit_id, user_id, visibility)
    values (new.id, new.owner_id, case when new.kind = 'avoid_discreet' then 'only_me' else 'group' end::public.visibility);
  elsif new.kind <> 'avoid_discreet' then
    insert into public.habit_participants (habit_id, user_id)
    select new.id, m.user_id from public.group_members m where m.group_id = new.group_id;
  end if;
  return null;
end $$;

create or replace function public.set_visibility(p_habit uuid, p_visibility public.visibility) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.habits;
begin
  select * into h from public.habits where id = p_habit;
  if h.kind = 'avoid_discreet' and h.group_id is not null then
    raise exception 'A privacidade deste hábito é fixa.';
  end if;
  if h.kind = 'avoid_discreet' and p_visibility = 'group' then
    raise exception 'Neste hábito dá para mostrar só a sequência.';
  end if;
  update public.habit_participants set visibility = p_visibility where habit_id = p_habit and user_id = auth.uid();
  if not found then raise exception 'Você não participa deste hábito.'; end if;
end $$;

create or replace function app.can_see_entry(p_entry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entries e
    where e.id = p_entry and (
      e.user_id = auth.uid()
      or (e.visibility = 'group' and e.removed_at is null
          and case when e.group_id is null
                then e.kind <> 'avoid_discreet' and app.can_see_profile(e.user_id)
                else app.is_member(e.group_id, auth.uid()) and app.is_member(e.group_id, e.user_id) end
          and exists (select 1 from public.habit_participants p
                      where p.habit_id = e.habit_id and p.user_id = e.user_id
                        and p.visibility = 'group'
                        and (p.active or e.kind <> 'avoid_discreet')))));
$$;

create or replace function app.log_entry_at(
  p_now timestamptz, p_user uuid, p_habit uuid, p_day date, p_status public.entry_status,
  p_body text, p_photo text, p_source text, p_minutes int
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  h public.habits;
  p public.habit_participants;
  v_local timestamp;
  v_today date;
  v_day date;
  v_target time;
  v_body text := nullif(btrim(p_body), '');
  v_old public.entries;
  v_days int;
  v_id uuid;
begin
  if p_user is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select * into h from public.habits where id = p_habit;
  -- trava a participação para dois toques rápidos não gerarem dois registros
  select * into p from public.habit_participants where habit_id = p_habit and user_id = p_user for update;
  if h.id is null or p.user_id is null or not p.active
     or (h.group_id is not null and not app.is_member(h.group_id, p_user)) then
    raise exception 'Você não participa deste hábito.';
  end if;
  if h.archived_at is not null then raise exception 'Este hábito foi encerrado.'; end if;

  v_local := p_now at time zone h.timezone;
  v_today := v_local::date;
  v_day := coalesce(p_day, v_today);

  if v_day <> v_today and not (h.kind = 'avoid_photo' and v_day = v_today - 1 and v_local::time < time '12:00') then
    raise exception 'O prazo para registrar esse dia já passou.';
  end if;
  if v_day < (p.started_at at time zone h.timezone)::date then
    raise exception 'Você ainda não participava deste hábito nesse dia.';
  end if;
  if h.freq = 'weekdays' and not extract(dow from v_day)::smallint = any (h.weekdays) then
    raise exception 'Este hábito não vale hoje.';
  end if;

  if h.kind = 'avoid_discreet' then
    if p_status <> 'slip' then raise exception 'Neste hábito o contador corre sozinho.'; end if;
    if p_photo is not null then raise exception 'Este hábito não aceita foto.'; end if;
    if char_length(coalesce(v_body, '')) < 20 then raise exception 'Escreva pelo menos 20 caracteres.'; end if;
  elsif h.kind = 'avoid_photo' then
    if p_status = 'slip' and p_photo is null then raise exception 'Para registrar a recaída, tire a foto.'; end if;
    if p_status = 'done' and p_photo is not null then raise exception 'Para confirmar que resistiu não precisa de foto.'; end if;
  else
    if p_status <> 'done' then raise exception 'Registro inválido.'; end if;
    if h.kind = 'do_photo' and p_photo is null then raise exception 'Este hábito só conta com foto.'; end if;
    if h.min_minutes is not null and coalesce(p_minutes, 0) < h.min_minutes then
      raise exception 'A meta é de pelo menos % minutos.', h.min_minutes;
    end if;
  end if;

  if h.has_time_target then
    v_target := app.target_on(p, v_today);
    if v_target is null then raise exception 'Defina primeiro seu horário de acordar.'; end if;
    if v_local::time > v_target then raise exception 'Passou do seu horário (%). Amanhã tem outra chance.', to_char(v_target, 'HH24:MI'); end if;
    if v_local::time < v_target - interval '3 hours' then raise exception 'Ainda é cedo demais: vale a partir de 3 horas antes da sua meta.'; end if;
  end if;

  if p_photo is not null then
    if p_source is null or p_source not in ('camera', 'gallery') then raise exception 'Origem da foto inválida.'; end if;
    if p_source = 'gallery' and h.group_id is not null
       and not (select g.allow_gallery from public.groups g where g.id = h.group_id) then
      raise exception 'Este grupo só aceita foto tirada na hora.';
    end if;
    if split_part(p_photo, '/', 1) <> p_user::text or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'photos' and o.name = p_photo and o.created_at > now() - interval '15 minutes') then
      raise exception 'A foto não chegou. Tente enviar de novo.';
    end if;
    if app.photo_in_use(p_photo) then raise exception 'Essa foto já foi usada.'; end if;
  end if;

  if h.kind = 'avoid_discreet' then
    v_days := app.discreet_days(p_habit, p_user, v_today, h.timezone);
    update public.habit_participants set best_days = greatest(best_days, v_days)
      where habit_id = p_habit and user_id = p_user;
  else
    select * into v_old from public.entries e where e.habit_id = p_habit and e.user_id = p_user and e.day = v_day;
    if v_old.id is not null then
      -- confirmou cedo e caiu depois: a recaída substitui o "resisti"
      if h.kind = 'avoid_photo' and v_old.status = 'done' and p_status = 'slip' then
        delete from public.entries where id = v_old.id;
      else
        raise exception 'Você já registrou este hábito nesse dia.';
      end if;
    end if;
    if p_status = 'slip' then
      select s.current into v_days from app.streak_at(p_habit, p_user, p_now) s;
    end if;
  end if;

  insert into public.entries (habit_id, user_id, group_id, kind, day, status, visibility, points,
                              body, photo_path, photo_source, minutes, streak_days, created_at)
  values (h.id, p_user, h.group_id, h.kind, v_day, p_status,
          case when h.group_id is not null and h.kind = 'avoid_discreet' then 'group'::public.visibility
               else p.visibility end,
          case when p_status = 'done' and h.group_id is not null then h.points else 0 end,
          v_body, p_photo, case when p_photo is not null then p_source end,
          case when h.kind in ('do_photo', 'do_check') then p_minutes end, v_days, p_now)
  returning id into v_id;
  return v_id;
end $$;

-- Perfil visto por um amigo (ou por si). Totais ignoram o que está em "só eu", então
-- todo mundo enxerga os mesmos números. A jornada conta dias em que a pessoa apareceu.
create function app.profile_at(p_now timestamptz, p_viewer uuid, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_today date; v_out jsonb;
begin
  if p_viewer is null or not (p_user = p_viewer or exists (
    select 1 from public.group_members a join public.group_members b using (group_id)
    where a.user_id = p_viewer and b.user_id = p_user)) then
    raise exception 'Perfil não encontrado.';
  end if;
  select (p_now at time zone coalesce((select g.timezone from public.groups g join public.group_members m on m.group_id = g.id
    where m.user_id = p_user order by m.joined_at limit 1), 'America/Sao_Paulo'))::date into v_today;

  with open_done as (
    select e.day from public.entries e
    join public.habit_participants p on p.habit_id = e.habit_id and p.user_id = e.user_id
    where e.user_id = p_user and e.status = 'done' and e.visibility <> 'only_me' and p.visibility <> 'only_me'
  )
  select jsonb_build_object(
    'id', pr.id, 'nickname', pr.nickname, 'avatar_path', pr.avatar_path, 'since', pr.created_at,
    'days', (select count(distinct day) from open_done),
    'done', (select count(*) from open_done),
    'weeks', (select jsonb_agg(jsonb_build_object('start', w::date,
                'done', (select count(*) from open_done d where d.day between w::date and w::date + 6)) order by w)
              from generate_series(date_trunc('week', v_today::timestamp) - interval '49 days',
                                   date_trunc('week', v_today::timestamp), interval '7 days') w),
    'habits', (select coalesce(jsonb_agg(to_jsonb(x) order by x.streak desc, x.name), '[]'::jsonb) from (
        select h.id, h.name, h.icon, h.kind, h.freq, h.owner_id is not null as personal,
               s.current as streak, s.best,
               (select count(*) from public.entries e where e.habit_id = h.id and e.user_id = p_user
                  and e.status = 'done' and (e.visibility <> 'only_me' or p_viewer = p_user)) as done
        from public.habit_participants p
        join public.habits h on h.id = p.habit_id
        cross join lateral app.streak_at(h.id, p_user, p_now) s
        where p.user_id = p_user and p.active and h.archived_at is null
          and (p.visibility <> 'only_me' or p_viewer = p_user)
          and (h.owner_id = p_user or (app.is_member(h.group_id, p_viewer) and app.is_member(h.group_id, p_user)))) x),
    'photos', (select coalesce(jsonb_agg(to_jsonb(y) order by y.created_at desc), '[]'::jsonb) from (
        select e.id, e.photo_path, e.day, e.created_at, h.name as habit
        from public.entries e join public.habits h on h.id = e.habit_id
        where e.user_id = p_user and e.status = 'done' and e.photo_path is not null and app.can_see_entry(e.id)
        order by e.created_at desc limit 12) y)
  ) into v_out from public.profiles pr where pr.id = p_user;
  return v_out;
end $$;

create function public.member_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.profile_at(now(), auth.uid(), p_user);
$$;

revoke execute on function app.profile_at(timestamptz, uuid, uuid) from public;
revoke execute on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

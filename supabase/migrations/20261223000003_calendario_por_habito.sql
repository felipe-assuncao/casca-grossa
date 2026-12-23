-- O perfil passa a dizer, por hábito, desde quando a pessoa participa e se quem olha pode ver os dias dela.
-- Os dias em si vêm de public.entries, onde a permissão já é conferida linha a linha.

create or replace function app.profile_at(p_now timestamptz, p_viewer uuid, p_user uuid) returns jsonb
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
               h.weekdays, h.per_week, (p.started_at at time zone h.timezone)::date as since,
               (p_viewer = p_user or p.visibility = 'group') as calendar,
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

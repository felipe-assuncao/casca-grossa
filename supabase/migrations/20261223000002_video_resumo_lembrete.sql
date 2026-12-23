-- Vídeo do fim do dia, resumo da semana e lembrete diário.

-- ───────────── Vídeo do dia ─────────────
-- Um por pessoa, por grupo, por dia. Vale 1 ponto. O arquivo some depois de 7 dias; o ponto fica.

create table public.day_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  day date not null,
  path text unique,
  points smallint not null default 1,
  created_at timestamptz not null default now(),
  unique (user_id, group_id, day)
);
create index day_videos_group on public.day_videos (group_id, created_at desc);
alter table public.day_videos enable row level security;
revoke all on public.day_videos from anon, authenticated;
grant select on public.day_videos to authenticated;
create policy "ver vídeos do grupo" on public.day_videos for select to authenticated
  using (created_at > now() - interval '7 days' and app.is_member(group_id, (select auth.uid())) and app.is_member(group_id, user_id));

create function app.can_see_video(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p_path, '/', 1) = auth.uid()::text or exists (
    select 1 from public.day_videos v
    where v.path = p_path and v.created_at > now() - interval '7 days'
      and app.is_member(v.group_id, auth.uid()) and app.is_member(v.group_id, v.user_id));
$$;
create function app.video_in_use(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.day_videos v where v.path = p_path);
$$;
create function app.can_upload_video() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 6 from storage.objects o
  where o.bucket_id = 'videos' and o.name like (select auth.uid())::text || '/%' and o.created_at > now() - interval '1 day';
$$;
revoke execute on function app.can_see_video(text), app.video_in_use(text), app.can_upload_video() from public;
grant execute on function app.can_see_video(text), app.video_in_use(text), app.can_upload_video() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 12582912, array['video/mp4', 'video/webm']);
create policy "enviar meus vídeos" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select app.can_upload_video()));
create policy "ver vídeos permitidos" on storage.objects for select to authenticated
  using (bucket_id = 'videos' and app.can_see_video(name));
create policy "apagar meus vídeos soltos" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (storage.foldername(name))[1] = (select auth.uid())::text and not app.video_in_use(name));

create function public.post_video(p_group uuid, p_path text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_day date; v_id uuid;
begin
  if not app.is_member(p_group, auth.uid()) then raise exception 'Você não está neste grupo.'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> auth.uid()::text or app.video_in_use(p_path) or not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'videos' and o.name = p_path and o.created_at > now() - interval '15 minutes') then
    raise exception 'O vídeo não chegou. Tente enviar de novo.';
  end if;
  select (now() at time zone g.timezone)::date into v_day from public.groups g where g.id = p_group;
  insert into public.day_videos (user_id, group_id, day, path) values (auth.uid(), p_group, v_day, p_path)
  on conflict (user_id, group_id, day) do nothing returning id into v_id;
  if v_id is null then raise exception 'Você já postou o vídeo de hoje.'; end if;
  return v_id;
end $$;

-- Apagar desfaz o ponto. Devolve o caminho para o app remover o arquivo.
create function public.delete_video(p_video uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.day_videos;
begin
  delete from public.day_videos where id = p_video and user_id = auth.uid() returning * into v;
  if v.id is null then raise exception 'Vídeo não encontrado.'; end if;
  return v.path;
end $$;

create or replace function public.erase_my_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  perform app.remove_member(m.group_id, auth.uid())
    from (select group_id from public.group_members where user_id = auth.uid()) m;
  delete from public.entries where user_id = auth.uid();
  delete from public.day_videos where user_id = auth.uid();
  update public.profiles set avatar_path = null where id = auth.uid();
end $$;

-- O ranking passa a somar o ponto do vídeo.
create or replace function app.ranking_at(p_now timestamptz, p_user uuid, p_group uuid, p_period text)
returns table (user_id uuid, nickname text, avatar_path text, points bigint, done bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_today date; v_from date; v_to date;
begin
  if not app.is_member(p_group, p_user) then raise exception 'Você não está neste grupo.'; end if;
  select (p_now at time zone g.timezone)::date into v_today from public.groups g where g.id = p_group;
  v_to := v_today;
  if p_period = 'week' then v_from := date_trunc('week', v_today::timestamp)::date;
  elsif p_period = 'month' then v_from := date_trunc('month', v_today::timestamp)::date;
  else
    select c.starts_on, c.ends_on into v_from, v_to from public.challenges c
    where c.group_id = p_group and c.starts_on <= v_today order by c.starts_on desc, c.created_at desc limit 1;
  end if;

  return query
  with scored as (
    select e.user_id, e.day, 1 as habit,
           -- "X vezes por semana": o que passa da meta não dá ponto extra
           case when h.freq = 'weekly' and row_number() over (
                  partition by e.user_id, e.habit_id, date_trunc('week', e.day::timestamp) order by e.day) > h.per_week
                then 0 else e.points end as pts
    from public.entries e
    join public.habits h on h.id = e.habit_id
    join public.habit_participants hp on hp.habit_id = e.habit_id and hp.user_id = e.user_id
    where e.group_id = p_group and e.status = 'done' and e.visibility <> 'only_me' and hp.visibility <> 'only_me'
    union all
    select v.user_id, v.day, null, v.points from public.day_videos v where v.group_id = p_group
  )
  select m.user_id, pr.nickname, pr.avatar_path, coalesce(sum(s.pts), 0)::bigint, count(s.habit)
  from public.group_members m
  join public.profiles pr on pr.id = m.user_id
  left join scored s on s.user_id = m.user_id and s.day between v_from and v_to
  where m.group_id = p_group
  group by m.user_id, pr.nickname, pr.avatar_path
  order by 4 desc, pr.nickname;
end $$;

-- ───────────── Resumo da semana passada ─────────────
-- Usa as mesmas contas do ranking e das sequências, paradas no domingo à noite.
-- Hábito discreto fica fora: ninguém é destaque por causa dele.

create function app.week_recap_at(p_now timestamptz, p_user uuid, p_group uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_tz text; v_monday timestamp; v_at timestamptz; v_out jsonb;
begin
  if not app.is_member(p_group, p_user) then raise exception 'Você não está neste grupo.'; end if;
  select g.timezone into v_tz from public.groups g where g.id = p_group;
  v_monday := date_trunc('week', p_now at time zone v_tz);
  v_at := (v_monday - interval '1 second') at time zone v_tz;
  select jsonb_build_object(
    'from', (v_monday - interval '7 days')::date, 'to', (v_monday - interval '1 day')::date,
    'rows', (select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'nickname', r.nickname, 'points', r.points))
             from app.ranking_at(v_at, p_user, p_group, 'week') r),
    'streak', (select jsonb_build_object('nickname', pr.nickname, 'habit', h.name, 'days', s.current)
               from public.habits h
               join public.habit_participants p on p.habit_id = h.id and p.active and p.visibility <> 'only_me'
               join public.profiles pr on pr.id = p.user_id
               cross join lateral app.streak_at(h.id, p.user_id, v_at) s
               where h.group_id = p_group and h.archived_at is null and h.kind <> 'avoid_discreet' and h.freq <> 'weekly'
                 and s.current >= 2 and app.is_member(p_group, p.user_id)
               order by s.current desc, pr.nickname limit 1)
  ) into v_out;
  return v_out;
end $$;
create function public.week_recap(p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.week_recap_at(now(), auth.uid(), p_group);
$$;

-- ───────────── Lembrete diário ─────────────
-- Desligado por padrão. O aviso sai sem conteúdo nenhum: nem nome de hábito passa pelo Google ou pela Apple.

create table public.reminders (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  at time not null check (at between '05:00' and '23:00'),
  timezone text not null,
  last_day date
);
create table public.push_devices (
  endpoint text primary key check (char_length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices (user_id);
alter table public.reminders enable row level security;
alter table public.push_devices enable row level security;
revoke all on public.reminders, public.push_devices from anon, authenticated;

create function public.my_reminder() returns time
language sql stable security definer set search_path = '' as $$
  select r.at from public.reminders r where r.user_id = auth.uid();
$$;
create function public.set_reminder(p_at time, p_timezone text, p_endpoint text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if p_at is null then
    delete from public.reminders where user_id = auth.uid();
    delete from public.push_devices where user_id = auth.uid();
    return;
  end if;
  if p_at not between time '05:00' and time '23:00' then raise exception 'Escolha um horário entre 5h e 23h.'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then raise exception 'Fuso horário inválido.'; end if;
  begin
    insert into public.push_devices (endpoint, user_id) values (p_endpoint, auth.uid())
    on conflict (endpoint) do update set user_id = excluded.user_id;
  exception when check_violation or not_null_violation then
    raise exception 'Este navegador não aceita avisos.';
  end;
  -- no máximo 5 aparelhos por pessoa: os mais antigos saem
  delete from public.push_devices d where d.user_id = auth.uid() and d.endpoint not in (
    select x.endpoint from public.push_devices x where x.user_id = auth.uid() order by x.created_at desc limit 5);
  insert into public.reminders (user_id, at, timezone) values (auth.uid(), p_at, p_timezone)
  on conflict (user_id) do update set at = excluded.at, timezone = excluded.timezone, last_day = null;
end $$;
create function public.forget_device(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_devices where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Ainda dá para cumprir algo hoje? "X por semana" só conta quando, sem hoje, a meta fica impossível.
create function app.has_pending(p_now timestamptz, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.habit_participants p
    join public.habits h on h.id = p.habit_id
    cross join lateral (select (p_now at time zone h.timezone)::date as today, (p_now at time zone h.timezone)::time as clock) t
    where p.user_id = p_user and p.active and h.archived_at is null and h.kind <> 'avoid_discreet'
      and (h.group_id is null or app.is_member(h.group_id, p_user))
      and (h.freq <> 'weekdays' or extract(dow from t.today)::smallint = any (h.weekdays))
      and (not h.has_time_target or t.clock <= app.target_on(p, t.today))
      and not exists (select 1 from public.entries e where e.habit_id = h.id and e.user_id = p_user and e.day = t.today)
      and (h.freq <> 'weekly' or 8 - extract(isodow from t.today) = h.per_week - (
            select count(*) from public.entries e where e.habit_id = h.id and e.user_id = p_user and e.status = 'done'
              and e.day between date_trunc('week', t.today::timestamp)::date and t.today)));
$$;

-- Só o servidor chama. Marca o dia antes de enviar, então ninguém recebe duas vezes.
create function app.claim_reminders_at(p_now timestamptz) returns setof text
language sql security definer set search_path = '' as $$
  with due as (
    update public.reminders r set last_day = (p_now at time zone r.timezone)::date
    where (p_now at time zone r.timezone)::time >= r.at
      and (p_now at time zone r.timezone)::time - r.at < interval '30 minutes'
      and r.last_day is distinct from (p_now at time zone r.timezone)::date
    returning r.user_id)
  select d.endpoint from due join public.push_devices d using (user_id) where app.has_pending(p_now, due.user_id);
$$;
create function public.claim_reminders() returns setof text
language sql security definer set search_path = '' as $$ select app.claim_reminders_at(now()); $$;
create function public.drop_devices(p_endpoints text[]) returns void
language sql security definer set search_path = '' as $$ delete from public.push_devices where endpoint = any (p_endpoints); $$;

-- Arquivos que podem sair: vídeos com mais de 7 dias, e envios que não viraram registro em 1 dia.
create function public.expired_files() returns table (bucket text, path text)
language plpgsql security definer set search_path = '' as $$
begin
  update public.day_videos v set path = null where v.path is not null and v.created_at < now() - interval '7 days';
  return query
    select o.bucket_id, o.name from storage.objects o
    where o.created_at < now() - interval '1 day'
      and ((o.bucket_id = 'videos' and not app.video_in_use(o.name))
        or (o.bucket_id = 'photos' and not app.photo_in_use(o.name)))
    limit 200;
end $$;

revoke execute on function app.week_recap_at(timestamptz, uuid, uuid), app.has_pending(timestamptz, uuid),
  app.claim_reminders_at(timestamptz) from public;
revoke execute on function public.post_video(uuid, text), public.delete_video(uuid), public.week_recap(uuid), public.my_reminder(),
  public.set_reminder(time, text, text), public.forget_device(text), public.claim_reminders(), public.drop_devices(text[]),
  public.expired_files() from public, anon, authenticated;
grant execute on function public.post_video(uuid, text), public.delete_video(uuid), public.week_recap(uuid), public.my_reminder(),
  public.set_reminder(time, text, text), public.forget_device(text) to authenticated;
grant execute on function public.claim_reminders(), public.drop_devices(text[]), public.expired_files() to service_role;

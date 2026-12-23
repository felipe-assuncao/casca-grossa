-- Tá Pago: tabelas, regras e privacidade.
-- Toda escrita de registro passa por funções que usam o relógio do servidor.
-- O schema "app" não é exposto na API: guarda só funções internas.

create schema if not exists app;

create type public.habit_kind as enum ('do_photo', 'do_check', 'avoid_photo', 'avoid_discreet');
create type public.habit_freq as enum ('daily', 'weekdays', 'weekly');
create type public.visibility as enum ('group', 'streak', 'only_me');
create type public.entry_status as enum ('done', 'slip');

-- ───────────── Tabelas ─────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  nickname text not null check (char_length(btrim(nickname)) between 1 and 24),
  avatar_path text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  timezone text not null,
  invite_code text not null unique,
  allow_gallery boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on public.group_members (user_id);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  starts_on date not null,
  ends_on date not null,
  stake text check (char_length(stake) <= 140),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index on public.challenges (group_id, starts_on desc);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.groups (id) on delete cascade,
  owner_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  icon text not null default '✅' check (char_length(icon) between 1 and 12),
  kind public.habit_kind not null,
  freq public.habit_freq not null default 'daily',
  weekdays smallint[] check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  per_week smallint check (per_week between 1 and 7),
  points smallint not null default 1 check (points between 0 and 10),
  has_time_target boolean not null default false,
  min_minutes smallint check (min_minutes between 5 and 600),
  timezone text not null default 'America/Sao_Paulo',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  -- ou é do grupo, ou é pessoal
  check ((group_id is null) <> (owner_id is null)),
  check (freq <> 'weekdays' or coalesce(array_length(weekdays, 1), 0) > 0),
  check (freq <> 'weekly' or per_week is not null),
  check (kind in ('do_photo', 'do_check') or freq <> 'weekly'),
  check (kind <> 'avoid_discreet' or (freq = 'daily' and points = 0)),
  check (not has_time_target or kind = 'do_photo'),
  check (min_minutes is null or kind in ('do_photo', 'do_check'))
);
create index on public.habits (group_id);
create index on public.habits (owner_id);

create table public.habit_participants (
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  active boolean not null default true,
  visibility public.visibility not null default 'group',
  -- Mudança de meta de horário só vale a partir do dia seguinte.
  target_time time,
  next_target_time time,
  next_target_from date,
  started_at timestamptz not null default now(),
  best_days int not null default 0,
  primary key (habit_id, user_id)
);
create index on public.habit_participants (user_id);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  kind public.habit_kind not null,
  day date not null,
  status public.entry_status not null,
  visibility public.visibility not null,
  points smallint not null default 0,
  body text check (char_length(body) <= 1000),
  photo_path text unique,
  photo_source text check (photo_source in ('camera', 'gallery')),
  minutes smallint,
  streak_days int,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  check (kind <> 'avoid_discreet' or photo_path is null)
);
create unique index entries_one_per_day on public.entries (habit_id, user_id, day) where kind <> 'avoid_discreet';
create index on public.entries (group_id, created_at desc);
create index on public.entries (user_id, day);
create index on public.entries (habit_id, user_id, day);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index on public.comments (entry_id, created_at);

create table public.reactions (
  entry_id uuid not null references public.entries (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  emoji text not null check (emoji in ('💪', '🔥', '👏', '😂', '❤️')),
  created_at timestamptz not null default now(),
  primary key (entry_id, user_id, emoji)
);

-- ───────────── Quem vê o quê ─────────────

create function app.is_member(p_group uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m where m.group_id = p_group and m.user_id = p_user);
$$;

create function app.is_admin(p_group uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m
                 where m.group_id = p_group and m.user_id = p_user and m.role = 'admin');
$$;

create function app.can_see_profile(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user = auth.uid() or exists (
    select 1 from public.group_members a join public.group_members b using (group_id)
    where a.user_id = auth.uid() and b.user_id = p_user);
$$;

-- Um registro aparece para os outros só se foi feito como "grupo todo", se a pessoa
-- ainda usa "grupo todo", se os dois estão no grupo e se não foi apagado.
create function app.can_see_entry(p_entry uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entries e
    where e.id = p_entry and (
      e.user_id = auth.uid()
      or (e.group_id is not null and e.visibility = 'group' and e.removed_at is null
          and app.is_member(e.group_id, auth.uid())
          and app.is_member(e.group_id, e.user_id)
          and exists (select 1 from public.habit_participants p
                      where p.habit_id = e.habit_id and p.user_id = e.user_id
                        and p.visibility = 'group'
                        and (p.active or e.kind <> 'avoid_discreet')))));
$$;

create function app.can_see_photo(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p_path, '/', 1) = auth.uid()::text
    or exists (select 1 from public.entries e where e.photo_path = p_path and app.can_see_entry(e.id))
    or exists (select 1 from public.profiles p where p.avatar_path = p_path and app.can_see_profile(p.id));
$$;

-- Foto que vale ponto não pode ser apagada por fora: primeiro apaga o registro.
create function app.photo_in_use(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entries e where e.photo_path = p_path)
    or exists (select 1 from public.profiles p where p.avatar_path = p_path);
$$;

-- ───────────── Gatilhos ─────────────

create function app.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
                               nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 'Sem nome'), 60);
begin
  insert into public.profiles (id, name, nickname)
  values (new.id, v_name,
          left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nickname'), ''), split_part(v_name, ' ', 1)), 24));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.on_auth_user_created();

create function app.before_habit_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.group_id is not null then
    select g.timezone into new.timezone from public.groups g where g.id = new.group_id;
  elsif not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = new.timezone) then
    raise exception 'Fuso horário inválido.';
  end if;
  if new.kind = 'avoid_discreet' then new.points := 0; end if;
  return new;
end $$;
create trigger before_habit_insert before insert on public.habits
  for each row execute function app.before_habit_insert();

-- Todos entram nos hábitos do grupo, menos nos discretos: nesses cada um escolhe.
create function app.after_habit_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null then
    insert into public.habit_participants (habit_id, user_id, visibility) values (new.id, new.owner_id, 'only_me');
  elsif new.kind <> 'avoid_discreet' then
    insert into public.habit_participants (habit_id, user_id)
    select new.id, m.user_id from public.group_members m where m.group_id = new.group_id;
  end if;
  return null;
end $$;
create trigger after_habit_insert after insert on public.habits
  for each row execute function app.after_habit_insert();

create function app.after_member_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.habit_participants (habit_id, user_id)
  select h.id, new.user_id from public.habits h
  where h.group_id = new.group_id and h.kind <> 'avoid_discreet' and h.archived_at is null
  on conflict (habit_id, user_id) do update set active = true, started_at = now();
  return null;
end $$;
create trigger after_member_insert after insert on public.group_members
  for each row execute function app.after_member_insert();

-- ───────────── Grupos ─────────────

create function app.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789*'; -- 32 posições; '*' é trocado abaixo
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return replace(code, '*', 'L');
end $$;

create function public.create_group(
  p_name text, p_timezone text, p_challenge text, p_starts date, p_ends date, p_stake text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = p_timezone) then
    raise exception 'Fuso horário inválido.';
  end if;
  if p_ends < p_starts then raise exception 'O desafio precisa terminar depois de começar.'; end if;
  insert into public.groups (name, timezone, invite_code)
  values (btrim(p_name), p_timezone, app.new_invite_code()) returning id into v_id;
  insert into public.group_members (group_id, user_id, role) values (v_id, auth.uid(), 'admin');
  insert into public.challenges (group_id, name, starts_on, ends_on, stake)
  values (v_id, btrim(p_challenge), p_starts, p_ends, nullif(btrim(p_stake), ''));
  return v_id;
end $$;

create function public.preview_invite(p_code text)
returns table (group_id uuid, name text, members bigint, already_member boolean)
language sql stable security definer set search_path = '' as $$
  select g.id, g.name, (select count(*) from public.group_members m where m.group_id = g.id),
         app.is_member(g.id, auth.uid())
  from public.groups g where auth.uid() is not null and g.invite_code = upper(btrim(p_code));
$$;

create function public.join_group(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select g.id into v_id from public.groups g where g.invite_code = upper(btrim(p_code));
  if v_id is null then raise exception 'Convite não encontrado. Confira o código com quem te chamou.'; end if;
  insert into public.group_members (group_id, user_id) values (v_id, auth.uid()) on conflict do nothing;
  return v_id;
end $$;

create function public.rotate_invite(p_group uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := app.new_invite_code();
begin
  if not app.is_admin(p_group, auth.uid()) then raise exception 'Só o admin pode trocar o convite.'; end if;
  update public.groups set invite_code = v_code where id = p_group;
  return v_code;
end $$;

-- ───────────── Datas e sequências ─────────────

create function app.target_on(p public.habit_participants, p_day date) returns time
language sql immutable set search_path = '' as $$
  select case when p.next_target_from is not null and p_day >= p.next_target_from
              then p.next_target_time else p.target_time end;
$$;

-- Dias desde a última queda (ou desde que entrou no hábito).
create function app.discreet_days(p_habit uuid, p_user uuid, p_today date, p_tz text) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, p_today - greatest(
    (p.started_at at time zone p_tz)::date,
    coalesce((select max(e.day) from public.entries e
              where e.habit_id = p_habit and e.user_id = p_user and e.status = 'slip'), '-infinity'::date)))
  from public.habit_participants p where p.habit_id = p_habit and p.user_id = p_user;
$$;

create function app.streak_at(p_habit uuid, p_user uuid, p_now timestamptz, out current int, out best int)
language plpgsql stable security definer set search_path = '' as $$
declare
  h public.habits;
  v_today date;
  v_grace boolean;
  v_first date;
  r record;
begin
  current := 0; best := 0;
  select * into h from public.habits where id = p_habit;
  v_today := (p_now at time zone h.timezone)::date;

  if h.kind = 'avoid_discreet' then
    select case when p.active then app.discreet_days(p_habit, p_user, v_today, h.timezone) else 0 end, p.best_days
      into current, best
      from public.habit_participants p where p.habit_id = p_habit and p.user_id = p_user;
    current := coalesce(current, 0);
    best := greatest(coalesce(best, 0), current);
    return;
  end if;

  select min(e.day) into v_first from public.entries e where e.habit_id = p_habit and e.user_id = p_user;
  if v_first is null then return; end if;

  if h.freq = 'weekly' then
    for r in
      select w::date as week,
             (select count(*) from public.entries e where e.habit_id = p_habit and e.user_id = p_user
                and e.status = 'done' and e.day between w::date and w::date + 6) as n
      from generate_series(date_trunc('week', v_first::timestamp), date_trunc('week', v_today::timestamp), interval '7 days') w
    loop
      if r.n >= h.per_week then current := current + 1; best := greatest(best, current);
      elsif r.week + 6 < v_today then current := 0;
      end if;
    end loop;
    return;
  end if;

  -- "Evitar" pode ser confirmado até as 12h do dia seguinte.
  v_grace := h.kind = 'avoid_photo' and (p_now at time zone h.timezone)::time < time '12:00';
  for r in
    select d::date as day, e.status
    from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') d
    left join public.entries e on e.habit_id = p_habit and e.user_id = p_user and e.day = d::date
    where h.freq = 'daily' or extract(dow from d)::smallint = any (h.weekdays)
    order by d
  loop
    if r.status = 'done' then current := current + 1; best := greatest(best, current);
    elsif r.status = 'slip' then current := 0;
    elsif r.day = v_today or (v_grace and r.day = v_today - 1) then null;
    else current := 0;
    end if;
  end loop;
end $$;

-- ───────────── Registrar ─────────────

create function app.log_entry_at(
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
          case when h.group_id is null then 'only_me'::public.visibility
               when h.kind = 'avoid_discreet' then 'group'::public.visibility
               else p.visibility end,
          case when p_status = 'done' and h.group_id is not null then h.points else 0 end,
          v_body, p_photo, case when p_photo is not null then p_source end,
          case when h.kind in ('do_photo', 'do_check') then p_minutes end, v_days, p_now)
  returning id into v_id;
  return v_id;
end $$;

create function public.log_entry(
  p_habit uuid, p_status public.entry_status, p_day date default null, p_body text default null,
  p_photo text default null, p_source text default null, p_minutes int default null
) returns uuid
language sql security definer set search_path = '' as $$
  select app.log_entry_at(now(), auth.uid(), p_habit, p_day, p_status, p_body, p_photo, p_source, p_minutes);
$$;

-- Apagar um "feito" desfaz o ponto. Apagar uma queda limpa texto e foto, mas a queda continua contando.
-- Devolve o caminho da foto para o app remover o arquivo.
create function public.delete_entry(p_entry uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare e public.entries;
begin
  select * into e from public.entries where id = p_entry and user_id = auth.uid() for update;
  if e.id is null then raise exception 'Registro não encontrado.'; end if;
  if e.status = 'slip' then
    update public.entries set removed_at = now(), body = null, photo_path = null, photo_source = null where id = e.id;
    delete from public.comments where entry_id = e.id;
    delete from public.reactions where entry_id = e.id;
  else
    delete from public.entries where id = e.id;
  end if;
  return e.photo_path;
end $$;

-- ───────────── Participação ─────────────

create function public.join_habit(p_habit uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h public.habits;
begin
  select * into h from public.habits where id = p_habit and archived_at is null;
  if h.group_id is null or not app.is_member(h.group_id, auth.uid()) then raise exception 'Hábito não encontrado.'; end if;
  insert into public.habit_participants (habit_id, user_id) values (p_habit, auth.uid())
  on conflict (habit_id, user_id) do update set active = true, started_at = now()
    where not public.habit_participants.active;
end $$;

create function app.deactivate(p_habit uuid, p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.habit_participants p
  set active = false,
      best_days = case when h.kind = 'avoid_discreet'
        then greatest(p.best_days, app.discreet_days(h.id, p_user, (now() at time zone h.timezone)::date, h.timezone))
        else p.best_days end
  from public.habits h
  where h.id = p.habit_id and p.habit_id = p_habit and p.user_id = p_user and p.active;
$$;

create function public.leave_habit(p_habit uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.habits h where h.id = p_habit and h.group_id is not null) then
    raise exception 'Hábito não encontrado.';
  end if;
  perform app.deactivate(p_habit, auth.uid());
end $$;

create function public.set_visibility(p_habit uuid, p_visibility public.visibility) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.habits h where h.id = p_habit and (h.kind = 'avoid_discreet' or h.owner_id is not null)) then
    raise exception 'A privacidade deste hábito é fixa.';
  end if;
  update public.habit_participants set visibility = p_visibility where habit_id = p_habit and user_id = auth.uid();
  if not found then raise exception 'Você não participa deste hábito.'; end if;
end $$;

create function public.set_target_time(p_habit uuid, p_time time) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.habits;
  p public.habit_participants;
  v_today date;
begin
  select * into h from public.habits where id = p_habit and has_time_target;
  select * into p from public.habit_participants where habit_id = p_habit and user_id = auth.uid() and active for update;
  if h.id is null or p.user_id is null then raise exception 'Você não participa deste hábito.'; end if;
  if p_time not between time '03:30' and time '11:00' then raise exception 'Escolha um horário entre 3:30 e 11:00.'; end if;
  v_today := (now() at time zone h.timezone)::date;
  if app.target_on(p, v_today) is null then
    update public.habit_participants set target_time = p_time where habit_id = p_habit and user_id = auth.uid();
  else
    update public.habit_participants
    set target_time = app.target_on(p, v_today), next_target_time = p_time, next_target_from = v_today + 1
    where habit_id = p_habit and user_id = auth.uid();
  end if;
end $$;

-- ───────────── Sair, remover, apagar conta ─────────────

create function app.remove_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.deactivate(h.id, p_user) from public.habits h where h.group_id = p_group;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  if not exists (select 1 from public.group_members where group_id = p_group) then
    delete from public.groups where id = p_group;
  elsif not exists (select 1 from public.group_members where group_id = p_group and role = 'admin') then
    update public.group_members set role = 'admin'
    where group_id = p_group and user_id = (
      select m.user_id from public.group_members m where m.group_id = p_group order by m.joined_at, m.user_id limit 1);
  end if;
end $$;

create function public.leave_group(p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_member(p_group, auth.uid()) then raise exception 'Você não está neste grupo.'; end if;
  perform app.remove_member(p_group, auth.uid());
end $$;

create function public.remove_member(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin(p_group, auth.uid()) then raise exception 'Só o admin pode remover alguém.'; end if;
  if p_user = auth.uid() then raise exception 'Para sair, use "Sair do grupo".'; end if;
  if not app.is_member(p_group, p_user) then raise exception 'Essa pessoa não está no grupo.'; end if;
  perform app.remove_member(p_group, p_user);
  update public.groups set invite_code = app.new_invite_code() where id = p_group; -- o convite antigo deixa de valer
end $$;

-- 1º passo: apaga tudo no banco, para o app poder remover os arquivos. 2º passo: apaga o login.
create function public.erase_my_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  perform app.remove_member(m.group_id, auth.uid())
    from (select group_id from public.group_members where user_id = auth.uid()) m;
  delete from public.entries where user_id = auth.uid();
  update public.profiles set avatar_path = null where id = auth.uid();
end $$;

create function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  perform public.erase_my_data();
  delete from auth.users where id = auth.uid();
end $$;

create function public.touch() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;

-- ───────────── Leituras prontas ─────────────

create function app.board_at(p_now timestamptz, p_user uuid, p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.personal, x.created_at), '[]'::jsonb) from (
    select h.id, h.name, h.icon, h.kind, h.freq, h.weekdays, h.per_week, h.points, h.has_time_target, h.min_minutes,
           h.created_at, h.owner_id is not null as personal,
           t.today,
           coalesce(p.active, false) as participating,
           p.visibility,
           app.target_on(p, t.today) as target_time,
           case when p.next_target_from > t.today then p.next_target_time end as next_target_time,
           case when not h.has_time_target or app.target_on(p, t.today) is null then null
                when t.clock > app.target_on(p, t.today) then 'late'
                when t.clock < app.target_on(p, t.today) - interval '3 hours' then 'early'
                else 'open' end as window_state,
           (h.freq <> 'weekdays' or extract(dow from t.today)::smallint = any (h.weekdays)) as due_today,
           case when h.kind <> 'avoid_discreet' then
             (select jsonb_build_object('id', e.id, 'status', e.status, 'created_at', e.created_at)
              from public.entries e where e.habit_id = h.id and e.user_id = p_user and e.day = t.today) end as entry,
           (coalesce(p.active, false) and h.kind = 'avoid_photo' and t.clock < time '12:00'
             and (p.started_at at time zone h.timezone)::date < t.today
             and (h.freq <> 'weekdays' or extract(dow from t.today - 1)::smallint = any (h.weekdays))
             and not exists (select 1 from public.entries e
                             where e.habit_id = h.id and e.user_id = p_user and e.day = t.today - 1)) as yesterday_pending,
           (select count(*) from public.entries e where e.habit_id = h.id and e.user_id = p_user and e.status = 'done'
              and e.day between date_trunc('week', t.today::timestamp)::date and t.today) as week_done,
           s.current as streak, s.best
    from public.habits h
    cross join lateral (select (p_now at time zone h.timezone)::date as today, (p_now at time zone h.timezone)::time as clock) t
    left join public.habit_participants p on p.habit_id = h.id and p.user_id = p_user
    cross join lateral app.streak_at(h.id, p_user, p_now) s
    where h.archived_at is null
      and (h.owner_id = p_user or (h.group_id = p_group and app.is_member(p_group, p_user)))
  ) x;
$$;

create function public.my_board(p_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select app.board_at(now(), auth.uid(), p_group);
$$;

create function app.ranking_at(p_now timestamptz, p_user uuid, p_group uuid, p_period text)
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
    select e.user_id, e.day,
           -- "X vezes por semana": o que passa da meta não dá ponto extra
           case when h.freq = 'weekly' and row_number() over (
                  partition by e.user_id, e.habit_id, date_trunc('week', e.day::timestamp) order by e.day) > h.per_week
                then 0 else e.points end as pts
    from public.entries e
    join public.habits h on h.id = e.habit_id
    join public.habit_participants hp on hp.habit_id = e.habit_id and hp.user_id = e.user_id
    where e.group_id = p_group and e.status = 'done' and e.visibility <> 'only_me' and hp.visibility <> 'only_me'
  )
  select m.user_id, pr.nickname, pr.avatar_path, coalesce(sum(s.pts), 0)::bigint, count(s.day)
  from public.group_members m
  join public.profiles pr on pr.id = m.user_id
  left join scored s on s.user_id = m.user_id and s.day between v_from and v_to
  where m.group_id = p_group
  group by m.user_id, pr.nickname, pr.avatar_path
  order by 4 desc, pr.nickname;
end $$;

create function public.ranking(p_group uuid, p_period text)
returns table (user_id uuid, nickname text, avatar_path text, points bigint, done bigint)
language sql stable security definer set search_path = '' as $$
  select * from app.ranking_at(now(), auth.uid(), p_group, p_period);
$$;

create function app.habit_streaks_at(p_now timestamptz, p_user uuid, p_habit uuid)
returns table (user_id uuid, nickname text, avatar_path text, streak int, best int, slips_month bigint, stale boolean)
language plpgsql stable security definer set search_path = '' as $$
declare h public.habits; v_today date;
begin
  select * into h from public.habits where id = p_habit;
  if h.group_id is null or not app.is_member(h.group_id, p_user) then raise exception 'Hábito não encontrado.'; end if;
  v_today := (p_now at time zone h.timezone)::date;
  return query
  select pr.id, pr.nickname, pr.avatar_path, s.current, s.best,
         (select count(*) from public.entries e where e.habit_id = h.id and e.user_id = pr.id and e.status = 'slip'
            and e.day >= date_trunc('month', v_today::timestamp)::date),
         pr.last_seen_at < p_now - interval '3 days'
  from public.habit_participants p
  join public.group_members m on m.group_id = h.group_id and m.user_id = p.user_id
  join public.profiles pr on pr.id = p.user_id
  cross join lateral app.streak_at(h.id, p.user_id, p_now) s
  where p.habit_id = h.id and p.active and (p.visibility <> 'only_me' or p.user_id = p_user)
  order by 7, 4 desc, 5 desc, pr.nickname;
end $$;

create function public.habit_streaks(p_habit uuid)
returns table (user_id uuid, nickname text, avatar_path text, streak int, best int, slips_month bigint, stale boolean)
language sql stable security definer set search_path = '' as $$
  select * from app.habit_streaks_at(now(), auth.uid(), p_habit);
$$;

-- ───────────── Permissões ─────────────

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.challenges enable row level security;
alter table public.habits enable row level security;
alter table public.habit_participants enable row level security;
alter table public.entries enable row level security;
alter table public.comments enable row level security;
alter table public.reactions enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.groups, public.group_members, public.challenges, public.habits,
  public.habit_participants, public.entries, public.comments, public.reactions to authenticated;
grant update (name, nickname, avatar_path) on public.profiles to authenticated;
grant update (name, allow_gallery) on public.groups to authenticated;
grant insert (group_id, name, starts_on, ends_on, stake) on public.challenges to authenticated;
grant update (name, starts_on, ends_on, stake) on public.challenges to authenticated;
grant insert (group_id, owner_id, name, icon, kind, freq, weekdays, per_week, points, has_time_target, min_minutes, timezone)
  on public.habits to authenticated;
grant update (name, icon, points, archived_at) on public.habits to authenticated;
grant insert (entry_id, body), delete on public.comments to authenticated;
grant insert (entry_id, emoji), delete on public.reactions to authenticated;

create policy "ver perfis do meu grupo" on public.profiles for select to authenticated using (app.can_see_profile(id));
create policy "editar meu perfil" on public.profiles for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and (avatar_path is null or split_part(avatar_path, '/', 1) = auth.uid()::text));

create policy "ver meus grupos" on public.groups for select to authenticated using (app.is_member(id, auth.uid()));
create policy "admin edita grupo" on public.groups for update to authenticated
  using (app.is_admin(id, auth.uid())) with check (app.is_admin(id, auth.uid()));
create policy "ver membros" on public.group_members for select to authenticated using (app.is_member(group_id, auth.uid()));

create policy "ver desafios" on public.challenges for select to authenticated using (app.is_member(group_id, auth.uid()));
create policy "admin cria desafio" on public.challenges for insert to authenticated with check (app.is_admin(group_id, auth.uid()));
create policy "admin edita desafio" on public.challenges for update to authenticated
  using (app.is_admin(group_id, auth.uid())) with check (app.is_admin(group_id, auth.uid()));

create policy "ver hábitos" on public.habits for select to authenticated
  using (owner_id = auth.uid() or app.is_member(group_id, auth.uid()));
create policy "criar hábito" on public.habits for insert to authenticated
  with check (owner_id = auth.uid() or app.is_admin(group_id, auth.uid()));
create policy "editar hábito" on public.habits for update to authenticated
  using (owner_id = auth.uid() or app.is_admin(group_id, auth.uid()))
  with check (owner_id = auth.uid() or app.is_admin(group_id, auth.uid()));

create policy "ver minha participação" on public.habit_participants for select to authenticated using (user_id = auth.uid());
create policy "ver registros" on public.entries for select to authenticated using (app.can_see_entry(id));

create policy "ver comentários" on public.comments for select to authenticated using (app.can_see_entry(entry_id));
create policy "comentar" on public.comments for insert to authenticated
  with check (user_id = auth.uid() and app.can_see_entry(entry_id));
create policy "apagar meu comentário" on public.comments for delete to authenticated using (user_id = auth.uid());
create policy "ver reações" on public.reactions for select to authenticated using (app.can_see_entry(entry_id));
create policy "reagir" on public.reactions for insert to authenticated
  with check (user_id = auth.uid() and app.can_see_entry(entry_id));
create policy "tirar reação" on public.reactions for delete to authenticated using (user_id = auth.uid());

revoke execute on all functions in schema app from public;
grant usage on schema app to authenticated;
grant execute on function app.is_member(uuid, uuid), app.is_admin(uuid, uuid), app.can_see_profile(uuid),
  app.can_see_entry(uuid), app.can_see_photo(text), app.photo_in_use(text) to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.create_group(text, text, text, date, date, text), public.preview_invite(text), public.join_group(text),
  public.rotate_invite(uuid), public.log_entry(uuid, public.entry_status, date, text, text, text, int),
  public.delete_entry(uuid), public.join_habit(uuid), public.leave_habit(uuid),
  public.set_visibility(uuid, public.visibility), public.set_target_time(uuid, time),
  public.leave_group(uuid), public.remove_member(uuid, uuid), public.erase_my_data(), public.delete_account(),
  public.touch(), public.my_board(uuid), public.ranking(uuid, text), public.habit_streaks(uuid)
to authenticated;

-- ───────────── Fotos (privadas) ─────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg']);

create policy "enviar minhas fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ver fotos permitidas" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and app.can_see_photo(name));
create policy "apagar minhas fotos soltas" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and not app.photo_in_use(name));

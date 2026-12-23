-- Reforço de segurança. Nada muda nas telas.

-- ───────────── Contas ─────────────
-- Sem confirmação de e-mail, alguém pode criar uma conta com senha usando o e-mail de outra pessoa
-- e esperar que ela entre com o Google ("pre-hijacking": https://arxiv.org/abs/2205.10174).
-- O Google prova quem é o dono do e-mail. Então, quando ele é ligado a uma conta que já existia,
-- a senha antiga e as sessões abertas deixam de valer. O dono continua entrando pelo Google.
create function app.on_google_linked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider <> 'email' and exists (
    select 1 from auth.identities i where i.user_id = new.user_id and i.id <> new.id) then
    if exists (select 1 from auth.identities i
               where i.user_id = new.user_id and i.id <> new.id and i.provider = new.provider) then
      raise exception 'Esta conta já está ligada a outro login.';
    end if;
    update auth.users set encrypted_password = '' where id = new.user_id;
    delete from auth.sessions where user_id = new.user_id;
  end if;
  return null;
end $$;
create trigger on_google_linked after insert on auth.identities
  for each row execute function app.on_google_linked();

-- O app não troca e-mail. Bloquear impede que alguém troque o seu pelo de outra pessoa.
create function app.keep_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.email is not null and new.email is distinct from old.email then
    raise exception 'O e-mail da conta não pode ser trocado.';
  end if;
  return new;
end $$;
create trigger keep_email before update of email on auth.users
  for each row execute function app.keep_email();

-- ───────────── Limites contra abuso ─────────────
-- Folgados para o uso normal: só travam scripts e contas tentando encher o espaço.

create function app.can_upload() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 60 from storage.objects o
  where o.bucket_id = 'photos' and o.name like (select auth.uid())::text || '/%' and o.created_at > now() - interval '1 day';
$$;
revoke execute on function app.can_upload() from public;
grant execute on function app.can_upload() to authenticated;

alter policy "enviar minhas fotos" on storage.objects
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select app.can_upload()));

create function app.limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_count int; v_max int;
begin
  if tg_table_name = 'group_members' then
    v_max := 50;
    select count(*) into v_count from public.group_members m where m.group_id = new.group_id;
    if v_count >= v_max then raise exception 'Este grupo já está cheio (% pessoas).', v_max; end if;
    select count(*) into v_count from public.group_members m where m.user_id = new.user_id;
    if v_count >= 20 then raise exception 'Você já está em 20 grupos. Saia de um para entrar em outro.'; end if;
  elsif tg_table_name = 'habits' then
    select count(*) into v_count from public.habits h
    where h.archived_at is null and (h.group_id = new.group_id or h.owner_id = new.owner_id);
    if v_count >= 40 then raise exception 'Já são 40 hábitos. Encerre um antes de criar outro.'; end if;
  elsif tg_table_name = 'comments' then
    select count(*) into v_count from public.comments c
    where c.user_id = new.user_id and c.created_at > now() - interval '1 hour';
    if v_count >= 100 then raise exception 'Muitos comentários seguidos. Espere um pouco.'; end if;
  end if;
  return new;
end $$;
create trigger limit_members before insert on public.group_members for each row execute function app.limit_rows();
create trigger limit_habits before insert on public.habits for each row execute function app.limit_rows();
create trigger limit_comments before insert on public.comments for each row execute function app.limit_rows();
create index if not exists comments_user_recent on public.comments (user_id, created_at);

-- ───────────── Permissões ─────────────
-- (select auth.uid()) é calculado uma vez por consulta, e não uma vez por linha.

alter policy "editar meu perfil" on public.profiles using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and (avatar_path is null or split_part(avatar_path, '/', 1) = (select auth.uid())::text));
alter policy "ver meus grupos" on public.groups using (app.is_member(id, (select auth.uid())));
alter policy "admin edita grupo" on public.groups
  using (app.is_admin(id, (select auth.uid()))) with check (app.is_admin(id, (select auth.uid())));
alter policy "ver membros" on public.group_members using (app.is_member(group_id, (select auth.uid())));
alter policy "ver desafios" on public.challenges using (app.is_member(group_id, (select auth.uid())));
alter policy "admin cria desafio" on public.challenges with check (app.is_admin(group_id, (select auth.uid())));
alter policy "admin edita desafio" on public.challenges
  using (app.is_admin(group_id, (select auth.uid()))) with check (app.is_admin(group_id, (select auth.uid())));
alter policy "ver hábitos" on public.habits using (owner_id = (select auth.uid()) or app.is_member(group_id, (select auth.uid())));
alter policy "criar hábito" on public.habits with check (owner_id = (select auth.uid()) or app.is_admin(group_id, (select auth.uid())));
alter policy "editar hábito" on public.habits
  using (owner_id = (select auth.uid()) or app.is_admin(group_id, (select auth.uid())))
  with check (owner_id = (select auth.uid()) or app.is_admin(group_id, (select auth.uid())));
alter policy "ver minha participação" on public.habit_participants using (user_id = (select auth.uid()));
alter policy "comentar" on public.comments with check (user_id = (select auth.uid()) and app.can_see_entry(entry_id));
alter policy "apagar meu comentário" on public.comments using (user_id = (select auth.uid()));
alter policy "reagir" on public.reactions with check (user_id = (select auth.uid()) and app.can_see_entry(entry_id));
alter policy "tirar reação" on public.reactions using (user_id = (select auth.uid()));

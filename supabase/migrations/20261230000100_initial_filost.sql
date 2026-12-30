-- Filost: execute once in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table public.admins (user_id uuid primary key references auth.users on delete cascade, created_at timestamptz not null default now());
create table public.admin_requests (user_id uuid primary key references auth.users on delete cascade, reason text not null check(length(reason) between 5 and 2000), state text not null default 'pending' check(state in ('pending','approved','rejected')), created_at timestamptz default now());
create table public.files (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users on delete cascade,
 title text not null check(length(title) between 1 and 150), description text not null check(length(description) <= 5000),
 category text not null check(category in ('documents','software','images','audio','video','other')),
 license text not null check(length(license) between 1 and 120),
 filename text not null check(length(filename) between 1 and 255), size bigint not null check(size between 1 and 20971520),
 mime text not null default 'application/octet-stream', object_path text not null unique,
 status text not null default 'draft' check(status in ('draft','ai_pending','ai_running','admin_pending','published','rejected')),
 review_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz
);
create table public.ai_reviews (file_id uuid primary key references public.files on delete cascade, report text not null, updated_at timestamptz not null default now());
alter table public.ai_reviews enable row level security;
create index files_status on public.files(status, created_at desc);
create table public.file_events (id bigint generated always as identity primary key, file_id uuid not null references public.files on delete cascade, state text not null, created_at timestamptz default now());
create table public.likes (file_id uuid references public.files on delete cascade, user_id uuid references auth.users on delete cascade, primary key(file_id,user_id));
create table public.saves (file_id uuid references public.files on delete cascade, user_id uuid references auth.users on delete cascade, primary key(file_id,user_id));
create table public.tickets (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, file_id uuid references public.files on delete set null, subject text not null check(length(subject) between 1 and 150), body text not null check(length(body) between 1 and 3000), status text not null default 'open' check(status in ('open','closed')), reply text, created_at timestamptz default now());
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.admins where user_id=auth.uid())$$;
revoke all on function public.is_admin() from public; grant execute on function public.is_admin() to authenticated,anon;
alter table public.admins enable row level security;
alter table public.admin_requests enable row level security;
alter table public.files enable row level security;
alter table public.file_events enable row level security;
alter table public.likes enable row level security;
alter table public.saves enable row level security;
alter table public.tickets enable row level security;
create policy private_ai_report on public.ai_reviews for select to authenticated using(exists(select 1 from public.files f where f.id=file_id and (f.owner_id=auth.uid() or public.is_admin())));
revoke all on public.ai_reviews from anon,authenticated;
grant select on public.ai_reviews to authenticated;
grant all on public.ai_reviews to service_role;
create policy files_read on public.files for select using(status='published' or owner_id=auth.uid() or public.is_admin());
create policy events_read on public.file_events for select using(exists(select 1 from public.files f where f.id=file_id and (f.owner_id=auth.uid() or public.is_admin())));
create policy requests_read on public.admin_requests for select using(user_id=auth.uid() or public.is_admin());
create policy requests_insert on public.admin_requests for insert to authenticated with check(user_id=auth.uid() and state='pending');
create policy likes_read on public.likes for select using(exists(select 1 from public.files f where f.id=file_id and f.status='published'));
create policy likes_insert on public.likes for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.files f where f.id=file_id and f.status='published'));
create policy likes_delete on public.likes for delete to authenticated using(user_id=auth.uid());
create policy saves_read on public.saves for select to authenticated using(user_id=auth.uid());
create policy saves_insert on public.saves for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.files f where f.id=file_id and f.status='published'));
create policy saves_delete on public.saves for delete to authenticated using(user_id=auth.uid());
create policy tickets_read on public.tickets for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy tickets_insert on public.tickets for insert to authenticated with check(user_id=auth.uid() and status='open' and reply is null);
revoke all on public.admins,public.admin_requests,public.files,public.file_events,public.likes,public.saves,public.tickets from anon,authenticated;
grant select on public.files,public.likes to anon,authenticated;
grant select on public.file_events,public.admin_requests,public.saves,public.tickets to authenticated;
grant insert(user_id,reason) on public.admin_requests to authenticated;
grant insert(file_id,user_id) on public.likes,public.saves to authenticated;
grant delete on public.likes,public.saves to authenticated;
grant insert(user_id,file_id,subject,body) on public.tickets to authenticated;
-- Never let a browser choose another user's object key, change status or grant itself admin.
create function public.new_file(p_title text,p_description text,p_category text,p_license text,p_filename text,p_size bigint,p_mime text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid:=gen_random_uuid(); u uuid:=auth.uid();
begin
 if u is null then raise exception 'Login required'; end if;
 if (select count(*) from public.files where owner_id=u and created_at > now()-interval '1 day') >= 10 then raise exception 'Daily upload limit'; end if;
 insert into public.files(id,owner_id,title,description,category,license,filename,size,mime,object_path)
 values(v_id,u,p_title,p_description,p_category,p_license,p_filename,p_size,left(p_mime,150),u::text||'/'||v_id::text);
 return v_id;
end $$;
create function public.file_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then insert into public.file_events(file_id,state) values(new.id,new.status);
 elsif old.status is distinct from new.status then insert into public.file_events(file_id,state) values(new.id,new.status);
 end if;
 return new;
end $$;
create trigger file_event after insert or update on public.files for each row execute function public.file_event();
create function public.review_file(p_id uuid,p_publish boolean,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 if length(trim(coalesce(p_note,'')))<3 then raise exception 'Review note required'; end if;
 update public.files set status=case when p_publish then 'published' else 'rejected' end, review_note=left(p_note,3000),updated_at=now(),published_at=case when p_publish then now() else null end
 where id=p_id and (status='admin_pending' or (status='published' and not p_publish));
 if not found then raise exception 'File is not ready for review'; end if;
end $$;
create function public.review_admin(p_user uuid,p_approve boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 update public.admin_requests set state=case when p_approve then 'approved' else 'rejected' end where user_id=p_user and state='pending';
 if not found then raise exception 'Request not pending'; end if;
 if p_approve then insert into public.admins(user_id) values(p_user) on conflict do nothing; end if;
end $$;
create function public.reply_ticket(p_id uuid,p_reply text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'Forbidden'; end if;
 update public.tickets set status='closed',reply=left(p_reply,3000) where id=p_id;
end $$;
revoke all on function public.new_file(text,text,text,text,text,bigint,text),public.review_file(uuid,boolean,text),public.review_admin(uuid,boolean),public.reply_ticket(uuid,text),public.file_event() from public;
grant execute on function public.new_file(text,text,text,text,text,bigint,text),public.review_file(uuid,boolean,text),public.review_admin(uuid,boolean),public.reply_ticket(uuid,text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit) values('filost','filost',false,20971520);
create policy quarantine_upload on storage.objects for insert to authenticated with check(bucket_id='filost' and exists(select 1 from public.files f where f.object_path=name and f.owner_id=auth.uid() and f.status='draft'));
create policy quarantine_read on storage.objects for select using(bucket_id='filost' and exists(select 1 from public.files f where f.object_path=name and (f.status='published' or f.owner_id=auth.uid() or public.is_admin())));
-- Additional server-only role bootstrap tracking (single-use code).
create table public.bootstrap_used (id boolean primary key default true check(id), used_by uuid not null, used_at timestamptz default now());
alter table public.bootstrap_used enable row level security;
revoke all on public.bootstrap_used from anon,authenticated;
create function public.bootstrap_admin(p_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin insert into public.bootstrap_used(id,used_by) values(true,p_user); insert into public.admins(user_id) values(p_user) on conflict do nothing; end $$;
revoke all on function public.bootstrap_admin(uuid) from public,anon,authenticated;
grant execute on function public.bootstrap_admin(uuid) to service_role;

-- Privileged Edge Function operations.
grant all on public.admins,public.admin_requests,public.files,public.file_events,public.likes,public.saves,public.tickets,public.bootstrap_used to service_role;
grant usage,select on all sequences in schema public to service_role;

-- Apply once to an existing Filost project; included in schema.sql for fresh projects.
create or replace function public.submit_file(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare v_file public.files%rowtype; actual_size bigint;
begin
 select * into v_file from public.files where id=p_id and owner_id=auth.uid() for update;
 if not found then raise exception 'Файл не найден или нет доступа'; end if;
 if v_file.status<>'draft' then return v_file.status; end if;
 select case when (metadata->>'size') ~ '^[0-9]+$' then (metadata->>'size')::bigint else null end
 into actual_size from storage.objects where bucket_id='filost' and name=v_file.object_path;
 if not found then raise exception 'Файл ещё не загружен в хранилище'; end if;
 if actual_size is not null and actual_size<>v_file.size then raise exception 'Размер файла не совпадает'; end if;
 update public.files set status='ai_pending',updated_at=now() where id=p_id;
 return 'ai_pending';
end $$;
revoke all on function public.submit_file(uuid) from public;
grant execute on function public.submit_file(uuid) to authenticated;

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

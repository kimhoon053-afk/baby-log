-- 체온·투약 기록 표
-- schema.sql 을 실행한 다음, 이 파일도 SQL Editor 에 붙여넣고 Run 하면 됩니다. 여러 번 실행해도 괜찮아요.
--
-- 수유·기저귀·수면(logs)과 따로 두는 이유: 아직 업데이트하지 않은 가족의 앱(1.0.0)은 체온·투약을 몰라서,
-- 같은 표에 넣으면 '자는 중' 같은 엉뚱한 기록으로 보여요. 표를 나누면 옛 앱은 전혀 영향을 받지 않아요.
-- 이 파일은 새 표만 만들고, 이미 있는 표와 기록은 건드리지 않아요.

create table if not exists public.health_logs (
  id text primary key,
  baby_id uuid not null references public.babies(id) on delete cascade,
  kind text not null check (kind in ('temp', 'medicine')),
  temp_c numeric(3, 1) check (temp_c between 30 and 45),
  med_name text check (char_length(med_name) between 1 and 40),
  med_amount numeric(6, 2) check (med_amount > 0),
  med_unit text check (char_length(med_unit) <= 10),
  start_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_by_name text,
  -- 체온 기록에는 체온이, 투약 기록에는 약 이름이 꼭 있어야 해요.
  check ((kind = 'temp' and temp_c is not null) or (kind = 'medicine' and med_name is not null))
);
create index if not exists health_logs_baby_start_idx on public.health_logs (baby_id, start_at desc);

-- 가족만 보고 쓸 수 있게 잠금 (logs 와 같은 규칙)
alter table public.health_logs enable row level security;
revoke all on public.health_logs from anon;
grant select, insert, update, delete on public.health_logs to authenticated;

drop policy if exists "family can read health logs" on public.health_logs;
create policy "family can read health logs" on public.health_logs
  for select to authenticated using (public.is_member(baby_id));

drop policy if exists "family can add health logs" on public.health_logs;
create policy "family can add health logs" on public.health_logs
  for insert to authenticated with check (public.is_member(baby_id));

drop policy if exists "family can edit health logs" on public.health_logs;
create policy "family can edit health logs" on public.health_logs
  for update to authenticated using (public.is_member(baby_id)) with check (public.is_member(baby_id));

drop policy if exists "family can delete health logs" on public.health_logs;
create policy "family can delete health logs" on public.health_logs
  for delete to authenticated using (public.is_member(baby_id));

-- 다른 가족이 기록하면 바로 화면에 뜨도록 실시간 알림 켜기
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'health_logs'
  ) then
    alter publication supabase_realtime add table public.health_logs;
  end if;
end;
$$;

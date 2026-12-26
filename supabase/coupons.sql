-- 무료 쿠폰: 쿠폰 코드를 넣으면 프리미엄을 며칠 동안 무료로 써요.
-- premium.sql 을 실행한 다음, 이 파일도 SQL Editor 에 붙여넣고 Run 하면 됩니다. 여러 번 실행해도 괜찮아요.
-- 가족 공유 중이면 가족 모두가, 아니면 그 휴대폰만 프리미엄이 돼요.

-- 1) 쿠폰 목록 (앱에서는 이 표를 볼 수 없어요. 쿠폰 코드가 새어 나가지 않게)
create table if not exists public.coupons (
  code text primary key,
  days integer not null check (days > 0),     -- 며칠 무료인지
  max_uses integer,                            -- 몇 명까지 쓸 수 있는지 (비워 두면 무제한)
  used_count integer not null default 0,       -- 지금까지 쓴 사람 수
  expires_at timestamptz,                      -- 이 날짜가 지나면 못 써요 (비워 두면 계속)
  memo text,                                   -- 나만 보는 메모 (누구에게 줬는지 등)
  created_at timestamptz not null default now()
);
alter table public.coupons enable row level security;

-- 2) 누가 어떤 쿠폰을 썼는지 (한 사람, 한 가족은 같은 쿠폰을 한 번만)
create table if not exists public.coupon_uses (
  code text not null references public.coupons(code) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  baby_id uuid references public.babies(id) on delete set null,
  used_at timestamptz not null default now(),
  primary key (code, user_id)
);
alter table public.coupon_uses enable row level security;

-- 3) 가족 공유를 안 하는 사람의 쿠폰 프리미엄 기간
create table if not exists public.coupon_premium (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null
);
alter table public.coupon_premium enable row level security;
grant select on public.coupon_premium to authenticated;
drop policy if exists "read own coupon premium" on public.coupon_premium;
create policy "read own coupon premium" on public.coupon_premium
  for select to authenticated using (user_id = auth.uid());

-- 4) 쿠폰 쓰기. 성공하면 프리미엄이 끝나는 날을 돌려줘요.
--    이미 프리미엄이면 남은 기간 뒤에 이어서 늘어나요.
create or replace function public.redeem_coupon(c text, b uuid default null)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  k public.coupons%rowtype;
  uid uuid := auth.uid();
  base timestamptz;
  new_until timestamptz;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;

  select * into k from public.coupons where code = upper(trim(c)) for update;
  if not found then
    raise exception 'coupon not found';
  end if;
  if k.expires_at is not null and k.expires_at < now() then
    raise exception 'coupon expired';
  end if;
  if k.max_uses is not null and k.used_count >= k.max_uses then
    raise exception 'coupon used up';
  end if;
  if exists (select 1 from public.coupon_uses where code = k.code and user_id = uid) then
    raise exception 'coupon already used';
  end if;

  if b is not null then
    if not public.is_member(b) then
      raise exception 'not a family member';
    end if;
    if exists (select 1 from public.coupon_uses where code = k.code and baby_id = b) then
      raise exception 'coupon already used';
    end if;
    select greatest(coalesce(premium_until, now()), now()) into base
      from public.babies where id = b for update;
    -- 가족 중 누가 구독 중이면 그 기간 뒤에 이어서
    select greatest(base, coalesce(max(s.until), base)) into base
      from public.members m join public.subscriptions s on s.user_id = m.user_id
      where m.baby_id = b;
    new_until := base + make_interval(days => k.days);
    update public.babies
      set premium_until = new_until, premium_by_name = '쿠폰'
      where id = b;
  else
    select greatest(coalesce(max(until), now()), now()) into base
      from public.coupon_premium where user_id = uid;
    select greatest(base, coalesce(max(s.until), base)) into base
      from public.subscriptions s where s.user_id = uid;
    new_until := base + make_interval(days => k.days);
    insert into public.coupon_premium (user_id, until) values (uid, new_until)
      on conflict (user_id) do update set until = excluded.until;
  end if;

  insert into public.coupon_uses (code, user_id, baby_id) values (k.code, uid, b);
  update public.coupons set used_count = used_count + 1 where code = k.code;
  return new_until;
end;
$$;

revoke all on function public.redeem_coupon(text, uuid) from public, anon;
grant execute on function public.redeem_coupon(text, uuid) to authenticated;

-- 5) 처음 써 볼 쿠폰 하나 (원하면 지우거나 바꿔도 돼요)
--    WELCOME30 : 30일 무료, 50명까지, 2027년 6월 30일까지
insert into public.coupons (code, days, max_uses, expires_at, memo)
values ('WELCOME30', 30, 50, '2027-06-30 23:59:59+09', '첫 쿠폰')
on conflict (code) do nothing;

-- 가족 프리미엄: 가족 중 한 명이 구독하면 같은 가족(같은 아기) 모두가 프리미엄을 써요.
-- schema.sql 을 실행한 다음 이 파일을, 그다음 coupons.sql 을 SQL Editor 에 붙여넣고 Run 하면 됩니다. 여러 번 실행해도 괜찮아요.
--
-- 구독 기간은 서버 함수(supabase/functions/premium-sync)만 적을 수 있어요.
-- 그 함수가 RevenueCat 에 직접 물어보고 적기 때문에, 앱을 속여서 공짜로 프리미엄을 켤 수 없어요.

-- 쿠폰으로 받은 가족 프리미엄 기간 (coupons.sql 의 redeem_coupon 만 바꿔요)
alter table public.babies add column if not exists premium_until timestamptz;
alter table public.babies add column if not exists premium_by_name text;

-- 가족이 아기 정보를 직접 고칠 때는 이름만 바꿀 수 있게 해요.
revoke update on public.babies from authenticated;
grant update (name) on public.babies to authenticated;

-- 테스트 때 쓰던 "앱이 직접 프리미엄 켜기" 함수를 없애고, 그때 켜 둔 프리미엄도 지워요. (쿠폰 기간은 그대로)
drop function if exists public.set_family_premium(uuid, timestamptz, text);
update public.babies
  set premium_until = null, premium_by_name = null
  where premium_until is not null
    and (premium_by_name is distinct from '쿠폰' or premium_until > now() + interval '20 years');

-- 누가 언제까지 구독 중인지
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  until timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select, insert, update, delete on public.subscriptions to service_role;

-- 이 가족의 프리미엄이 언제까지인지 (가족들의 구독과 쿠폰 중 가장 늦은 날). 가족만 물어볼 수 있어요.
create or replace function public.family_premium(b uuid)
returns table (until timestamptz, by_name text)
language sql
security definer
stable
set search_path = public
as $$
  select x.until, x.by_name
  from (
    select s.until, m.display_name as by_name
      from public.members m
      join public.subscriptions s on s.user_id = m.user_id
      where m.baby_id = b
    union all
    select bb.premium_until, bb.premium_by_name
      from public.babies bb
      where bb.id = b and bb.premium_until is not null
  ) x
  where public.is_member(b)
  order by x.until desc
  limit 1;
$$;

revoke all on function public.family_premium(uuid) from public, anon;
grant execute on function public.family_premium(uuid) to authenticated;

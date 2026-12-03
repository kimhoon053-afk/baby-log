import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Family } from './family';
import { ensureSignedIn, supabase } from './supabase';

// 무료 쿠폰 (supabase/coupons.sql 을 실행해야 동작해요)
// 가족 공유 중이면 가족 모두에게, 아니면 이 휴대폰에만 프리미엄 기간이 생겨요.

const KEY = 'baby-log/coupon-until/v1';

function friendly(e: unknown): Error {
  const msg = String((e as { message?: string })?.message ?? e);
  if (msg.includes('coupon not found')) return new Error('없는 쿠폰 코드예요. 글자를 다시 확인해 주세요.');
  if (msg.includes('coupon expired')) return new Error('사용 기간이 지난 쿠폰이에요.');
  if (msg.includes('coupon used up')) return new Error('이 쿠폰은 모두 사용됐어요.');
  if (msg.includes('coupon already used')) return new Error('이미 사용한 쿠폰이에요.');
  if (msg.includes('redeem_coupon')) return new Error('쿠폰 기능이 아직 준비 중이에요.');
  if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('fetch')) {
    return new Error('인터넷 연결을 확인해 주세요.');
  }
  return new Error(`문제가 생겼어요: ${msg}`);
}

/** 쿠폰을 쓰고, 프리미엄이 끝나는 날을 돌려줘요. */
export async function redeemCoupon(code: string, family: Family | null): Promise<string> {
  if (!supabase) throw new Error('인터넷 연결이 필요해요.');
  try {
    await ensureSignedIn();
    const { data, error } = await supabase.rpc('redeem_coupon', { c: code, b: family?.babyId ?? null });
    if (error) throw error;
    const until = data as string;
    if (!family) await AsyncStorage.setItem(KEY, until);
    return until;
  } catch (e) {
    throw friendly(e);
  }
}

/** 가족 공유를 안 할 때, 이 휴대폰의 쿠폰 프리미엄이 끝나는 날 */
export async function loadCouponUntil(): Promise<string | null> {
  let until: string | null = null;
  try {
    until = await AsyncStorage.getItem(KEY);
  } catch {}
  if (!supabase) return until;
  try {
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user.id;
    if (!uid) return until;
    const { data } = await supabase.from('coupon_premium').select('until').eq('user_id', uid).maybeSingle();
    if (data?.until) {
      until = data.until as string;
      await AsyncStorage.setItem(KEY, until);
    }
  } catch {}
  return until;
}

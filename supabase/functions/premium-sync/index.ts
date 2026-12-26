// 구독 확인 함수 (Supabase Edge Function 'premium-sync')
//
// 두 곳에서 불러요.
//  1) RevenueCat 웹훅: 결제·갱신·해지·환불이 생길 때마다 RevenueCat 이 알려 줘요.
//  2) 앱: 구독한 사람이 가족 공유를 시작하는 등, 바로 맞춰야 할 때 자기 것만 다시 확인해요.
// 어느 쪽이든 받은 내용을 믿지 않고, RevenueCat 에 직접 물어본 결과만 subscriptions 표에 적어요.
//
// 필요한 비밀 값 (Edge Functions → Secrets)
//  - RC_SECRET_KEY   : RevenueCat 의 Secret API key (sk_ 로 시작, V1)
//  - RC_WEBHOOK_AUTH : 웹훅의 Authorization header value 칸에 넣은 것과 똑같은 긴 암호
// 배포할 때 'Verify JWT' 는 꺼요. (웹훅에는 로그인 정보가 없어서, 아래에서 직접 확인해요)

import { createClient } from 'npm:@supabase/supabase-js@2';

const ENTITLEMENT = 'premium';
const FAR_FUTURE = '2099-12-31T00:00:00.000Z';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const env = (name: string) => Deno.env.get(name) ?? '';

function adminKey(): string {
  try {
    const key = JSON.parse(env('SUPABASE_SECRET_KEYS'))?.default;
    if (key) return key;
  } catch {
    // 예전 방식의 키만 있는 프로젝트
  }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

const admin = createClient(env('SUPABASE_URL'), adminKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status = 200) => Response.json(body, { status });

async function sameSecret(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

type Entitlement = { expires_date: string | null; grace_period_expires_date?: string | null };

/** 이 사람의 구독이 끝나는 날을 RevenueCat 에 물어봐요. 구독이 없으면 null */
async function askRevenueCat(userId: string): Promise<string | null> {
  const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`, {
    headers: { Authorization: `Bearer ${env('RC_SECRET_KEY')}` },
  });
  if (!res.ok) throw new Error(`RevenueCat ${res.status}`);
  const ent = (await res.json())?.subscriber?.entitlements?.[ENTITLEMENT] as Entitlement | undefined;
  if (!ent) return null;
  if (!ent.expires_date) return FAR_FUTURE;
  const times = [ent.expires_date, ent.grace_period_expires_date].filter((d): d is string => !!d);
  return new Date(Math.max(...times.map((d) => Date.parse(d)))).toISOString();
}

async function sync(userId: string): Promise<string | null> {
  const until = await askRevenueCat(userId);
  const table = admin.from('subscriptions');
  const { error } = until
    ? await table.upsert({ user_id: userId, until, updated_at: new Date().toISOString() })
    : await table.delete().eq('user_id', userId);
  // 23503: 이미 지워진 사용자라 적을 곳이 없어요. 다시 시도해도 같으니 넘어가요.
  if (error && error.code !== '23503') throw new Error(error.message);
  return until;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';

  try {
    if (await sameSecret(auth, env('RC_WEBHOOK_AUTH'))) {
      const event = (await req.json())?.event ?? {};
      if (event.type === 'TEST') return json({ ok: true });
      const ids = [
        event.app_user_id,
        event.original_app_user_id,
        ...(event.aliases ?? []),
        ...(event.transferred_from ?? []),
        ...(event.transferred_to ?? []),
      ].filter((id): id is string => typeof id === 'string' && UUID.test(id));
      for (const id of new Set(ids)) await sync(id);
      return json({ ok: true });
    }

    const { data } = await admin.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!data.user) return json({ error: 'unauthorized' }, 401);
    return json({ until: await sync(data.user.id) });
  } catch (e) {
    // 200 이 아니면 RevenueCat 이 잠시 뒤 다시 보내 줘요.
    console.error(e);
    return json({ error: 'sync failed' }, 500);
  }
});

import AsyncStorage from '@react-native-async-storage/async-storage';

import { isHealthId, isHealthKind, type LogStore } from './storage';
import { supabase } from './supabase';
import type { LogEntry, MedUnit } from './types';

// 가족 공유 중일 때 쓰는 저장소: 클라우드(Supabase)의 logs 표에 저장합니다.
// 인터넷이 잠깐 끊겨도 마지막으로 받은 기록은 보이도록 휴대폰에 한 벌 저장해 둡니다.

type Row = {
  id: string;
  baby_id: string;
  kind: LogEntry['kind'];
  subtype: LogEntry['subtype'];
  amount_ml: number | null;
  start_at: string;
  end_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  created_by_name: string | null;
};

function toRow(e: LogEntry): Row {
  return {
    id: e.id,
    baby_id: e.babyId,
    kind: e.kind,
    subtype: e.subtype,
    amount_ml: e.amountMl ?? null,
    start_at: e.startAt,
    end_at: e.endAt ?? null,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
    created_by: e.createdBy,
    created_by_name: e.createdByName ?? null,
  };
}

function fromRow(r: Row): LogEntry {
  return {
    id: r.id,
    babyId: r.baby_id,
    kind: r.kind,
    subtype: r.subtype,
    amountMl: r.amount_ml ?? undefined,
    startAt: new Date(r.start_at).toISOString(),
    endAt: r.end_at ? new Date(r.end_at).toISOString() : undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by ?? '',
    createdByName: r.created_by_name ?? undefined,
  };
}

// 체온·투약은 health_logs 표에 저장합니다. (supabase/health.sql)
type HealthRow = {
  id: string;
  baby_id: string;
  kind: 'temp' | 'medicine';
  temp_c: number | null;
  med_name: string | null;
  med_amount: number | null;
  med_unit: string | null;
  start_at: string;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  created_by_name: string | null;
};

function toHealthRow(e: LogEntry): HealthRow {
  return {
    id: e.id,
    baby_id: e.babyId,
    kind: e.kind as HealthRow['kind'],
    temp_c: e.tempC ?? null,
    med_name: e.medName ?? null,
    med_amount: e.medAmount ?? null,
    med_unit: e.medUnit ?? null,
    start_at: e.startAt,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
    created_by: e.createdBy,
    created_by_name: e.createdByName ?? null,
  };
}

function fromHealthRow(r: HealthRow): LogEntry {
  return {
    id: r.id,
    babyId: r.baby_id,
    kind: r.kind,
    subtype: r.kind,
    tempC: r.temp_c === null ? undefined : Number(r.temp_c),
    medName: r.med_name ?? undefined,
    medAmount: r.med_amount === null ? undefined : Number(r.med_amount),
    medUnit: (r.med_unit as MedUnit | null) ?? undefined,
    startAt: new Date(r.start_at).toISOString(),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    createdBy: r.created_by ?? '',
    createdByName: r.created_by_name ?? undefined,
  };
}

/** 기록 여러 건을 종류에 맞는 표에 나눠서 올립니다. */
export async function uploadEntries(entries: LogEntry[]): Promise<void> {
  const health = entries.filter((e) => isHealthKind(e.kind)).map(toHealthRow);
  const logs = entries.filter((e) => !isHealthKind(e.kind)).map(toRow);
  for (let i = 0; i < logs.length; i += 500) {
    const { error } = await supabase!.from('logs').upsert(logs.slice(i, i + 500));
    if (error) throw error;
  }
  for (let i = 0; i < health.length; i += 500) {
    const { error } = await supabase!.from('health_logs').upsert(health.slice(i, i + 500));
    if (error) throw error;
  }
}

const cacheKey = (babyId: string) => `baby-log/cloud-cache/${babyId}`;

async function readCache(babyId: string): Promise<LogEntry[] | null> {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(babyId));
    return raw ? (JSON.parse(raw) as LogEntry[]) : null;
  } catch {
    return null;
  }
}

export function cloudStore(): LogStore {
  return {
    async list(babyId) {
      // 통계(최근 30일)에 필요한 만큼 넉넉히 40일치를 받아 옵니다.
      const since = new Date(Date.now() - 40 * 86400000).toISOString();
      const [logs, health] = await Promise.all([
        supabase!
          .from('logs')
          .select('*')
          .eq('baby_id', babyId)
          .or(`start_at.gte."${since}",and(kind.eq.sleep,end_at.is.null)`)
          .order('start_at', { ascending: false })
          .limit(3000),
        supabase!
          .from('health_logs')
          .select('*')
          .eq('baby_id', babyId)
          .gte('start_at', since)
          .order('start_at', { ascending: false })
          .limit(1000),
      ]);
      if (logs.error) {
        const cached = await readCache(babyId);
        if (cached) return cached;
        throw logs.error;
      }
      // 체온·투약만 못 받았으면, 그 부분만 마지막으로 받아 둔 기록을 보여 줘요.
      const healthList = health.error
        ? ((await readCache(babyId)) ?? []).filter((e) => isHealthKind(e.kind))
        : (health.data as HealthRow[]).map(fromHealthRow);
      const list = [...(logs.data as Row[]).map(fromRow), ...healthList].sort((a, b) =>
        b.startAt.localeCompare(a.startAt),
      );
      AsyncStorage.setItem(cacheKey(babyId), JSON.stringify(list)).catch(() => {});
      return list;
    },
    async save(entry) {
      await uploadEntries([entry]);
    },
    async remove(id) {
      const { error } = await supabase!.from(isHealthId(id) ? 'health_logs' : 'logs').delete().eq('id', id);
      if (error) throw error;
    },
  };
}

/** 다른 가족이 기록을 추가·수정·삭제하면 onChange 를 불러 줍니다. 끝낼 때는 돌려준 함수를 부르세요. */
export function subscribeLogs(babyId: string, onChange: () => void): () => void {
  if (!supabase) return () => {};
  const sb = supabase;
  let stopped = false;
  const channels: ReturnType<typeof sb.channel>[] = [];
  (async () => {
    // 실시간 연결에도 로그인 정보를 먼저 넣어야 가족 기록 알림이 와요.
    await sb.auth.getSession();
    await sb.realtime.setAuth();
    if (stopped) return;
    // 표마다 연결을 따로 만들어서, 한쪽에 문제가 생겨도 다른 쪽은 계속 받아요.
    for (const table of ['logs', 'health_logs']) {
      channels.push(
        sb
          .channel(`${table}-${babyId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table, filter: `baby_id=eq.${babyId}` },
            () => onChange(),
          )
          // 삭제 알림에는 아기 정보가 안 들어 있어서 따로 받습니다.
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, () => onChange())
          .subscribe(),
      );
    }
  })().catch(() => {});
  return () => {
    stopped = true;
    for (const c of channels) sb.removeChannel(c);
  };
}

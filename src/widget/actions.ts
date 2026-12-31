import type { StoreContext } from '../store';
import { newId } from '../storage';
import type { LogEntry } from '../types';
import type { WidgetAction, WidgetNotice, WidgetUndo } from './snapshot';

// 위젯 버튼을 눌렀을 때 실제로 기록하는 곳입니다.

/** 버튼을 여러 번 눌러도 한 번만 기록되도록, 같은 버튼은 이 시간 안에 다시 받지 않아요. */
const REPEAT_MS = 5000;
let last: { key: string; at: number } | null = null;

export function isRepeat(action: WidgetAction, now: number): boolean {
  const key = action.type;
  if (last && last.key === key && now - last.at < REPEAT_MS) return true;
  last = { key, at: now };
  return false;
}

export function clearRepeat(): void {
  last = null;
}

export async function runAction(
  action: WidgetAction,
  ctx: StoreContext,
  entries: LogEntry[],
  now: number,
): Promise<WidgetNotice> {
  const t = new Date(now).toISOString();
  const add = async (partial: Pick<LogEntry, 'kind' | 'subtype'> & Partial<LogEntry>, label: string) => {
    const entry: LogEntry = {
      id: newId(partial.kind),
      babyId: ctx.babyId,
      startAt: t,
      createdAt: t,
      updatedAt: t,
      createdBy: ctx.me,
      createdByName: ctx.myName,
      ...partial,
    };
    await ctx.store.save(entry);
    return { text: `✅ ${label} 기록했어요`, undo: { id: entry.id } };
  };
  const sleeping = entries.find((e) => e.kind === 'sleep' && !e.endAt);

  switch (action.type) {
    case 'breast':
      return add({ kind: 'feed', subtype: action.side }, action.side === 'breast_left' ? '모유 왼쪽' : '모유 오른쪽');
    case 'formula':
      return add({ kind: 'feed', subtype: 'formula', amountMl: action.ml }, `분유 ${action.ml}ml`);
    case 'pee':
      return add({ kind: 'diaper', subtype: 'pee' }, '소변');
    case 'poop':
      return add({ kind: 'diaper', subtype: 'poop' }, '대변');
    case 'sleep':
      // 위젯이 새로 그려지기 전에 다른 가족이 먼저 기록했을 수 있어요.
      if (sleeping) return { text: '이미 자는 중으로 기록돼 있어요' };
      return add({ kind: 'sleep', subtype: 'sleep' }, '잠들었어요');
    case 'wake':
      if (!sleeping) return { text: '이미 깬 걸로 기록돼 있어요' };
      await ctx.store.save({ ...sleeping, endAt: t, updatedAt: t });
      return { text: '✅ 깼어요 기록했어요', undo: { id: sleeping.id, wake: true } };
  }
}

export async function runUndo(
  undo: WidgetUndo,
  ctx: StoreContext,
  entries: LogEntry[],
  now: number,
): Promise<WidgetNotice> {
  if (undo.wake) {
    const e = entries.find((x) => x.id === undo.id);
    if (e) await ctx.store.save({ ...e, endAt: undefined, updatedAt: new Date(now).toISOString() });
  } else {
    await ctx.store.remove(undo.id);
  }
  return { text: '되돌렸어요' };
}

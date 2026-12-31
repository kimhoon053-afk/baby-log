import { timeLabel } from '../format';
import { nextFeedAt, type ReminderSettings } from '../reminders';
import type { LogEntry } from '../types';

// 위젯에 보여 줄 내용을 계산하는 곳입니다. (그리기는 LogWidget.tsx)
//
// 위젯은 앱처럼 1분마다 새로 그릴 수 없어요. (안드로이드가 30분에 한 번만 허락해요)
// 그래서 '몇 분 전' 대신 언제 봐도 맞는 '몇 시 몇 분'으로 보여 줍니다.

/** 위젯 버튼을 누르면 일어나는 일. 버튼에 적힌 그대로 기록해요. */
export type WidgetAction =
  | { type: 'breast'; side: 'breast_left' | 'breast_right' }
  | { type: 'formula'; ml: number }
  | { type: 'pee' }
  | { type: 'poop' }
  | { type: 'sleep' }
  | { type: 'wake' };

/** 되돌리기에 필요한 정보. wake 는 기록을 지우지 않고 '자는 중'으로 돌려놔요. */
export type WidgetUndo = { id: string; wake?: boolean };

export type WidgetNotice = { text: string; undo?: WidgetUndo };

export type WidgetSnapshot = {
  lastFeed: string;
  nextFeed: string;
  late: boolean;
  status: string;
  nextSide: 'breast_left' | 'breast_right';
  formulaMl: number;
  sleeping: boolean;
  notice?: WidgetNotice;
};

/** 오늘이 아니면 앞에 '어제' 또는 날짜를 붙여요. */
function clock(iso: string, now: number): string {
  const d = new Date(iso);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return timeLabel(iso);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `어제 ${timeLabel(iso)}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${timeLabel(iso)}`;
}

/** entries 는 최근 것부터 */
export function buildSnapshot(
  entries: LogEntry[],
  reminder: ReminderSettings,
  now: number,
  notice?: WidgetNotice,
): WidgetSnapshot {
  const lastFeed = entries.find((e) => e.kind === 'feed');
  const lastBreast = entries.find((e) => e.subtype === 'breast_left' || e.subtype === 'breast_right');
  const sleep = entries.find((e) => e.kind === 'sleep' && !e.endAt);
  const due = nextFeedAt(lastFeed?.startAt, reminder);
  const checked = `${timeLabel(new Date(now).toISOString())} 확인`;
  return {
    lastFeed: lastFeed ? clock(lastFeed.startAt, now) : '아직 없어요',
    nextFeed: due === null ? '-' : timeLabel(new Date(due).toISOString()),
    late: due !== null && due <= now,
    status: sleep ? `😴 ${clock(sleep.startAt, now)}부터 자는 중 · ${checked}` : checked,
    nextSide: lastBreast?.subtype === 'breast_left' ? 'breast_right' : 'breast_left',
    formulaMl: entries.find((e) => e.subtype === 'formula')?.amountMl ?? 120,
    sleeping: !!sleep,
    notice,
  };
}


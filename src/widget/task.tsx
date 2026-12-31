import {
  getWidgetInfo,
  registerWidgetTaskHandler,
  requestPinWidget,
  requestWidgetUpdate,
  type WidgetTaskHandlerProps,
} from 'react-native-android-widget';

import { loadFamily } from '../family';
import { loadReminder, loadReminderMode, rescheduleFeedReminder, type ReminderSettings } from '../reminders';
import { storeFor } from '../store';
import type { LogEntry } from '../types';
import { clearRepeat, isRepeat, runAction, runUndo } from './actions';
import { renderLogWidget } from './LogWidget';
import { buildSnapshot, type WidgetAction, type WidgetNotice, type WidgetUndo } from './snapshot';

// 앱이 꺼져 있어도 위젯이 부르면 여기가 실행돼요.

/** app.json 의 위젯 이름과 같아야 해요. */
const WIDGET_NAME = 'LogWidget';

// 위젯 작업은 안드로이드가 30초 안에 끝내라고 해요. (불러오기 + 저장 + 다시 불러오기)
const TIMEOUT_MS = 8000;

class TimeoutError extends Error {}

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError()), TIMEOUT_MS);
    p.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

async function handleTask({ widgetAction, widgetInfo, clickAction, clickActionData, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED') return;
  const [family, reminder] = await Promise.all([loadFamily(), loadReminder()]);
  const ctx = storeFor(family);
  const draw = (entries: LogEntry[], notice?: WidgetNotice) =>
    renderWidget(renderLogWidget(buildSnapshot(entries, reminder, Date.now(), notice), widgetInfo));

  const isLog = widgetAction === 'WIDGET_CLICK' && clickAction === 'LOG';
  const isUndo = widgetAction === 'WIDGET_CLICK' && clickAction === 'UNDO';

  if (isLog && isRepeat(clickActionData as WidgetAction, Date.now())) return;

  let entries: LogEntry[];
  try {
    entries = await withTimeout(ctx.store.list(ctx.babyId));
  } catch {
    // 기록을 못 불러왔으면 빈 위젯으로 덮어쓰지 않고, 처음 놓았을 때만 안내를 보여 줘요.
    clearRepeat();
    if (widgetAction !== 'WIDGET_UPDATE') draw([], { text: '인터넷 연결을 확인해 주세요' });
    return;
  }
  if (!isLog && !isUndo) {
    draw(entries);
    return;
  }

  let notice: WidgetNotice;
  try {
    const now = Date.now();
    if (isUndo) {
      clearRepeat();
      notice = await withTimeout(runUndo(clickActionData as WidgetUndo, ctx, entries, now));
    } else {
      notice = await withTimeout(runAction(clickActionData as WidgetAction, ctx, entries, now));
    }
  } catch (e) {
    clearRepeat();
    draw(entries, {
      text: e instanceof TimeoutError ? '인터넷이 느려요. 앱에서 확인해 주세요' : '저장하지 못했어요. 인터넷을 확인해 주세요',
    });
    return;
  }

  entries = await withTimeout(ctx.store.list(ctx.babyId)).catch(() => entries);
  draw(entries, notice);
  await syncReminder(entries, reminder);
}

/** 휴대폰 안에서 알림을 예약하는 경우(혼자 쓸 때 등), 위젯으로 먹였다고 적어도 다음 알림을 다시 맞춰요. */
async function syncReminder(entries: LogEntry[], reminder: ReminderSettings) {
  try {
    const mode = await loadReminderMode();
    const lastFeed = entries.find((e) => e.kind === 'feed')?.startAt;
    await rescheduleFeedReminder(mode.serverPush ? undefined : lastFeed, reminder, mode.notOnNightDuty);
  } catch {
    // 알림을 못 맞춰도 기록은 남아 있어요.
  }
}

export function registerTask(): void {
  registerWidgetTaskHandler(handleTask);
}

/** 앱에서 기록이나 설정이 바뀌면 홈 화면 위젯도 바로 새로 그려요. */
export async function drawAll(entries: LogEntry[], reminder: ReminderSettings): Promise<void> {
  await requestWidgetUpdate({
    widgetName: WIDGET_NAME,
    renderWidget: (info) => renderLogWidget(buildSnapshot(entries, reminder, Date.now()), info),
  });
}

export async function countWidgets(): Promise<number> {
  return (await getWidgetInfo(WIDGET_NAME)).length;
}

export function pinWidget(): Promise<boolean> {
  return requestPinWidget({ widgetName: WIDGET_NAME });
}

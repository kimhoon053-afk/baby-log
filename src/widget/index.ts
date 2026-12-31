import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import type { ReminderSettings } from '../reminders';
import type { LogEntry } from '../types';

// 위젯은 안드로이드에 진짜 앱으로 설치했을 때만 있어요.
// Expo Go 미리보기와 웹에서는 위젯 부품을 아예 불러오지 않아서, 앱이 멈추지 않아요.
export const widgetSupported =
  Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

const load = () => require('./task') as typeof import('./task');

export function registerWidget(): void {
  if (widgetSupported) load().registerTask();
}

export async function updateWidget(entries: LogEntry[], reminder: ReminderSettings): Promise<void> {
  if (widgetSupported) await load().drawAll(entries, reminder);
}

/** 홈 화면에 위젯이 이미 있는지 */
export async function hasWidget(): Promise<boolean> {
  return widgetSupported && (await load().countWidgets()) > 0;
}

/** 휴대폰의 '위젯 추가' 창을 띄워요. 띄울 수 없는 휴대폰이면 false. */
export async function addWidget(): Promise<boolean> {
  return widgetSupported && (await load().pinWidget());
}

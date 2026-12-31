import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { durationLabel, timeLabel } from './format';

// 수유 알림: 마지막 수유 시각 + 정해 둔 간격이 되면 휴대폰에 알림을 띄웁니다.
// 그때까지도 수유 기록이 없으면 30분 뒤에 한 번 더 알려 줍니다.
// "밤에는 조용히"를 켜 두면 밤 10시~아침 7시 사이 알림은 소리·진동 없이 옵니다.

export type ReminderSettings = {
  enabled: boolean;
  intervalMin: number;
  quietNight: boolean;
  /** 밤 10시~아침 7시에 화면을 어둡게 */
  nightScreen: boolean;
};

export const DEFAULT_REMINDER: ReminderSettings = {
  enabled: true,
  intervalMin: 180,
  quietNight: true,
  nightScreen: false,
};

export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 7;
const FOLLOW_UP_MIN = 30;

const KEY = 'baby-log/reminder/v1';
const IDS = ['feed-reminder', 'feed-reminder-late'];
const CH_SOUND = 'feed';
const CH_QUIET = 'feed-quiet';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function loadReminder(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_REMINDER, ...JSON.parse(raw) } : DEFAULT_REMINDER;
  } catch {
    return DEFAULT_REMINDER;
  }
}

export async function saveReminder(s: ReminderSettings): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
}

const MODE_KEY = 'baby-log/reminder-mode/v1';

/** 앱이 마지막으로 정한 알림 방식. 위젯이 앱 없이 알림을 다시 맞출 때 써요. */
export type ReminderMode = { serverPush: boolean; notOnNightDuty: boolean };

export async function loadReminderMode(): Promise<ReminderMode> {
  try {
    const raw = await AsyncStorage.getItem(MODE_KEY);
    if (raw) return JSON.parse(raw) as ReminderMode;
  } catch {
    // 아래 기본값을 써요.
  }
  return { serverPush: false, notOnNightDuty: false };
}

export async function saveReminderMode(m: ReminderMode): Promise<void> {
  await AsyncStorage.setItem(MODE_KEY, JSON.stringify(m));
}

/** 알림을 보내도 되는지 휴대폰에 물어봅니다. 허락하면 true. */
export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

// 알림에서 바로 기록하는 버튼 (앱이 열리면서 기록돼요)
export const FEED_CATEGORY = 'feed-reminder';
export const ACTION_BREAST = 'fed-breast';
export const ACTION_FORMULA = 'fed-formula';

let categoryReady = false;
export async function ensureFeedCategory() {
  if (categoryReady || Platform.OS === 'web') return;
  try {
    await Notifications.setNotificationCategoryAsync(FEED_CATEGORY, [
      { identifier: ACTION_BREAST, buttonTitle: '🤱 모유 먹였어요', options: { opensAppToForeground: true } },
      { identifier: ACTION_FORMULA, buttonTitle: '🍼 분유 먹였어요', options: { opensAppToForeground: true } },
    ]);
    categoryReady = true;
  } catch {
    // 버튼이 없어도 알림은 그대로 와요.
  }
}

let channelsReady = false;
export async function ensureChannels() {
  if (channelsReady || Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CH_SOUND, {
    name: '수유 알림',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 300, 200, 300],
  });
  await Notifications.setNotificationChannelAsync(CH_QUIET, {
    name: '수유 알림 (밤, 무음)',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
  });
  channelsReady = true;
}

export function isQuietTime(d: Date): boolean {
  const h = d.getHours();
  return h >= QUIET_START_HOUR || h < QUIET_END_HOUR;
}

/** 다음 수유 예정 시각 (ms). 기록이 없거나 알림이 꺼져 있으면 null. */
export function nextFeedAt(lastFeedIso: string | undefined, s: ReminderSettings): number | null {
  if (!lastFeedIso || !s.enabled) return null;
  return new Date(lastFeedIso).getTime() + s.intervalMin * 60000;
}

/** 마지막 수유가 바뀌거나 설정이 바뀔 때마다 불러서 알림 예약을 새로 맞춥니다. */
export async function rescheduleFeedReminder(
  lastFeedIso: string | undefined,
  s: ReminderSettings,
  /** 밤 당번이 다른 사람이면 true: 밤(10시~7시) 알림은 이 휴대폰에서 울리지 않아요 */
  notOnNightDuty = false,
): Promise<void> {
  if (Platform.OS === 'web') return;
  for (const id of IDS) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
  const due = nextFeedAt(lastFeedIso, s);
  if (due === null) return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await ensureChannels();
  await ensureFeedCategory();

  const lastLabel = timeLabel(lastFeedIso!);
  const plan = [
    {
      id: IDS[0],
      at: due,
      title: '🍼 수유할 시간이에요',
      body: `마지막 수유(${lastLabel}) 후 ${durationLabel(s.intervalMin * 60000)}이 지났어요.`,
    },
    {
      id: IDS[1],
      at: due + FOLLOW_UP_MIN * 60000,
      title: '🍼 아직 수유 기록이 없어요',
      body: `마지막 수유(${lastLabel}) 후 ${durationLabel((s.intervalMin + FOLLOW_UP_MIN) * 60000)}이 지났어요.`,
    },
  ];

  for (const p of plan) {
    if (p.at <= Date.now() + 5000) continue;
    if (notOnNightDuty && isQuietTime(new Date(p.at))) continue;
    const quiet = s.quietNight && isQuietTime(new Date(p.at));
    await Notifications.scheduleNotificationAsync({
      identifier: p.id,
      content: {
        title: p.title,
        body: p.body,
        sound: quiet ? false : 'default',
        categoryIdentifier: FEED_CATEGORY,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: p.at,
        channelId: quiet ? CH_QUIET : CH_SOUND,
      },
    });
  }
}

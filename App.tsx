import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';

import {
  DEFAULT_REMINDER,
  ensurePermission,
  isQuietTime,
  loadReminder,
  rescheduleFeedReminder,
  saveReminder,
  saveReminderMode,
  type ReminderSettings,
} from './src/reminders';
import { syncPushDevice } from './src/push';
import AlarmScreen from './src/screens/AlarmScreen';
import Onboarding from './src/components/Onboarding';
import Paywall from './src/components/Paywall';
import { PremiumProvider } from './src/premium';
import GrowthScreen from './src/screens/GrowthScreen';
import { DEFAULT_FEEDBACK, loadFeedback, saveFeedback, type ButtonFeedback } from './src/sounds';
import LogScreen from './src/screens/LogScreen';
import StatsScreen from './src/screens/StatsScreen';
import { subscribeLogs } from './src/cloudStore';
import { fetchNightDuty, loadFamily, setNightDuty, type Family } from './src/family';
import { recordFromNotification } from './src/quickLog';
import FamilyScreen from './src/screens/FamilyScreen';
import { localStore } from './src/storage';
import { LOCAL_BABY_ID, storeFor } from './src/store';
import { C } from './src/theme';
import { updateWidget } from './src/widget';
import type { LogEntry } from './src/types';

type Tab = 'log' | 'stats' | 'growth' | 'alarm' | 'family';

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" />
        <Main />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Main() {
  const [tab, setTab] = useState<Tab>('log');
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [now, setNow] = useState(Date.now());
  const [reminder, setReminder] = useState<ReminderSettings>(DEFAULT_REMINDER);
  const [reminderLoaded, setReminderLoaded] = useState(false);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'unknown'>('unknown');

  const [feedback, setFeedback] = useState<ButtonFeedback>(DEFAULT_FEEDBACK);
  const [family, setFamily] = useState<Family | null>(null);
  const [familyLoaded, setFamilyLoaded] = useState(false);
  const ctx = useMemo(() => storeFor(family), [family]);

  // 기록을 한 번이라도 제대로 불러온 저장소. 그 전에는 위젯을 빈 내용으로 덮어쓰지 않아요.
  const [loadedCtx, setLoadedCtx] = useState<typeof ctx | null>(null);

  const reload = useCallback(async () => {
    try {
      setEntries(await ctx.store.list(ctx.babyId));
      setLoadedCtx(ctx);
    } catch {
      // 인터넷이 끊긴 경우 등: 지금 보이는 기록을 그대로 둡니다.
    }
  }, [ctx]);

  const loadLocalEntries = useCallback(() => localStore.list(LOCAL_BABY_ID), []);

  useEffect(() => {
    loadFamily().then((f) => {
      setFamily(f);
      setFamilyLoaded(true);
    });
  }, []);

  // 저장소가 바뀌면 (혼자 ↔ 가족) 기록을 다시 불러오고,
  // 가족 공유 중이면 다른 가족의 기록 변화를 실시간으로 받습니다.
  useEffect(() => {
    if (!familyLoaded) return;
    reload();
    const unsub = family ? subscribeLogs(family.babyId, () => reload()) : () => {};
    const appSub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setNow(Date.now());
        reload();
      }
    });
    return () => {
      unsub();
      appSub.remove();
    };
  }, [family, familyLoaded, reload]);

  const askPermission = useCallback(async () => {
    const ok = await ensurePermission();
    setPermission(ok ? 'granted' : 'denied');
  }, []);

  useEffect(() => {
    loadFeedback().then(setFeedback);
    loadReminder().then((s) => {
      setReminder(s);
      setReminderLoaded(true);
      if (s.enabled) askPermission();
    });
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [askPermission]);

  // 진짜 앱 + 가족 공유 중이면 서버가 가족 모두에게 알림을 보내요 (서버 푸시).
  const [serverPush, setServerPush] = useState(false);
  useEffect(() => {
    if (!reminderLoaded) return;
    let alive = true;
    syncPushDevice(family, reminder).then((ok) => alive && setServerPush(ok));
    return () => {
      alive = false;
    };
  }, [family, reminder, reminderLoaded, permission]);

  // 밤 당번 (가족 공유 중일 때만). 밤에는 당번 휴대폰에만 알림이 울려요.
  const [nightDuty, setNightDutyState] = useState<string | null>(null);
  useEffect(() => {
    if (!family) {
      setNightDutyState(null);
      return;
    }
    fetchNightDuty(family.babyId).then(setNightDutyState);
  }, [family, tab]);
  const changeNightDuty = async (userId: string | null) => {
    if (!family) return;
    const before = nightDuty;
    setNightDutyState(userId);
    if (!(await setNightDuty(family, userId))) {
      setNightDutyState(before);
      Alert.alert('바꾸지 못했어요', '인터넷 연결을 확인해 주세요. (처음이라면 서버 설정 파일을 먼저 실행해야 해요)');
    }
  };
  const notOnNightDuty = !!family && !!nightDuty && nightDuty !== family.userId;

  // 그 밖에는 휴대폰 안에서 알림을 예약해요. 마지막 수유나 설정이 바뀌면 다시 맞춥니다.
  const lastFeedIso = entries.find((e) => e.kind === 'feed')?.startAt;
  useEffect(() => {
    if (!reminderLoaded || Platform.OS === 'web') return;
    saveReminderMode({ serverPush, notOnNightDuty }).catch(() => {});
    rescheduleFeedReminder(serverPush ? undefined : lastFeedIso, reminder, notOnNightDuty).catch(() => {});
  }, [lastFeedIso, reminder, reminderLoaded, permission, serverPush, notOnNightDuty]);

  // 기록이나 수유 간격이 바뀌면 홈 화면 위젯도 새로 그려요.
  useEffect(() => {
    if (loadedCtx !== ctx || !reminderLoaded) return;
    updateWidget(entries, reminder).catch(() => {});
  }, [entries, reminder, reminderLoaded, loadedCtx, ctx]);

  // 알림을 눌러 앱을 열면 기록 화면으로 가고, "먹였어요" 버튼을 눌렀으면 바로 기록해요.
  const response = Platform.OS === 'web' ? null : Notifications.useLastNotificationResponse();
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!response || !familyLoaded) return;
    setTab('log');
    const n = response.notification;
    const key = `${n.request.identifier}:${n.date}`;
    recordFromNotification(response.actionIdentifier, key, ctx, Date.now())
      .then((msg) => {
        if (!msg) return;
        Notifications.dismissNotificationAsync(n.request.identifier).catch(() => {});
        setNow(Date.now());
        reload();
        setNotice(msg);
        setTimeout(() => setNotice(null), 4000);
      })
      .catch(() => setNotice('기록하지 못했어요. 인터넷 연결을 확인해 주세요.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, familyLoaded]);

  // 밤 화면: 밤 10시~아침 7시에는 화면 전체를 살짝 어둡게 해요.
  const dim = reminder.nightScreen && isQuietTime(new Date(now));

  const changeReminder = (s: ReminderSettings) => {
    setReminder(s);
    saveReminder(s);
  };

  return (
    <PremiumProvider family={family}>
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {tab === 'log' && (
          <LogScreen
            entries={entries}
            reload={reload}
            now={now}
            setNow={setNow}
            reminder={reminder}
            onOpenAlarm={() => setTab('alarm')}
            ctx={ctx}
            title={family ? `${family.babyName} 기록` : '아기 기록'}
            feedback={feedback}
          />
        )}
        {tab === 'stats' && (
          <StatsScreen entries={entries} now={now} babyName={family ? family.babyName : '우리 아기'} />
        )}
        {tab === 'growth' && <GrowthScreen now={now} babyName={family ? family.babyName : '아기 기록'} />}
        {tab === 'alarm' && (
          <AlarmScreen
            settings={reminder}
            onChange={changeReminder}
            permission={permission}
            onAskPermission={askPermission}
            lastFeedIso={lastFeedIso}
            now={now}
            feedback={feedback}
            onFeedbackChange={(f) => {
              setFeedback(f);
              saveFeedback(f);
            }}
            family={family}
            nightDuty={nightDuty}
            onNightDutyChange={changeNightDuty}
          />
        )}
        {tab === 'family' && (
          <FamilyScreen
            family={family}
            onFamilyChange={(f) => {
              setEntries([]);
              setFamily(f);
              if (f) setTab('log');
            }}
            loadLocalEntries={loadLocalEntries}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        <TabButton icon="📝" label="기록" active={tab === 'log'} onPress={() => setTab('log')} />
        <TabButton icon="📊" label="통계" active={tab === 'stats'} onPress={() => setTab('stats')} />
        <TabButton icon="📏" label="성장" active={tab === 'growth'} onPress={() => setTab('growth')} />
        <TabButton icon="⏰" label="알림" active={tab === 'alarm'} onPress={() => setTab('alarm')} />
        <TabButton icon="👨‍👩‍👧" label="가족" active={tab === 'family'} onPress={() => setTab('family')} />
      </View>

      {notice && (
        <View style={styles.notice} pointerEvents="none">
          <Text style={styles.noticeText}>✅ {notice}</Text>
        </View>
      )}
      {dim && <View style={styles.dim} pointerEvents="none" />}

      <Paywall />
      <Onboarding onOpenFamily={() => setTab('family')} />
    </View>
    </PremiumProvider>
  );
}

function TabButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.tabBtn}>
      <Text style={[styles.tabIcon, !active && { opacity: 0.45 }]}>{icon}</Text>
      <Text style={[styles.tabLabel, active && styles.tabLabelOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: C.line,
    backgroundColor: C.card,
    paddingTop: 6,
    paddingBottom: 6,
  },
  dim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20, 12, 40, 0.45)' },
  notice: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    backgroundColor: C.text,
    borderRadius: 14,
    padding: 14,
  },
  noticeText: { color: '#fff', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  tabIcon: { fontSize: 22 },
  tabLabel: { fontSize: 12, color: C.sub, marginTop: 2, fontWeight: '600' },
  tabLabelOn: { color: C.text, fontWeight: '800' },
});

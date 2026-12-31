import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { C } from '../theme';
import { addWidget, hasWidget, widgetSupported } from '../widget';

const DISMISSED_KEY = 'baby-log/widget-card-dismissed/v1';

async function openPin() {
  const ok = await addWidget().catch(() => false);
  if (!ok) {
    Alert.alert('직접 추가해 주세요', '홈 화면 빈 곳을 길게 누르고 → 위젯 → 꼬물노트를 골라 주세요.');
  }
}

/** 기록 화면 위쪽의 안내. 위젯이 이미 있거나 한 번 닫으면 다시 안 보여요. */
export function WidgetTip() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!widgetSupported) return;
    Promise.all([AsyncStorage.getItem(DISMISSED_KEY), hasWidget()]).then(
      ([dismissed, has]) => setShow(!dismissed && !has),
      () => {},
    );
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    AsyncStorage.setItem(DISMISSED_KEY, '1').catch(() => {});
  };
  return (
    <View style={styles.tip}>
      <Text style={styles.tipText}>📱 홈 화면 위젯이 생겼어요. 앱을 열지 않고 바로 기록해요.</Text>
      <View style={styles.tipRow}>
        <Pressable onPress={close} hitSlop={8}>
          <Text style={styles.later}>닫기</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            close();
            openPin();
          }}
          hitSlop={8}
        >
          <Text style={styles.add}>위젯 추가하기</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** 알림 화면의 '홈 화면 위젯' 칸 */
export function WidgetSection() {
  if (!widgetSupported) return null;
  return (
    <View>
      <Text style={styles.section}>📱 홈 화면 위젯</Text>
      <View style={styles.card}>
        <Text style={styles.help}>
          앱을 열지 않고 홈 화면에서 마지막 수유 시각을 보고 바로 기록해요. 다른 가족이 적은 기록은 30분마다 또는
          위젯의 새로고침을 누르면 보여요.
        </Text>
        <Pressable onPress={openPin} style={styles.btn}>
          <Text style={styles.btnText}>위젯 추가하기</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tip: { backgroundColor: C.sleep, borderRadius: 16, padding: 14, marginBottom: 10 },
  tipText: { fontSize: 14, fontWeight: '600', color: C.text, lineHeight: 20 },
  tipRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20, marginTop: 10 },
  later: { fontSize: 14, fontWeight: '700', color: C.sub },
  add: { fontSize: 14, fontWeight: '800', color: C.sleepDeep },
  section: { fontSize: 15, fontWeight: '700', color: C.sub, marginTop: 22, marginBottom: 8 },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.line },
  help: { fontSize: 13, color: C.sub, lineHeight: 19 },
  btn: { backgroundColor: C.sleep, borderRadius: 14, paddingVertical: 12, alignItems: 'center', marginTop: 12 },
  btnText: { color: C.sleepDeep, fontSize: 15, fontWeight: '800' },
});

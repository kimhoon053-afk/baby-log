import Constants from 'expo-constants';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { CONTACT_EMAIL, COMPANY_URL, PRIVACY_URL } from '../config';
import { C } from '../theme';

const packageName = Constants.expoConfig?.android?.package;

const LINKS: { label: string; url: string }[] = [
  { label: '개인정보처리방침', url: PRIVACY_URL },
  { label: '문의하기', url: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('[꼬물노트] 문의')}` },
  { label: '구독 관리·해지', url: `https://play.google.com/store/account/subscriptions?package=${packageName}` },
  { label: '사업자 정보 (모아랩)', url: COMPANY_URL },
];

/** 가족 화면 맨 아래의 앱 정보: 개인정보처리방침, 문의, 구독 해지, 사업자 정보 */
export default function AppInfo() {
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>앱 정보</Text>
      <View style={styles.card}>
        {LINKS.map((l) => (
          <Pressable key={l.label} onPress={() => Linking.openURL(l.url).catch(() => {})} style={styles.row}>
            <Text style={styles.label}>{l.label}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        ))}
        <Text style={styles.version}>
          꼬물노트 {Constants.expoConfig?.version} · {CONTACT_EMAIL}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 32 },
  title: { fontSize: 15, fontWeight: '700', color: C.sub, marginBottom: 8 },
  card: { backgroundColor: C.card, borderRadius: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  label: { fontSize: 15, color: C.text, fontWeight: '600' },
  arrow: { fontSize: 20, color: C.sub },
  version: { fontSize: 12, color: C.sub, paddingVertical: 12, textAlign: 'center' },
});

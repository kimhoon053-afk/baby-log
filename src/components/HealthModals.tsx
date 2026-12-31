import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { agoLabel, medLabel, timeLabel } from '../format';
import { clampTemp, FEVER_C, lastMed, MED_NAME_MAX, MED_UNITS, medChoices, round1 } from '../health';
import { C } from '../theme';
import type { LogEntry, MedUnit } from '../types';

// 체온 재기 창과 약 먹이기 창입니다.

const TEMP_PRESETS = [36.5, 37, 37.5, 38, 38.5, 39];
const DEFAULT_TEMP = 36.5;

/** 방금 한 일이 아니라 조금 전 일도 적을 수 있게 */
const WHEN: [number, string][] = [
  [0, '지금'],
  [10, '10분 전'],
  [30, '30분 전'],
  [60, '1시간 전'],
  [120, '2시간 전'],
];

export type TempInput = { tempC: number; minutesAgo: number };
export type MedInput = { medName: string; medAmount?: number; medUnit?: MedUnit; minutesAgo: number };

export function TempModal({
  visible,
  now,
  onCancel,
  onSave,
}: {
  visible: boolean;
  now: number;
  onCancel: () => void;
  onSave: (v: TempInput) => void;
}) {
  const [temp, setTemp] = useState(DEFAULT_TEMP);
  const [ago, setAgo] = useState(0);
  useEffect(() => {
    if (!visible) return;
    setTemp(DEFAULT_TEMP);
    setAgo(0);
  }, [visible]);
  const fever = temp >= FEVER_C;

  return (
    <Sheet visible={visible} title="🌡️ 체온이 몇 도인가요?" onCancel={onCancel} onSave={() => onSave({ tempC: temp, minutesAgo: ago })}>
      <Stepper
        text={`${temp.toFixed(1)}℃`}
        color={fever ? C.danger : C.text}
        onMinus={() => setTemp(clampTemp(temp - 0.1))}
        onPlus={() => setTemp(clampTemp(temp + 0.1))}
      />
      <Chips items={TEMP_PRESETS.map((p) => [p, p.toFixed(1)])} value={temp} onPick={setTemp} />
      {fever && (
        <Text style={styles.fever}>
          38℃ 이상이면 열이 있는 거예요. 생후 3개월이 안 된 아기라면 바로 병원에 문의해 주세요.
        </Text>
      )}
      <WhenPicker value={ago} onPick={setAgo} now={now} />
    </Sheet>
  );
}

export function MedicineModal({
  visible,
  now,
  entries,
  onCancel,
  onSave,
}: {
  visible: boolean;
  now: number;
  entries: LogEntry[];
  onCancel: () => void;
  onSave: (v: MedInput) => void;
}) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [unit, setUnit] = useState<MedUnit>('ml');
  const [ago, setAgo] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setName('');
    setAmount(0);
    setUnit('ml');
    setAgo(0);
  }, [visible]);

  // 고른 약을 전에 먹인 적이 있으면 그때 적은 양을 그대로 불러와요.
  const pick = (n: string) => {
    setName(n);
    const last = lastMed(entries, n);
    setAmount(last?.medAmount ?? 0);
    setUnit(last?.medUnit ?? 'ml');
  };

  const trimmed = name.trim();
  const last = trimmed ? lastMed(entries, trimmed) : undefined;
  const step = unit === 'ml' ? 0.5 : 1;

  return (
    <Sheet
      visible={visible}
      title="💊 어떤 약을 먹였나요?"
      onCancel={onCancel}
      disabled={!trimmed}
      onSave={() =>
        onSave({
          medName: trimmed,
          medAmount: amount > 0 ? amount : undefined,
          medUnit: amount > 0 ? unit : undefined,
          minutesAgo: ago,
        })
      }
    >
      <View style={{ height: 14 }} />
      <Chips items={medChoices(entries).map((n) => [n, n])} value={name} onPick={pick} />
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="약 이름 직접 쓰기"
        placeholderTextColor={C.sub}
        maxLength={MED_NAME_MAX}
        style={styles.input}
      />
      {last && (
        <Text style={styles.lastMed}>
          마지막: {medLabel(last)} · {timeLabel(last.startAt)} ({agoLabel(last.startAt, now)})
        </Text>
      )}
      <Stepper
        text={amount > 0 ? `${amount}${unit}` : '양 안 적기'}
        small={amount === 0}
        onMinus={() => setAmount(Math.max(0, round1(amount - step)))}
        onPlus={() => setAmount(Math.min(100, round1(amount + step)))}
      />
      <Chips
        items={MED_UNITS.map((u) => [u, u])}
        value={unit}
        onPick={(u) => {
          setUnit(u);
          if (u !== 'ml') setAmount(Math.ceil(amount));
        }}
      />
      <WhenPicker value={ago} onPick={setAgo} now={now} />
    </Sheet>
  );
}

function WhenPicker({ value, onPick, now }: { value: number; onPick: (n: number) => void; now: number }) {
  return (
    <View style={{ marginTop: 18 }}>
      <Text style={styles.when}>
        언제였나요?{value > 0 ? ` · ${timeLabel(new Date(now - value * 60000).toISOString())}` : ''}
      </Text>
      <Chips items={WHEN} value={value} onPick={onPick} />
    </View>
  );
}

function Chips<T extends string | number>({
  items,
  value,
  onPick,
}: {
  items: [T, string][];
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {items.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable key={String(v)} onPress={() => onPick(v)} style={[styles.chip, on && styles.chipOn]}>
            <Text style={[styles.chipText, on && { color: '#fff' }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({
  text,
  color = C.text,
  small,
  onMinus,
  onPlus,
}: {
  text: string;
  color?: string;
  small?: boolean;
  onMinus: () => void;
  onPlus: () => void;
}) {
  return (
    <View style={styles.stepper}>
      <Pressable style={styles.stepBtn} onPress={onMinus} accessibilityLabel="줄이기">
        <Text style={styles.stepText}>−</Text>
      </Pressable>
      <Text style={[styles.value, { color }, small && styles.valueSmall]}>{text}</Text>
      <Pressable style={styles.stepBtn} onPress={onPlus} accessibilityLabel="늘리기">
        <Text style={styles.stepText}>+</Text>
      </Pressable>
    </View>
  );
}

function Sheet({
  visible,
  title,
  disabled,
  onCancel,
  onSave,
  children,
}: {
  visible: boolean;
  title: string;
  disabled?: boolean;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={onCancel} />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
            <Text style={styles.title}>{title}</Text>
            {children}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable style={[styles.actionBtn, { backgroundColor: C.line }]} onPress={onCancel}>
              <Text style={styles.actionText}>취소</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { backgroundColor: C.healthDeep, flex: 2 }, disabled && { opacity: 0.4 }]}
              onPress={onSave}
              disabled={disabled}
            >
              <Text style={[styles.actionText, { color: '#fff' }]}>기록하기</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, minHeight: 40, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    backgroundColor: C.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    flexShrink: 1,
  },
  title: { fontSize: 19, fontWeight: '800', color: C.text, textAlign: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 18 },
  stepBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: C.health,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 30, fontWeight: '700', color: C.healthDeep },
  value: { fontSize: 36, fontWeight: '800', minWidth: 160, textAlign: 'center' },
  valueSmall: { fontSize: 20, fontWeight: '700', color: C.sub },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: C.line },
  chipOn: { backgroundColor: C.healthDeep, borderColor: C.healthDeep },
  chipText: { fontSize: 15, fontWeight: '600', color: C.text },
  fever: { color: C.danger, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 14 },
  input: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    color: C.text,
    marginTop: 12,
  },
  lastMed: { color: C.healthDeep, fontSize: 14, fontWeight: '600', marginTop: 10, textAlign: 'center' },
  when: { color: C.sub, fontSize: 14, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: { flex: 1, paddingVertical: 16, borderRadius: 16, alignItems: 'center' },
  actionText: { fontSize: 17, fontWeight: '700', color: C.text },
});

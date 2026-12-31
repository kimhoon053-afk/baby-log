import type { LogEntry, MedUnit } from './types';

// 체온·투약 기록에 쓰는 값들입니다.
// 약의 용량은 앱이 계산하거나 추천하지 않아요. 보호자가 먹인 그대로 적기만 해요.

/** 이 온도부터 '열이 있음'으로 표시해요. */
export const FEVER_C = 38;
export const TEMP_MIN = 34;
export const TEMP_MAX = 42;

export const MED_UNITS: MedUnit[] = ['ml', '방울', '포', '알'];
export const MED_NAME_MAX = 40;

const DEFAULT_MEDS = ['해열제', '감기약', '항생제', '유산균', '비타민D'];

/** 약 이름 고르기에 보여 줄 목록: 최근에 먹인 약 먼저, 그다음 자주 쓰는 약 */
export function medChoices(entries: LogEntry[]): string[] {
  const recent = entries.filter((e) => e.kind === 'medicine' && e.medName).map((e) => e.medName!);
  return [...new Set([...recent, ...DEFAULT_MEDS])].slice(0, 8);
}

/** 그 약을 마지막으로 먹인 기록 (entries 는 최근 것부터) */
export function lastMed(entries: LogEntry[], name: string): LogEntry | undefined {
  return entries.find((e) => e.kind === 'medicine' && e.medName === name);
}

/** 0.1 씩 더해도 37.300000004 처럼 되지 않게 */
export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function clampTemp(n: number): number {
  return round1(Math.min(TEMP_MAX, Math.max(TEMP_MIN, n)));
}

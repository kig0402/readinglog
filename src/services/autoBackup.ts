// 매월 1일 자동 JSON 덮어쓰기 백업 (미디어로그)
//
// - Android 앱(신규 APK): window.ReadingLogNative.saveBackupJSON(folder, fileName, content)
//   → Download/MediaLog/medialog-latest-backup.json 으로 기존 사본을 지우고 다시 써서 항상 최신 1벌만 유지
// - 브라우저/구 APK: 자동 실행은 하지 않고, 수동 1탭 버튼에서만 일반 다운로드로 폴백
// - 빈 데이터(등록 작품 0권) 덮어쓰기 금지 · 같은 달(Asia/Seoul YYYY-MM) 중복 실행 금지

import { ReadingAiLog, ReadingBackupPayload, ReadingBook, ReadingSettings } from '../types/reading';
import { buildReadingBackupPayload } from './backup';

export const AUTO_BACKUP_FOLDER = 'MediaLog';
export const AUTO_BACKUP_FILE = 'medialog-latest-backup.json';
export const AUTO_BACKUP_PATH = `Download/${AUTO_BACKUP_FOLDER}/${AUTO_BACKUP_FILE}`;

const LS_LAST_MONTH = 'lastAutoBackupMonth';
const LS_ENABLED = 'autoBackupEnabled';
const LS_LAST_AT = 'lastAutoBackupAt';

export interface AutoBackupState {
  enabled: boolean;
  lastMonth: string;
  lastAt: string;
}

/** Asia/Seoul(UTC+9 고정) 기준 현재 연-월 "YYYY-MM" */
export function currentSeoulMonth(now: Date = new Date()): string {
  const seoul = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return `${seoul.getUTCFullYear()}-${String(seoul.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** localStorage에서 자동 백업 설정을 읽는다. 스위치는 기본 ON(값이 없으면 켜짐). */
export function loadAutoBackupState(): AutoBackupState {
  let enabled = true;
  let lastMonth = '';
  let lastAt = '';
  try {
    const rawEnabled = localStorage.getItem(LS_ENABLED);
    if (rawEnabled === '0' || rawEnabled === 'false') enabled = false;
    lastMonth = localStorage.getItem(LS_LAST_MONTH) || '';
    lastAt = localStorage.getItem(LS_LAST_AT) || '';
  } catch {
    // ignore
  }
  return { enabled, lastMonth, lastAt };
}

export function saveAutoBackupEnabled(enabled: boolean): AutoBackupState {
  try {
    localStorage.setItem(LS_ENABLED, enabled ? '1' : '0');
  } catch {
    // ignore
  }
  return loadAutoBackupState();
}

/** 자동 백업이 성공했을 때만 호출: 이번 달 실행 기록 + 최근 일시 저장 */
export function markAutoBackupDone(month: string, iso: string): AutoBackupState {
  try {
    localStorage.setItem(LS_LAST_MONTH, month);
    localStorage.setItem(LS_LAST_AT, iso);
  } catch {
    // ignore
  }
  return loadAutoBackupState();
}

/** 실제 기록(등록된 작품)이 1건 이상인지 — 빈 데이터 백업 방지 가드 */
export function hasBackupRecords(books: ReadingBook[]): boolean {
  return Array.isArray(books) && books.length > 0;
}

export function buildAutoBackupPayload(
  books: ReadingBook[],
  aiLogs: ReadingAiLog[],
  settings: ReadingSettings,
  now: Date = new Date()
): ReadingBackupPayload {
  return buildReadingBackupPayload(books, aiLogs, settings, now);
}

export function buildAutoBackupJson(
  books: ReadingBook[],
  aiLogs: ReadingAiLog[],
  settings: ReadingSettings
): string {
  return JSON.stringify(buildAutoBackupPayload(books, aiLogs, settings), null, 2);
}

type NativeBackupFn = (folder: string, fileName: string, content: string) => boolean;

export function nativeAutoBackupBridge(): NativeBackupFn | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.ReadingLogNative;
  if (!bridge || typeof bridge.saveBackupJSON !== 'function') return null;
  return bridge.saveBackupJSON.bind(bridge);
}

/** 네이티브 Download/MediaLog/ 덮어쓰기 저장. 성공하면 true. */
export function writeAutoBackupNative(json: string): boolean {
  const save = nativeAutoBackupBridge();
  if (!save) return false;
  try {
    return save(AUTO_BACKUP_FOLDER, AUTO_BACKUP_FILE, json) === true;
  } catch {
    return false;
  }
}

/** 브라우저/구 APK 폴백: 일반 파일 다운로드 */
export function downloadAutoBackupInBrowser(fileName: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatAutoBackupTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

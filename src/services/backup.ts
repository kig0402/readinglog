import { ReadingAiLog, ReadingBackupPayload, ReadingBook, ReadingSettings } from '../types/reading';
import { normalizeBook } from '../utils/readingUtils';

/** 전체 독서 기록 JSON 백업 페이로드 (수동 내보내기 · 매월 1일 자동 덮어쓰기 백업 공용) */
export function buildReadingBackupPayload(
  books: ReadingBook[],
  aiLogs: ReadingAiLog[],
  settings: ReadingSettings,
  now: Date = new Date()
): ReadingBackupPayload {
  return {
    version: 2,
    exportedAt: now.toISOString(),
    app: 'MediaLog',
    books,
    aiLogs,
    settings: {
      theme: settings.theme,
      fontSize: settings.fontSize,
      defaultPersona: settings.defaultPersona,
      defaultSpoilerFree: settings.defaultSpoilerFree,
      customGenres: settings.customGenres,
      yes24ApiKey: settings.yes24ApiKey,
      geminiApiKey: settings.geminiApiKey,
      tmdbApiKey: settings.tmdbApiKey,
      bookSearchProxyUrl: settings.bookSearchProxyUrl,
    },
  };
}

export function exportReadingBackup(
  books: ReadingBook[],
  aiLogs: ReadingAiLog[],
  settings: ReadingSettings
): { filename: string; usedNative: boolean } {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const filename = `medialog-backup-${stamp}.json`;

  const payload: ReadingBackupPayload = buildReadingBackupPayload(books, aiLogs, settings, now);

  const json = JSON.stringify(payload, null, 2);

  // Android Native Downloads folder direct save
  if (
    window.ReadingLogNative &&
    typeof window.ReadingLogNative.saveTextFile === 'function'
  ) {
    const ok = window.ReadingLogNative.saveTextFile(filename, 'application/json', json);
    if (ok) {
      return { filename, usedNative: true };
    }
  }

  // Browser Blob download
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { filename, usedNative: false };
}

export function parseBackupJson(rawText: string): ReadingBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('올바른 JSON 백업 파일이 아닙니다.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('백업 데이터 형식이 올바르지 않습니다.');
  }

  const obj = parsed as Partial<ReadingBackupPayload>;
  if (!Array.isArray(obj.books)) {
    throw new Error('도서 기록(books) 목록을 찾을 수 없는 백업 파일입니다.');
  }

  const books: ReadingBook[] = obj.books
    .filter((b): b is ReadingBook => Boolean(b && typeof b === 'object' && b.id && b.title))
    .map((b) => normalizeBook(b));
  const aiLogs: ReadingAiLog[] = Array.isArray(obj.aiLogs)
    ? obj.aiLogs.filter(
        (l): l is ReadingAiLog => Boolean(l && typeof l === 'object' && l.id && l.bookId)
      )
    : [];

  return {
    version: Number(obj.version || 1),
    exportedAt: obj.exportedAt || new Date().toISOString(),
    app: 'ReadingLog',
    books,
    aiLogs,
    settings: obj.settings,
  };
}

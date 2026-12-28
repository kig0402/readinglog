export type BookType = 'literature' | 'nonfiction';
export type BookStatus = 'reading' | 'completed' | 'dropped';
export type ThemeMode = 'system' | 'light' | 'dark';
export type FontSizeMode = 'normal' | 'large' | 'xlarge';
export type AiPersona = 'warm_partner' | 'sharp_questioner';
export type MainTab = 'reading' | 'calendar' | 'archive' | 'watcha';

export interface CharacterNote {
  id: string;
  name: string;
  role: string;
}

export interface EventLog {
  id: string;
  location: string; // e.g., "p.45" or "3장"
  summary: string;
  createdAt: number;
}

export interface ChapterNote {
  id: string;
  title: string;
  summary: string;
  thoughts: string;
  order: number;
}

export interface QuoteNote {
  id: string;
  page: string;
  text: string;
  memo?: string;
  createdAt: number;
}

export interface ReadingBook {
  id: string;
  type: BookType;
  status: BookStatus;

  // Book metadata (Aladin API or manual)
  title: string;
  author: string;
  publisher: string;
  genre: string;
  coverUrl: string;
  isbn13: string;
  totalPages: number | null;
  rawToc: string;

  // Dates & status metadata
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD (completed)
  rating: number | null; // 0.5 ~ 5.0 (nullable, optional for dropped)
  droppedDate: string | null; // YYYY-MM-DD (dropped)
  droppedPoint: string; // e.g., "p.142 / 3장"
  droppedReason: string;
  resumedCount: number;

  // Literature template fields
  characters: CharacterNote[];
  events: EventLog[];
  fullPlot: string;

  // Non-fiction template fields
  chapters: ChapterNote[];

  // Shared fields
  review: string; // Literature: 나의 감상 / Non-fiction: 최종 전체 요약 & 감상
  quotes: QuoteNote[];

  createdAt: number;
  updatedAt: number;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface ReadingAiLog {
  id: string;
  bookId: string;
  bookTitle: string;
  mode: 'literature_discussion' | 'nonfiction_review';
  persona: AiPersona;
  spoilerFree: boolean;
  summaryTitle: string;
  summaryBody: string;
  messages: AiChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface ReadingSettings {
  theme: ThemeMode;
  fontSize: FontSizeMode;
  yes24ApiKey: string;
  geminiApiKey: string;
  bookSearchProxyUrl: string;
  // Legacy fields kept optional for backward compatibility with existing Firestore docs
  aladinTtbKey?: string;
  aladinProxyUrl?: string;
  defaultPersona: AiPersona;
  defaultSpoilerFree: boolean;
  customGenres: string[];
  updatedAt: number;
}

export type BookSearchSource = 'yes24' | 'google';

export interface BookSearchItem {
  source: BookSearchSource;
  title: string;
  author: string;
  publisher: string;
  pubDate: string;
  description: string;
  isbn: string;
  isbn13: string;
  itemId: string;
  cover: string;
  categoryName: string;
  genre: string;
  suggestedType: BookType;
  totalPages: number | null;
  rawToc: string;
  productUrl?: string;
}

export interface ReadingBackupPayload {
  version: number;
  exportedAt: string;
  app: 'ReadingLog';
  books: ReadingBook[];
  aiLogs: ReadingAiLog[];
  settings?: Partial<ReadingSettings>;
}

export const DEFAULT_GENRES = [
  '세계문학',
  '한국소설',
  '장르소설',
  '시/에세이',
  '인문',
  '철학',
  '역사',
  '사회/정치',
  '과학',
  '경제/경영',
  '자기계발',
  '예술/교양',
  '실용/기타',
];

export const DEFAULT_SETTINGS: ReadingSettings = {
  theme: 'system',
  fontSize: 'normal',
  yes24ApiKey: '',
  geminiApiKey: '',
  bookSearchProxyUrl: '',
  defaultPersona: 'warm_partner',
  defaultSpoilerFree: true,
  customGenres: [],
  updatedAt: 0,
};

declare global {
  interface Window {
    ReadingLogNative?: {
      httpGet?: (url: string, callbackId: string) => void;
      httpGetWithHeaders?: (url: string, headersJson: string, callbackId: string) => void;
      saveTextFile?: (filename: string, mimeType: string, content: string) => boolean;
      setSystemTheme?: (isDark: boolean, bgHex: string) => void;
      isNativeApp?: () => boolean;
      /** 새 APK: 왓챠피디아 전용 최상위 네이티브 WebView(로그인 쿠키 유지) 사용 가능 여부 */
      hasNativeWatcha?: () => boolean;
      /** 새 APK: 네이티브 왓챠피디아 오버레이 열기 (pedia.watcha.com / watcha.com만 허용) */
      openWatchaNative?: (url?: string) => void;
      /** 새 APK: 네이티브 왓챠피디아 오버레이 닫기 */
      closeWatchaNative?: () => void;
    };
    __readingLogNativeCb?: Record<string, (ok: boolean, body: string) => void>;
  }
}

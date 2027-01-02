export type MediaType = 'book' | 'movie' | 'drama' | 'other';
export type BookType = 'literature' | 'nonfiction';
export type BookStatus = 'in_progress' | 'completed' | 'dropped';
export type ThemeMode = 'system' | 'light' | 'dark';
export type FontSizeMode = 'normal' | 'large' | 'xlarge';
export type AiPersona = 'warm_partner' | 'sharp_questioner';
export type MainTab = 'reading' | 'calendar' | 'archive' | 'watcha';

export interface CharacterNote {
  id: string;
  name: string; // 인물명 / 배역명
  role: string; // 특징 / 관계 / 개인 메모
  actorName?: string; // TMDB 배우명 (수정 가능)
  profileUrl?: string; // TMDB 배우 프로필 사진 URL
}

export interface EventLog {
  id: string;
  location: string; // e.g., "p.45", "3장", "오프닝", "45분"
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

/** 드라마 회차별 / 기타 회차·주제별 핵심 내용 메모 */
export interface EpisodeNote {
  id: string;
  seasonNumber?: number;
  episodeNumber?: number;
  title: string;
  airDate?: string;
  summary: string; // 회차별 핵심 내용 · 주요 스토리 메모
  thoughts?: string; // 개인 단상 (선택)
  order: number;
}

export interface TmdbSeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string;
}

export interface QuoteNote {
  id: string;
  page: string;
  text: string;
  memo?: string;
  createdAt: number;
}

/** 단편소설 모음집(단편집)의 단편별 기록 — 편 제목·등장인물·줄거리·한줄 메모 */
export interface ShortStoryNote {
  id: string;
  title: string;
  characters: string; // 등장인물과 특징·관계 (자유 메모, 줄바꿈 가능)
  plot: string; // 이 단편의 줄거리
  memo: string; // 한줄평 · 메모 (선택)
  order: number;
}

export interface ReadingBook {
  id: string;
  /** 미디어 유형 (하위 호환: 없으면 자동으로 'book'으로 취급) */
  mediaType?: MediaType;
  type: BookType;
  status: BookStatus;

  // Metadata (Book: YES24/Google Books, Movie/Drama: TMDB, Other: manual)
  title: string;
  author: string; // 도서: 저자 / 영화: 감독 / 드라마: 연출·크리에이터 / 기타: 제작·창작자
  publisher: string; // 도서: 출판사 / 영상·기타: 플랫폼·제작사·장소
  genre: string;
  coverUrl: string;
  isbn13: string;
  totalPages: number | null;
  rawToc: string;

  // Movie / Drama / Other optional metadata
  releaseDate?: string; // 개봉일 / 첫 방영일 (YYYY-MM-DD)
  overview?: string; // TMDB 기본 줄거리 또는 작품 소개
  runtimeMinutes?: number | null; // 영화 상영시간(분)
  tmdbId?: number | null;
  // 왓챠피디아 평점 JSON 가져오기 연동 (기존 문서 호환을 위해 모두 선택 필드)
  // - watchaId: 왓챠피디아 콘텐츠 ID (재가져오기 시 중복 매칭 1순위)
  // - watchaUrl: 왓챠피디아 콘텐츠 주소
  // - watchaYear: 왓챠피디아 공개 연도 (제목+연도+유형 중복 매칭용)
  watchaId?: string;
  watchaUrl?: string;
  watchaYear?: number;
  seasonCount?: number | null;
  episodeCount?: number | null;
  seasons?: TmdbSeasonSummary[];
  episodes?: EpisodeNote[];

  // Dates & status metadata
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD (completed)
  rating: number | null; // 0.5 ~ 5.0 (nullable, optional for dropped)
  droppedDate: string | null; // YYYY-MM-DD (dropped)
  droppedPoint: string; // e.g., "p.142 / 3장" or "시즌1 4화"
  droppedReason: string;
  resumedCount: number;

  // Literature & Movie/Drama/Other character & event fields
  characters: CharacterNote[];
  events: EventLog[];
  fullPlot: string;

  // Literature sub-format: 단편소설 모음집 (optional for backward compatibility with existing docs)
  // type은 계속 'literature'로 두어 기존 통계·필터·템플릿 분기에 그대로 포함된다.
  isShortStoryCollection?: boolean;
  shortStories?: ShortStoryNote[];

  // Non-fiction template fields
  chapters: ChapterNote[];

  // Shared fields
  review: string; // Literature: 나의 감상 / Non-fiction: 최종 전체 요약 & 감상 / Media: 최종 감상
  quotes: QuoteNote[];

  // AI 토론 진행 중 대화 내역 (작품별 영구 저장 · 기존 문서 호환을 위해 모두 선택 필드)
  // - aiChatHistory: 최근 대화 메시지(최대 100개 · 글자 수 상한 적용)
  // - aiChatPersona / aiChatSpoilerFree: 마지막으로 쓰던 대화 옵션
  aiChatHistory?: AiChatMessage[];
  aiChatPersona?: AiPersona;
  aiChatSpoilerFree?: boolean;
  aiChatUpdatedAt?: number;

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
  mode:
    | 'literature_discussion'
    | 'nonfiction_review'
    | 'movie_discussion'
    | 'drama_discussion'
    | 'other_discussion';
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
  tmdbApiKey: string;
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
  app: 'ReadingLog' | 'MediaLog';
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

export const DEFAULT_VIDEO_GENRES = [
  '드라마',
  '스릴러/범죄',
  'SF/판타지',
  '로맨스',
  '코미디',
  '액션/모험',
  '미스터리',
  '애니메이션',
  '다큐멘터리',
  '역사/전쟁',
  '가족/힐링',
  '공포',
  '기타',
];

export const DEFAULT_OTHER_GENRES = [
  '다큐멘터리',
  '공연/뮤지컬',
  '전시/예술',
  '예능/교양',
  '강연/세미나',
  '유튜브/웹콘텐츠',
  '기타',
];

export const DEFAULT_SETTINGS: ReadingSettings = {
  theme: 'system',
  fontSize: 'normal',
  yes24ApiKey: '',
  geminiApiKey: '',
  tmdbApiKey: '',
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
      /** 새 APK: Download/<folder>/<fileName> 덮어쓰기 JSON 백업 저장 (매월 1일 자동 백업용) */
      saveBackupJSON?: (folder: string, fileName: string, content: string) => boolean;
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
    /** 새 APK: onConfigurationChanged / onResume에서 OS 야간모드 여부를 알려 줄 때 호출 (생략 시 matchMedia 재확인) */
    __medialogApplySystemTheme?: (isNight?: boolean) => void;
  }
}

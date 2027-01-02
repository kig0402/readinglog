import { MediaType } from '../types/reading';

/**
 * 보관함(Archive) 탭의 필터 상태.
 * 작품 상세를 열거나 다른 탭을 다녀와도 유지되도록 App 상위 상태에서 들고,
 * 같은 세션 안에서는 새로고침/웹뷰 재로드에도 유지되게 sessionStorage에 함께 저장한다.
 */
export type ArchiveMediaFilter = 'all' | MediaType;
export type ArchiveSegment = 'all' | 'in_progress' | 'completed' | 'dropped';
export type ArchiveSortKey = 'latest' | 'rating';

export interface ArchiveFilterState {
  /** 'all' = 전체 기간, 그 외 4자리 연도 문자열 (예: '2024') */
  selectedYear: string;
  mediaFilter: ArchiveMediaFilter;
  segment: ArchiveSegment;
  sortBy: ArchiveSortKey;
  genreFilter: string;
  authorFilter: string;
  onlyShortStories: boolean;
}

export const ARCHIVE_FILTERS_STORAGE_KEY = 'medialog_archive_filters_v1';
export const ARCHIVE_SCROLL_STORAGE_KEY = 'medialog_archive_scroll_v1';

const MEDIA_FILTERS: ArchiveMediaFilter[] = ['all', 'book', 'movie', 'drama', 'other'];
const SEGMENTS: ArchiveSegment[] = ['all', 'in_progress', 'completed', 'dropped'];
const SORT_KEYS: ArchiveSortKey[] = ['latest', 'rating'];

export function getArchiveCurrentYear(now: Date = new Date()): string {
  return String(now.getFullYear());
}

export function createDefaultArchiveFilters(currentYear: string): ArchiveFilterState {
  return {
    selectedYear: currentYear,
    mediaFilter: 'all',
    segment: 'all',
    sortBy: 'latest',
    genreFilter: 'all',
    authorFilter: 'all',
    onlyShortStories: false,
  };
}

/** 저장된 값(또는 알 수 없는 값)을 안전하게 필터 상태로 정규화한다. */
export function normalizeArchiveFilters(raw: unknown, currentYear: string): ArchiveFilterState {
  const base = createDefaultArchiveFilters(currentYear);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const year =
    typeof r.selectedYear === 'string' && (r.selectedYear === 'all' || /^\d{4}$/.test(r.selectedYear))
      ? r.selectedYear
      : base.selectedYear;
  const mediaFilter = MEDIA_FILTERS.includes(r.mediaFilter as ArchiveMediaFilter)
    ? (r.mediaFilter as ArchiveMediaFilter)
    : base.mediaFilter;
  const segment = SEGMENTS.includes(r.segment as ArchiveSegment)
    ? (r.segment as ArchiveSegment)
    : base.segment;
  const sortBy = SORT_KEYS.includes(r.sortBy as ArchiveSortKey)
    ? (r.sortBy as ArchiveSortKey)
    : base.sortBy;
  return {
    selectedYear: year,
    mediaFilter,
    segment,
    sortBy,
    genreFilter: typeof r.genreFilter === 'string' && r.genreFilter ? r.genreFilter : 'all',
    authorFilter: typeof r.authorFilter === 'string' && r.authorFilter ? r.authorFilter : 'all',
    onlyShortStories: r.onlyShortStories === true,
  };
}

export function loadArchiveFilters(currentYear: string): ArchiveFilterState {
  try {
    const raw = window.sessionStorage.getItem(ARCHIVE_FILTERS_STORAGE_KEY);
    if (!raw) return createDefaultArchiveFilters(currentYear);
    return normalizeArchiveFilters(JSON.parse(raw), currentYear);
  } catch {
    return createDefaultArchiveFilters(currentYear);
  }
}

export function saveArchiveFilters(state: ArchiveFilterState): void {
  try {
    window.sessionStorage.setItem(ARCHIVE_FILTERS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 저장 공간을 쓸 수 없으면 앱 내부 상태만으로 유지한다.
  }
}

/** 보관함 스크롤 위치(px). 저장된 값이 없거나 잘못됐으면 0. */
export function loadArchiveScroll(): number {
  try {
    const raw = window.sessionStorage.getItem(ARCHIVE_SCROLL_STORAGE_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

export function saveArchiveScroll(y: number): void {
  try {
    const v = Number.isFinite(y) && y > 0 ? Math.round(y) : 0;
    window.sessionStorage.setItem(ARCHIVE_SCROLL_STORAGE_KEY, String(v));
  } catch {
    // 무시
  }
}

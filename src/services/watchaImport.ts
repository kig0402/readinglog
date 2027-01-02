import { ReadingBook } from '../types/reading';
import { getMediaType, normalizeBook } from '../utils/readingUtils';
import { normalizeMatchText } from './bookitImport';

/**
 * 왓챠피디아 평점 JSON 가져오기.
 *
 * - 왓챠피디아 활동에서 추출한 `ratings[]` JSON(영화·시리즈 평점)을 읽어 미디어로그의
 *   영화(movie)·드라마(drama) 기록으로 변환한다.
 * - 평점(0.5~5.0)은 앱 별점, 평가일(ratedAt)은 시청 완료일(endDate)·시작일(startDate)에 매핑하고
 *   상태는 완료(completed)로 들어간다. 포스터(posterUrl)는 coverUrl로 그대로 연결한다.
 * - 중복 방지(멱등): watchaId 우선 매칭, 없으면 (정규화된 제목, 연도, mediaType) 매칭.
 *   이미 있는 작품의 감상문·메모·즐겨찾기·진행 상태·시작일 등은 절대 덮어쓰지 않고
 *   비어 있는 항목(별점·포스터·완료일·왓챠 링크·연도)만 안전하게 채운다(옵션으로 끄기 가능).
 * - 같은 파일을 다시 가져와도 새 작품 0편 · 기존 보강 0편으로 중복이 생기지 않는다.
 */

export const WATCHA_JSON_ACCEPT = '.json,application/json';

/** 별점 분포 표시·집계 순서 (높은 별점부터) */
export const WATCHA_RATING_KEYS = ['5.0', '4.5', '4.0', '3.5', '3.0', '2.5', '2.0', '1.5', '1.0', '0.5'];

export type WatchaMediaType = 'movie' | 'drama';

export interface WatchaImportedItem {
  watchaId: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  mediaType: WatchaMediaType;
  /** 0.5 ~ 5.0 (앱 별점과 같은 스케일). 해석할 수 없으면 null */
  rating: number | null;
  comment: string | null;
  posterUrl: string;
  watchaUrl: string;
  /** YYYY-MM-DD */
  ratedAt: string;
}

export interface WatchaParseResult {
  items: WatchaImportedItem[];
  /** ratings[] 배열의 원본 행 수(건너뛴 행 포함) */
  totalRows: number;
  /** 형식이 맞지 않아 건너뛴 행 수(제목·유형·평가일 누락 등) */
  skippedRows: number;
  /** 파일 안에서 같은 작품이 두 번 이상 나와 중복 제거한 행 수 */
  duplicateRows: number;
  movieCount: number;
  dramaCount: number;
  ratingCount: number;
  ratingDistribution: Record<string, number>;
  earliestRatedAt: string | null;
  latestRatedAt: string | null;
  commentCount: number;
  profileNickname: string;
  fetchedAt: string;
  /** 파일 최상위 counts.total (없으면 null) */
  declaredTotal: number | null;
  /** 파일의 counts.total 과 실제로 읽은 편수가 다르면 true */
  countMismatch: boolean;
}

export interface WatchaPreviewExample {
  title: string;
  year: number | null;
  mediaType: WatchaMediaType;
  rating: number | null;
  ratedAt: string;
  classification: WatchaPreviewClass;
}

export type WatchaPreviewClass = 'new' | 'enhanced' | 'skipped';

export interface WatchaBookUpdate {
  bookId: string;
  patch: Partial<ReadingBook>;
}

export interface WatchaMergePlan {
  total: number;
  newBooks: ReadingBook[];
  updates: WatchaBookUpdate[];
  addedCount: number;
  enhancedCount: number;
  skippedCount: number;
  movieCount: number;
  dramaCount: number;
  ratingCount: number;
  ratingDistribution: Record<string, number>;
  earliestRatedAt: string | null;
  latestRatedAt: string | null;
  previewExamples: WatchaPreviewExample[];
}

export interface WatchaMergeOptions {
  /** 이미 있는 작품의 비어 있는 정보를 채울지 (기본 true). false면 기존 작품은 모두 중복 건너뜀 처리 */
  fillExisting?: boolean;
  now?: number;
}

function emptyRatingDistribution(): Record<string, number> {
  const dist: Record<string, number> = {};
  WATCHA_RATING_KEYS.forEach((k) => {
    dist[k] = 0;
  });
  return dist;
}

function addRatingToDistribution(dist: Record<string, number>, rating: number | null): void {
  if (rating == null) return;
  const key = rating.toFixed(1);
  dist[key] = (dist[key] || 0) + 1;
}

/** 0.5~5.0 별점으로 정규화. rating(0.5~5.0) 우선, 없으면 ratingRaw(1~10)/2. 해석 불가·0.5 미만은 null */
export function parseWatchaRating(ratingRawValue: unknown, rawScore?: unknown): number | null {
  let value: number | null = null;
  if (typeof ratingRawValue === 'number' && Number.isFinite(ratingRawValue)) {
    value = ratingRawValue;
  } else if (typeof ratingRawValue === 'string' && ratingRawValue.trim() !== '') {
    const n = Number(ratingRawValue.trim().replace(',', '.'));
    if (Number.isFinite(n)) value = n;
  }
  // rating 값이 없거나 0.5 미만으로 유효하지 않으면 ratingRaw(1~10)로 한 번 더 시도한다.
  if ((value == null || value < 0.5) && typeof rawScore === 'number' && Number.isFinite(rawScore) && rawScore > 0) {
    value = rawScore / 2;
  }
  if (value == null || !Number.isFinite(value) || value < 0.5) return null;
  const clamped = Math.min(5, Math.max(0.5, value));
  return Math.round(clamped * 10) / 10;
}

/** YYYY-MM-DD 형식으로 정규화. 날짜로 해석할 수 없으면 null */
export function parseWatchaDate(raw?: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const m = s.match(/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/);
  if (!m) {
    const compact = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!compact) return null;
    return validateYmd(Number(compact[1]), Number(compact[2]), Number(compact[3]));
  }
  return validateYmd(Number(m[1]), Number(m[2]), Number(m[3]));
}

function validateYmd(y: number, mo: number, d: number): string | null {
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseYear(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const y = Math.trunc(raw);
    return y >= 1800 && y <= 2100 ? y : null;
  }
  const m = String(raw ?? '').match(/(\d{4})/);
  if (!m) return null;
  const y = Number(m[1]);
  return y >= 1800 && y <= 2100 ? y : null;
}

function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n?/g, '\n').trim();
}

function parsePosterUrl(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  // 왓챠 CDN 서명 URL은 그대로 보존한다. http(s) 주소만 허용
  return /^https?:\/\//i.test(s) ? s : '';
}

function normalizeMediaType(raw: unknown): WatchaMediaType | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'movie' || s === '영화') return 'movie';
  if (s === 'drama' || s === 'series' || s === 'tv' || s === '드라마' || s === '시리즈') return 'drama';
  return null;
}

interface WatchaRatingRow {
  watchaId?: unknown;
  title?: unknown;
  originalTitle?: unknown;
  year?: unknown;
  mediaType?: unknown;
  rating?: unknown;
  ratingRaw?: unknown;
  comment?: unknown;
  posterUrl?: unknown;
  watchaUrl?: unknown;
  ratedAt?: unknown;
}

/**
 * 왓챠피디아 평점 JSON 문자열을 파싱한다.
 * 최상위가 `{ ratings: [...] }` 객체이거나 평점 항목 배열 자체여도 읽는다.
 */
export function parseWatchaRatingsJsonText(text: string): WatchaParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('올바른 JSON 파일이 아닙니다. 왓챠피디아 평점 JSON 파일을 선택해 주세요.');
  }
  return parseWatchaRatingsJson(parsed);
}

export function parseWatchaRatingsJson(raw: unknown): WatchaParseResult {
  let rows: WatchaRatingRow[];
  let declaredCounts: Record<string, unknown> | null = null;
  let profileNickname = '';
  let fetchedAt = '';

  if (Array.isArray(raw)) {
    rows = raw as WatchaRatingRow[];
  } else if (raw && typeof raw === 'object' && Array.isArray((raw as { ratings?: unknown }).ratings)) {
    const obj = raw as {
      ratings: WatchaRatingRow[];
      counts?: Record<string, unknown>;
      profile?: { nickname?: unknown };
      fetchedAt?: unknown;
    };
    rows = obj.ratings;
    declaredCounts = obj.counts && typeof obj.counts === 'object' ? obj.counts : null;
    profileNickname = cleanText(obj.profile?.nickname);
    fetchedAt = cleanText(obj.fetchedAt);
  } else {
    throw new Error(
      '왓챠피디아 평점 JSON 형식이 아닙니다. "ratings" 목록이 있는 왓챠피디아 평점 내보내기 파일을 선택해 주세요.'
    );
  }

  const items: WatchaImportedItem[] = [];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const ratingDistribution = emptyRatingDistribution();
  let skippedRows = 0;
  let duplicateRows = 0;
  let movieCount = 0;
  let dramaCount = 0;
  let ratingCount = 0;
  let commentCount = 0;
  let earliestRatedAt: string | null = null;
  let latestRatedAt: string | null = null;

  rows.forEach((row) => {
    if (!row || typeof row !== 'object') {
      skippedRows += 1;
      return;
    }
    const title = cleanText(row.title);
    const mediaType = normalizeMediaType(row.mediaType);
    const ratedAt = parseWatchaDate(row.ratedAt);
    if (!title || !mediaType || !ratedAt) {
      skippedRows += 1;
      return;
    }
    const watchaId = cleanText(row.watchaId);
    const year = parseYear(row.year);
    const dedupeKey = `${normalizeMatchText(title)}|${year ?? ''}|${mediaType}`;
    if ((watchaId && seenIds.has(watchaId)) || seenKeys.has(dedupeKey)) {
      duplicateRows += 1;
      return;
    }
    if (watchaId) seenIds.add(watchaId);
    seenKeys.add(dedupeKey);

    const rating = parseWatchaRating(row.rating, row.ratingRaw);
    const comment = cleanText(row.comment) || null;
    const posterUrl = parsePosterUrl(row.posterUrl);
    const watchaUrlRaw = cleanText(row.watchaUrl);
    const watchaUrl =
      watchaUrlRaw && /^https?:\/\//i.test(watchaUrlRaw)
        ? watchaUrlRaw
        : watchaId
          ? `https://pedia.watcha.com/ko/contents/${watchaId}`
          : '';
    const originalTitle = cleanText(row.originalTitle) || null;

    const item: WatchaImportedItem = {
      watchaId,
      title,
      originalTitle,
      year,
      mediaType,
      rating,
      comment,
      posterUrl,
      watchaUrl,
      ratedAt,
    };
    items.push(item);

    if (mediaType === 'movie') movieCount += 1;
    else dramaCount += 1;
    if (rating != null) {
      ratingCount += 1;
      addRatingToDistribution(ratingDistribution, rating);
    }
    if (comment) commentCount += 1;
    if (!earliestRatedAt || ratedAt < earliestRatedAt) earliestRatedAt = ratedAt;
    if (!latestRatedAt || ratedAt > latestRatedAt) latestRatedAt = ratedAt;
  });

  const declaredTotal =
    declaredCounts && typeof declaredCounts.total === 'number' && Number.isFinite(declaredCounts.total)
      ? declaredCounts.total
      : null;

  return {
    items,
    totalRows: rows.length,
    skippedRows,
    duplicateRows,
    movieCount,
    dramaCount,
    ratingCount,
    ratingDistribution,
    earliestRatedAt,
    latestRatedAt,
    commentCount,
    profileNickname,
    fetchedAt,
    declaredTotal,
    countMismatch: declaredTotal != null && declaredTotal !== items.length,
  };
}

function sanitizeIdPart(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_-]/g, '');
}

function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** 왓챠 항목에서 결정론적 미디어로그 id를 만든다 */
export function watchaItemId(item: Pick<WatchaImportedItem, 'watchaId' | 'title' | 'year' | 'mediaType'>): string {
  const idPart = sanitizeIdPart(item.watchaId);
  if (idPart) return `watcha-${idPart}`;
  return `watcha-h${hashString(`${normalizeMatchText(item.title)}|${item.year ?? ''}|${item.mediaType}`)}`;
}

/** 기존 작품에서 매칭에 쓸 연도를 꺼낸다 (watchaYear 우선, 없으면 releaseDate의 앞 4자리) */
function existingYearOf(book: ReadingBook): string {
  if (typeof book.watchaYear === 'number' && Number.isFinite(book.watchaYear)) {
    return String(book.watchaYear);
  }
  const m = String(book.releaseDate || '').match(/^(\d{4})/);
  return m ? m[1] : '';
}

function titleYearTypeKey(title: string, year: string, mediaType: string): string {
  const t = normalizeMatchText(title);
  if (!t || !year) return '';
  return `${t}|${year}|${mediaType}`;
}

/** 왓챠 항목 하나로 미디어로그의 새 완료 작품 기록을 만든다 */
export function buildWatchaBook(item: WatchaImportedItem): ReadingBook {
  return {
    id: watchaItemId(item),
    mediaType: item.mediaType,
    type: 'literature',
    status: 'completed',
    title: item.title,
    author: '',
    publisher: '',
    genre: '',
    coverUrl: item.posterUrl,
    isbn13: '',
    totalPages: null,
    rawToc: '',
    releaseDate: item.year != null ? String(item.year) : '',
    overview: '',
    runtimeMinutes: null,
    tmdbId: null,
    seasonCount: null,
    episodeCount: null,
    seasons: [],
    episodes: [],
    watchaId: item.watchaId || undefined,
    watchaUrl: item.watchaUrl || undefined,
    watchaYear: item.year ?? undefined,
    startDate: item.ratedAt,
    endDate: item.ratedAt,
    rating: item.rating,
    droppedDate: null,
    droppedPoint: '',
    droppedReason: '',
    resumedCount: 0,
    characters: [],
    events: [],
    fullPlot: '',
    isShortStoryCollection: false,
    shortStories: [],
    chapters: [],
    review: item.comment || '',
    quotes: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

/**
 * 기존 작품 목록과 왓챠 평점 항목을 비교해 병합 계획을 만든다.
 * - 1순위: watchaId 일치
 * - 2순위: (정규화된 제목, 연도, mediaType) 일치
 * - 기존 작품은 절대 덮어쓰지 않고 비어 있는 항목만 보강한다.
 */
export function planWatchaMerge(
  existingBooks: ReadingBook[],
  incomingItems: WatchaImportedItem[],
  opts: WatchaMergeOptions = {}
): WatchaMergePlan {
  const fillExisting = opts.fillExisting !== false;
  const now = opts.now ?? Date.now();

  const videoExisting = existingBooks.filter((b) => {
    const mt = getMediaType(b);
    return mt === 'movie' || mt === 'drama';
  });
  const allExistingIds = new Set(existingBooks.map((b) => b.id));
  const byWatchaId = new Map<string, ReadingBook>();
  const byTitleYearType = new Map<string, ReadingBook[]>();

  for (const b of videoExisting) {
    const wid = String(b.watchaId || '').trim();
    if (wid && !byWatchaId.has(wid)) byWatchaId.set(wid, b);
    const key = titleYearTypeKey(b.title, existingYearOf(b), getMediaType(b));
    if (key) {
      const list = byTitleYearType.get(key);
      if (list) list.push(b);
      else byTitleYearType.set(key, [b]);
    }
  }

  const claimed = new Set<string>();
  const newBooks: ReadingBook[] = [];
  const updates: WatchaBookUpdate[] = [];
  const classifications: WatchaPreviewClass[] = [];
  const newUsedIds = new Set<string>();
  const ratingDistribution = emptyRatingDistribution();
  let movieCount = 0;
  let dramaCount = 0;
  let ratingCount = 0;
  let earliestRatedAt: string | null = null;
  let latestRatedAt: string | null = null;
  let enhancedCount = 0;
  let skippedCount = 0;

  for (const item of incomingItems) {
    if (item.mediaType === 'movie') movieCount += 1;
    else dramaCount += 1;
    if (item.rating != null) {
      ratingCount += 1;
      addRatingToDistribution(ratingDistribution, item.rating);
    }
    if (!earliestRatedAt || item.ratedAt < earliestRatedAt) earliestRatedAt = item.ratedAt;
    if (!latestRatedAt || item.ratedAt > latestRatedAt) latestRatedAt = item.ratedAt;

    let match: ReadingBook | undefined;
    const wid = String(item.watchaId || '').trim();
    if (wid) {
      const hit = byWatchaId.get(wid);
      if (hit && !claimed.has(hit.id)) match = hit;
    }
    if (!match && item.year != null) {
      const key = titleYearTypeKey(item.title, String(item.year), item.mediaType);
      if (key) {
        const candidates = (byTitleYearType.get(key) || []).filter(
          (c) => !claimed.has(c.id) && getMediaType(c) === item.mediaType
        );
        if (candidates.length > 0) match = candidates[0];
      }
    }

    if (match) {
      claimed.add(match.id);
      if (!fillExisting) {
        skippedCount += 1;
        classifications.push('skipped');
        continue;
      }
      const patch: Partial<ReadingBook> = {};
      if (!String(match.watchaId || '').trim() && item.watchaId) {
        patch.watchaId = item.watchaId;
      }
      if (!String(match.watchaUrl || '').trim() && item.watchaUrl) {
        patch.watchaUrl = item.watchaUrl;
      }
      if (
        !(typeof match.watchaYear === 'number' && Number.isFinite(match.watchaYear)) &&
        item.year != null
      ) {
        patch.watchaYear = item.year;
      }
      if (!String(match.coverUrl || '').trim() && item.posterUrl) {
        patch.coverUrl = item.posterUrl;
      }
      if (match.rating == null && item.rating != null) {
        patch.rating = item.rating;
      }
      if (match.status === 'completed' && !match.endDate && item.ratedAt) {
        patch.endDate = item.ratedAt;
      }
      if (!String(match.releaseDate || '').trim() && item.year != null) {
        patch.releaseDate = String(item.year);
      }
      if (!String(match.review || '').trim() && item.comment) {
        patch.review = item.comment;
      }
      if (Object.keys(patch).length > 0) {
        updates.push({ bookId: match.id, patch });
        enhancedCount += 1;
        classifications.push('enhanced');
      } else {
        skippedCount += 1;
        classifications.push('skipped');
      }
      continue;
    }

    let newId = watchaItemId(item);
    let suffix = 2;
    while (allExistingIds.has(newId) || newUsedIds.has(newId)) {
      newId = `${watchaItemId(item)}-${suffix}`;
      suffix += 1;
    }
    newUsedIds.add(newId);
    const built = normalizeBook({
      ...buildWatchaBook(item),
      id: newId,
      createdAt: now,
      updatedAt: now,
    });
    newBooks.push(built);
    classifications.push('new');
  }

  const previewExamples: WatchaPreviewExample[] = incomingItems.slice(0, 5).map((item, idx) => ({
    title: item.title,
    year: item.year,
    mediaType: item.mediaType,
    rating: item.rating,
    ratedAt: item.ratedAt,
    classification: classifications[idx] || 'new',
  }));

  return {
    total: incomingItems.length,
    newBooks,
    updates,
    addedCount: newBooks.length,
    enhancedCount,
    skippedCount,
    movieCount,
    dramaCount,
    ratingCount,
    ratingDistribution,
    earliestRatedAt,
    latestRatedAt,
    previewExamples,
  };
}

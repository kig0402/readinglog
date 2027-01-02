import { BookSearchItem, BookStatus, ReadingBook } from '../types/reading';
import { getMediaType, normalizeBook, todayDateKey } from '../utils/readingUtils';
import { inferGenreAndType, searchGoogleBooks, searchYes24Books } from './bookSearch';

/**
 * 북적북적(Bookit) 백업 CSV 가져오기.
 *
 * - 외부 CSV 라이브러리 없이 RFC 4180 파서를 직접 구현한다(UTF-8-SIG BOM, 큰따옴표,
 *   "" 이스케이프, 셀 내부 줄바꿈 지원).
 * - UTF-8 디코딩이 실패하면 EUC-KR/CP949로 폴백한다.
 * - ISBN-13을 우선 키로 기존 미디어로그 기록과 스마트 병합한다:
 *   기존 기록(감상문·별점·표지·챕터·밑줄·AI 토론 등)은 절대 덮어쓰지 않고,
 *   비어 있는 별점·감상문·완독일만 안전하게 보강한다.
 * - 표지 자동 채우기는 기존 bookSearch.ts(Google Books 공개 API + 선택적 YES24)를 재사용한다.
 */

export const BOOKIT_CSV_ACCEPT = '.csv,text/csv';
export const BOOKIT_COVER_FILL_DELAY_MS = 220;
export const BOOKIT_COVER_MAX_CONSECUTIVE_ERRORS = 5;

interface ColumnIndexes {
  index: number;
  title: number;
  author: number;
  publisher: number;
  isbn: number;
  status: number;
  createdAt: number;
  startDate: number;
  readDate: number;
  droppedDate: number;
  rating: number;
  oneLineReview: number;
  expectationReview: number;
  memo1: number;
  memo2: number;
}

export interface BookitParseResult {
  books: ReadingBook[];
  totalRows: number;
  skippedRows: number;
  statusCounts: Record<BookStatus, number>;
  ratingCount: number;
  /** CSV에 평점 값은 있었지만 0 이하/빈 값이라 null(미평가)로 처리한 건수 */
  zeroRatingCount: number;
  reviewCount: number;
}

export interface BookitBookUpdate {
  bookId: string;
  patch: Partial<ReadingBook>;
}

export type BookitPreviewClass = 'new' | 'enhanced' | 'skipped';

export interface BookitPreviewExample {
  title: string;
  author: string;
  status: BookStatus;
  rating: number | null;
  hasReview: boolean;
  classification: BookitPreviewClass;
}

export interface BookitMergePlan {
  total: number;
  newBooks: ReadingBook[];
  updates: BookitBookUpdate[];
  addedCount: number;
  enhancedCount: number;
  skippedCount: number;
  statusCounts: Record<BookStatus, number>;
  ratingCount: number;
  reviewCount: number;
  newWithReviewCount: number;
  enhancedWithReviewCount: number;
  previewExamples: BookitPreviewExample[];
}

/** UTF-8(BOM 포함) 우선, 실패 시 EUC-KR/CP949로 디코딩한다. */
export function decodeBookitCsvBytes(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const stripBom = (text: string) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return stripBom(utf8);
  } catch {
    // UTF-8이 아니면 EUC-KR(CP949 상위 호환)로 다시 시도한다.
  }

  try {
    const eucKr = new TextDecoder('euc-kr').decode(bytes);
    return stripBom(eucKr);
  } catch {
    // EUC-KR 디코더를 지원하지 않는 환경의 최후 폴백
    return stripBom(new TextDecoder('utf-8').decode(bytes));
  }
}

/**
 * RFC 4180 CSV 파서.
 * - 큰따옴표로 감싼 셀 안의 쉼표·줄바꿈(CRLF/LF/CR)을 그대로 보존
 * - "" 이스케이프를 " 로 복원
 * - 마지막 줄바꿈 뒤 빈 행은 버리고, 완전히 빈 행도 버린다.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const len = text.length;
  let i = len > 0 && text.charCodeAt(0) === 0xfeff ? 1 : 0;

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i += 2;
      else i += 1;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
      continue;
    }
    field += ch;
    i += 1;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** ISBN에서 숫자와 X만 남긴다. (하이픈·공백 제거, X는 대문자) */
export function normalizeIsbn(raw?: string | null): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^0-9X]/g, '');
}

function normalizeHeaderName(raw: string): string {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function findColumn(headers: string[], aliases: string[]): number {
  const normalized = headers.map(normalizeHeaderName);
  for (const alias of aliases) {
    const target = normalizeHeaderName(alias);
    const idx = normalized.indexOf(target);
    if (idx >= 0) return idx;
  }
  return -1;
}

function buildColumnMap(headers: string[]): ColumnIndexes {
  const map: ColumnIndexes = {
    index: findColumn(headers, ['인덱스', '번호', 'index']),
    title: findColumn(headers, ['제목', '도서명', '책제목', 'title']),
    author: findColumn(headers, ['저자', '작가', 'author']),
    publisher: findColumn(headers, ['출판사', 'publisher']),
    isbn: findColumn(headers, ['ISBN', 'ISBN13', 'isbn13']),
    status: findColumn(headers, ['독서상태', '상태', 'status']),
    createdAt: findColumn(headers, ['생성일', '등록일']),
    startDate: findColumn(headers, ['시작일', '독서시작일']),
    readDate: findColumn(headers, ['읽은날짜', '읽은날', '완독일', '완료일']),
    droppedDate: findColumn(headers, ['중단일', '포기일']),
    rating: findColumn(headers, ['평점', '별점', 'rating']),
    oneLineReview: findColumn(headers, ['한줄평', '한줄감상']),
    expectationReview: findColumn(headers, ['기대평']),
    memo1: findColumn(headers, ['메모1', '메모']),
    memo2: findColumn(headers, ['메모2']),
  };

  if (map.title < 0 || (map.isbn < 0 && map.author < 0 && map.status < 0)) {
    throw new Error(
      '북적북적 CSV 형식이 아닙니다. 제목·ISBN·독서상태 열이 있는 북적북적 백업 파일을 선택해 주세요.'
    );
  }
  return map;
}

function cell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return '';
  return String(row[idx] ?? '').replace(/\r\n?/g, '\n');
}

function trimText(value: string): string {
  return value.replace(/^\s+|\s+$/g, '');
}

/** YYYY-MM-DD 형식으로 정규화. 날짜로 해석할 수 없으면 null. */
export function parseBookitDate(raw?: string | null): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  let y = 0;
  let m = 0;
  let d = 0;
  const separated = s.match(/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})/);
  if (separated) {
    y = Number(separated[1]);
    m = Number(separated[2]);
    d = Number(separated[3]);
  } else {
    const compact = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!compact) return null;
    y = Number(compact[1]);
    m = Number(compact[2]);
    d = Number(compact[3]);
  }
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function mapBookitStatus(raw?: string | null): BookStatus {
  const s = String(raw || '').replace(/\s+/g, '');
  if (!s) return 'in_progress';
  const lower = s.toLowerCase();
  if (lower === 'completed' || lower === 'done' || lower === 'finished') return 'completed';
  if (lower === 'dropped' || lower === 'abandoned' || lower === 'quit') return 'dropped';
  if (lower === 'in_progress' || lower === 'reading' || lower === 'inprogress') return 'in_progress';
  if (s.includes('중단') || s.includes('포기') || s.includes('하차')) return 'dropped';
  if (s.includes('읽고') || s.includes('읽는') || s.includes('진행')) return 'in_progress';
  if (s.includes('읽은') || s.includes('완독') || s.includes('완료')) return 'completed';
  return 'in_progress';
}

/** 평점 0.5~5.0 숫자 파싱. 빈 값·0 이하·해석 불가 값은 null. */
export function parseBookitRating(raw?: string | null): number | null {
  const s = String(raw || '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0.5) return null;
  return n > 5 ? 5 : n;
}

/**
 * 한줄평 · 메모1 · 메모2 · 기대평을 비어 있지 않은 것만 순서대로 줄바꿈(\n\n)으로 합친다.
 * 각 필드의 내부 줄바꿈·문장은 그대로 보존하고, 앞뒤 공백만 정리한다.
 */
export function combineBookitReview(parts: Array<string | null | undefined>): string {
  const cleaned = parts
    .map((p) => String(p ?? '').replace(/\r\n?/g, '\n').trim())
    .filter((p) => p.length > 0);
  return cleaned.join('\n\n');
}

/** 제목·저자의 공백·특수문자를 제거한 소문자 매칭 키 */
export function normalizeMatchText(raw?: string | null): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function titleAuthorKey(title: string, author: string): string {
  return `${normalizeMatchText(title)}|${normalizeMatchText(author)}`;
}

function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** CSV 원문(텍스트)에서 북적북적 도서 목록을 만든다. */
export function parseBookitCsvText(text: string, opts: { nowDate?: string } = {}): BookitParseResult {
  const rows = parseCsv(text);
  if (rows.length === 0) {
    throw new Error('CSV 파일이 비어 있습니다.');
  }

  const headers = rows[0];
  const col = buildColumnMap(headers);
  const today = opts.nowDate || todayDateKey();
  const dataRows = rows.slice(1);

  const statusCounts: Record<BookStatus, number> = {
    completed: 0,
    in_progress: 0,
    dropped: 0,
  };
  const usedIds = new Set<string>();
  const books: ReadingBook[] = [];
  let skippedRows = 0;
  let ratingCount = 0;
  let zeroRatingCount = 0;
  let reviewCount = 0;

  dataRows.forEach((row, rowIdx) => {
    const title = trimText(cell(row, col.title));
    if (!title) {
      skippedRows += 1;
      return;
    }
    const author = trimText(cell(row, col.author));
    const publisher = trimText(cell(row, col.publisher));
    const isbn13 = normalizeIsbn(cell(row, col.isbn));
    const status = mapBookitStatus(cell(row, col.status));

    const startRaw = parseBookitDate(cell(row, col.startDate));
    const readRaw = parseBookitDate(cell(row, col.readDate));
    const createdRaw = parseBookitDate(cell(row, col.createdAt));
    const droppedRaw = parseBookitDate(cell(row, col.droppedDate));

    const startDate = startRaw || readRaw || createdRaw || today;
    const endDate = status === 'completed' ? readRaw || startDate : null;
    const droppedDate = status === 'dropped' ? droppedRaw || startDate : null;

    const ratingRaw = trimText(cell(row, col.rating));
    const rating = parseBookitRating(ratingRaw);
    if (rating !== null) ratingCount += 1;
    else if (ratingRaw !== '') zeroRatingCount += 1;

    const review = combineBookitReview([
      cell(row, col.oneLineReview),
      cell(row, col.memo1),
      cell(row, col.memo2),
      cell(row, col.expectationReview),
    ]);
    if (review.trim()) reviewCount += 1;

    const indexRaw = trimText(cell(row, col.index));
    const dateKey = readRaw || droppedRaw || startDate || String(rowIdx + 1);
    const idBase = isbn13
      ? `bookit-${isbn13}-${dateKey}`
      : `bookit-h${hashString(`${title}|${author}|${publisher}`)}-${dateKey}`;
    let id = idBase;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${idBase}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    const book: ReadingBook = {
      id,
      mediaType: 'book',
      type: 'nonfiction',
      status,
      title,
      author,
      publisher,
      genre: '',
      coverUrl: '',
      isbn13,
      totalPages: null,
      rawToc: '',
      startDate,
      endDate,
      rating,
      droppedDate,
      droppedPoint: '',
      droppedReason: '',
      resumedCount: 0,
      characters: [],
      events: [],
      fullPlot: '',
      chapters: [],
      review,
      quotes: [],
      createdAt: 0,
      updatedAt: 0,
    };
    books.push(book);
    statusCounts[status] += 1;
    // indexRaw는 결정론적 ID에 직접 쓰지 않지만, 날짜가 모두 비어 있는 행의 ID 충돌은
    // usedIds 접미사로 처리되므로 별도 보관만 해 둔다.
    void indexRaw;
  });

  return {
    books,
    totalRows: books.length,
    skippedRows,
    statusCounts,
    ratingCount,
    zeroRatingCount,
    reviewCount,
  };
}

export function parseBookitCsvBytes(
  input: ArrayBuffer | Uint8Array,
  opts: { nowDate?: string } = {}
): BookitParseResult {
  return parseBookitCsvText(decodeBookitCsvBytes(input), opts);
}

function countStatuses(books: ReadingBook[]): Record<BookStatus, number> {
  const counts: Record<BookStatus, number> = { completed: 0, in_progress: 0, dropped: 0 };
  for (const b of books) counts[b.status] += 1;
  return counts;
}

/**
 * 기존 도서 목록과 가져올 도서 목록을 비교해 병합 계획을 만든다.
 * - 1순위: 결정론적 id 일치(같은 CSV 재실행 시 정확히 같은 책)
 * - 2순위: ISBN-13 일치(normalizeIsbn)
 * - 3순위: ISBN이 없는 쪽이 있으면 제목(공백·특수문자 제거 소문자)+저자 일치
 * 기존 책은 절대 덮어쓰지 않으며 rating/review/endDate 중 빈 칸만 보강한다.
 */
export function planBookitMerge(
  existingBooks: ReadingBook[],
  incomingBooks: ReadingBook[],
  now: number = Date.now()
): BookitMergePlan {
  const bookExisting = existingBooks.filter((b) => getMediaType(b) === 'book');
  const allExistingIds = new Set(existingBooks.map((b) => b.id));
  const byId = new Map<string, ReadingBook>();
  const byIsbn = new Map<string, ReadingBook[]>();
  const byTitleAuthor = new Map<string, ReadingBook[]>();

  const pushMap = (map: Map<string, ReadingBook[]>, key: string, book: ReadingBook) => {
    const list = map.get(key);
    if (list) list.push(book);
    else map.set(key, [book]);
  };

  for (const b of bookExisting) {
    byId.set(b.id, b);
    const isbn = normalizeIsbn(b.isbn13);
    if (isbn) pushMap(byIsbn, isbn, b);
    const key = titleAuthorKey(b.title, b.author);
    if (key !== '|') pushMap(byTitleAuthor, key, b);
  }

  const claimed = new Set<string>();
  const newBooks: ReadingBook[] = [];
  const updates: BookitBookUpdate[] = [];
  const classifications: BookitPreviewClass[] = [];
  let enhancedCount = 0;
  let skippedCount = 0;
  let newWithReviewCount = 0;
  let enhancedWithReviewCount = 0;
  const newUsedIds = new Set<string>();

  for (const incoming of incomingBooks) {
    const isbn = normalizeIsbn(incoming.isbn13);
    let match: ReadingBook | undefined;

    const idHit = byId.get(incoming.id);
    if (idHit && !claimed.has(idHit.id)) {
      match = idHit;
    }

    if (!match && isbn) {
      const candidates = (byIsbn.get(isbn) || []).filter((c) => !claimed.has(c.id));
      if (candidates.length > 0) match = candidates[0];
    }

    if (!match) {
      const key = titleAuthorKey(incoming.title, incoming.author);
      if (key !== '|') {
        const candidates = (byTitleAuthor.get(key) || []).filter(
          (c) => !claimed.has(c.id) && (!isbn || !normalizeIsbn(c.isbn13))
        );
        if (candidates.length > 0) match = candidates[0];
      }
    }

    if (match) {
      claimed.add(match.id);
      const patch: Partial<ReadingBook> = {};
      if (match.rating == null && incoming.rating != null) {
        patch.rating = incoming.rating;
      }
      if (!match.review.trim() && incoming.review.trim()) {
        patch.review = incoming.review;
      }
      if (match.status === 'completed' && !match.endDate && incoming.endDate) {
        patch.endDate = incoming.endDate;
      }
      if (Object.keys(patch).length > 0) {
        updates.push({ bookId: match.id, patch });
        enhancedCount += 1;
        classifications.push('enhanced');
        if (patch.review) enhancedWithReviewCount += 1;
      } else {
        skippedCount += 1;
        classifications.push('skipped');
      }
      continue;
    }

    let newId = incoming.id;
    let suffix = 2;
    while (allExistingIds.has(newId) || newUsedIds.has(newId)) {
      newId = `${incoming.id}-${suffix}`;
      suffix += 1;
    }
    newUsedIds.add(newId);
    const normalized = normalizeBook({
      ...incoming,
      id: newId,
      createdAt: now,
      updatedAt: now,
    });
    newBooks.push(normalized);
    classifications.push('new');
    if (normalized.review.trim()) newWithReviewCount += 1;
  }

  const previewExamples: BookitPreviewExample[] = incomingBooks.slice(0, 5).map((b, idx) => ({
    title: b.title,
    author: b.author,
    status: b.status,
    rating: b.rating,
    hasReview: Boolean(b.review.trim()),
    classification: classifications[idx] || 'new',
  }));

  return {
    total: incomingBooks.length,
    newBooks,
    updates,
    addedCount: newBooks.length,
    enhancedCount,
    skippedCount,
    statusCounts: countStatuses(incomingBooks),
    ratingCount: incomingBooks.filter((b) => b.rating != null).length,
    reviewCount: incomingBooks.filter((b) => b.review.trim().length > 0).length,
    newWithReviewCount,
    enhancedWithReviewCount,
    previewExamples,
  };
}

// ---------------------------------------------------------------------------
// 표지 자동 채우기 (bookSearch.ts 재사용)
// ---------------------------------------------------------------------------

export type CoverLookupStatus = 'found' | 'not_found' | 'error';

export interface CoverLookupOutcome {
  status: CoverLookupStatus;
  patch?: Partial<ReadingBook>;
  error?: string;
}

function outcomeFromSearchItems(items: BookSearchItem[], isbn: string): CoverLookupOutcome {
  if (!items.length) return { status: 'not_found', patch: undefined };
  const hasCover = (item: BookSearchItem) => Boolean(item.cover && item.cover.trim());
  const best =
    items.find((item) => normalizeIsbn(item.isbn13) === isbn && hasCover(item)) ||
    items.find((item) => hasCover(item)) ||
    items[0];
  if (!best || !hasCover(best)) return { status: 'not_found' };

  const patch: Partial<ReadingBook> = {
    coverUrl: best.cover.trim().replace(/^http:\/\//i, 'https://'),
  };
  if (best.totalPages && best.totalPages > 0) patch.totalPages = best.totalPages;
  if (best.categoryName && best.categoryName.trim() && best.genre) patch.genre = best.genre;
  return { status: 'found', patch };
}

/**
 * ISBN 하나로 표지·쪽수·장르를 찾는다.
 * Google Books 공개 ISBN 검색(키 불필요)을 먼저 쓰고, YES24 API 키가 있으면 보조로 시도한다.
 */
export async function lookupCoverByIsbn(
  rawIsbn: string,
  opts: { yes24ApiKey?: string; bookSearchProxyUrl?: string } = {}
): Promise<CoverLookupOutcome> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) return { status: 'not_found' };

  let sawError = false;
  let sawResponse = false;
  let lastError = '';

  try {
    const googleItems = await searchGoogleBooks(isbn, 'ISBN');
    if (googleItems.length > 0) sawResponse = true;
    const outcome = outcomeFromSearchItems(googleItems, isbn);
    if (outcome.status === 'found') return outcome;
  } catch (err) {
    sawError = true;
    lastError = (err as Error)?.message || 'Google Books 검색 오류';
  }

  const yes24Key = (opts.yes24ApiKey || '').trim();
  if (yes24Key) {
    try {
      const yes24Items = await searchYes24Books(
        yes24Key,
        isbn,
        'BOOK',
        opts.bookSearchProxyUrl?.trim()
      );
      if (yes24Items.length > 0) sawResponse = true;
      const outcome = outcomeFromSearchItems(yes24Items, isbn);
      if (outcome.status === 'found') return outcome;
    } catch (err) {
      sawError = true;
      lastError = (err as Error)?.message || '예스24 검색 오류';
    }
  }

  if (sawError && !sawResponse) {
    return { status: 'error', error: lastError };
  }
  return { status: 'not_found' };
}

/** 표지 채우기 결과 중 지금 책에서 실제로 비어 있는 칸만 골라 패치를 만든다. */
export function buildCoverPatch(
  target: Pick<ReadingBook, 'coverUrl' | 'totalPages' | 'genre'>,
  outcome: CoverLookupOutcome
): Partial<ReadingBook> | null {
  if (outcome.status !== 'found' || !outcome.patch) return null;
  const patch: Partial<ReadingBook> = {};
  if (!(target.coverUrl || '').trim() && outcome.patch.coverUrl) {
    patch.coverUrl = outcome.patch.coverUrl;
  }
  if (target.totalPages == null && outcome.patch.totalPages) {
    patch.totalPages = outcome.patch.totalPages;
  }
  if (!(target.genre || '').trim() && outcome.patch.genre) {
    patch.genre = outcome.patch.genre;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** 요청 사이 간격 대기 — 중단 버튼을 누르면 현재 대기가 끝난 뒤 다음 요청부터 건너뛴다. */
export function abortableDelay(ms: number, isAborted?: () => boolean): Promise<void> {
  if (ms <= 0 || (isAborted && isAborted())) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// ---------------------------------------------------------------------------
// 장르 자동 보정 (잘못 들어간 '세계문학'·빈 장르 도서 재분류)
// ---------------------------------------------------------------------------

/** 장르 보정 대상이 되는 기본값 — 원래 한국소설을 기본값으로 잘못 받던 값 */
export const LEGACY_DEFAULT_LITERATURE_GENRE = '세계문학';

/** 검색 결과 중 분류 정보가 있는 항목에서 장르를 추론한다.
 *  - 분류 문자열이 있는 항목이 없으면 null
 *  - 분류는 있지만 포괄적("Fiction"·"소설" 등)이라 장르를 확정할 수 없으면 ''
 *  - 항목 중 하나라도 명시적 장르(한국소설·세계문학·장르소설 등)를 주면 그것을 우선 사용한다 */
export function inferGenreFromItems(items: BookSearchItem[]): string | null {
  let sawGeneric = false;
  for (const item of items) {
    const cat = (item.categoryName || '').trim();
    if (!cat) continue;
    const genre = inferGenreAndType(cat).genre;
    if (genre) return genre;
    sawGeneric = true;
  }
  return sawGeneric ? '' : null;
}

export type GenreLookupOutcome =
  | { status: 'found'; categoryName: string; genre: string }
  | { status: 'not_found' }
  | { status: 'error'; error: string };

/**
 * ISBN 하나로 도서 분류(카테고리)를 조회해 장르를 추론한다.
 * Google Books 공개 ISBN 검색을 먼저 쓰고, YES24 API 키가 있으면 보조로 시도한다.
 * 포괄적 분류만 확인된 경우에는 status 'found'에 genre ''로 돌려준다(기존 장르를 덮어쓰지 않기 위함).
 */
export async function lookupGenreByIsbn(
  rawIsbn: string,
  opts: { yes24ApiKey?: string; bookSearchProxyUrl?: string } = {}
): Promise<GenreLookupOutcome> {
  const isbn = normalizeIsbn(rawIsbn);
  if (!isbn) return { status: 'not_found' };

  let sawError = false;
  let lastError = '';
  let genericCategory = '';

  try {
    const googleItems = await searchGoogleBooks(isbn, 'ISBN');
    const genre = inferGenreFromItems(googleItems);
    const cat = googleItems.find((i) => (i.categoryName || '').trim())?.categoryName || '';
    if (genre) {
      return { status: 'found', categoryName: cat, genre };
    }
    if (genre === '' && !genericCategory) genericCategory = cat;
  } catch (err) {
    sawError = true;
    lastError = (err as Error)?.message || 'Google Books 검색 오류';
  }

  const yes24Key = (opts.yes24ApiKey || '').trim();
  if (yes24Key) {
    try {
      const yes24Items = await searchYes24Books(
        yes24Key,
        isbn,
        'BOOK',
        opts.bookSearchProxyUrl?.trim()
      );
      const genre = inferGenreFromItems(yes24Items);
      const cat = yes24Items.find((i) => (i.categoryName || '').trim())?.categoryName || '';
      if (genre) {
        return { status: 'found', categoryName: cat, genre };
      }
      if (genre === '' && !genericCategory) genericCategory = cat;
    } catch (err) {
      sawError = true;
      lastError = (err as Error)?.message || '예스24 검색 오류';
    }
  }

  if (genericCategory) {
    return { status: 'found', categoryName: genericCategory, genre: '' };
  }
  if (sawError) return { status: 'error', error: lastError };
  return { status: 'not_found' };
}

/**
 * 장르 자동 보정 대상인지 판단한다.
 * - 도서(mediaType book)이고 ISBN이 있어야 분류를 다시 조회할 수 있다
 * - 장르가 비어 있거나, 예전 기본값인 '세계문학'으로 들어간 책만 대상으로 한다
 *   (사용자가 직접 고른 '한국소설'·'인문' 등 다른 장르는 그대로 유지)
 */
export function isGenreFixTarget(book: ReadingBook): boolean {
  if (getMediaType(book) !== 'book') return false;
  const genre = String(book.genre || '').trim();
  if (genre !== '' && genre !== LEGACY_DEFAULT_LITERATURE_GENRE) return false;
  return Boolean(normalizeIsbn(book.isbn13));
}

/** 보정 결과로 실제로 바꿀 장르가 있을 때만 패치를 만든다.
 *  - API가 포괄적 분류('')만 돌려주면 기존 장르(세계문학·한국소설·인문 등)를 절대 덮어쓰지 않는다
 *  - 기존에 사용자가 고른 유효 장르(기본값 '세계문학' 제외)는 명시적 결과로도 건드리지 않는다
 *  - API가 명시적으로 '한국소설'·'장르소설'·'세계문학' 등을 돌려준 경우에만 바꾼다 */
export function buildGenrePatch(
  target: Pick<ReadingBook, 'genre'>,
  outcome: GenreLookupOutcome
): Partial<ReadingBook> | null {
  if (outcome.status !== 'found') return null;
  const current = String(target.genre || '').trim();
  const next = String(outcome.genre || '').trim();
  if (!next || next === current) return null;
  if (current && current !== LEGACY_DEFAULT_LITERATURE_GENRE) return null;
  return { genre: next };
}

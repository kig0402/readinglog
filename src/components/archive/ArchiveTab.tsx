import React, { useEffect, useMemo } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { ReadingBook } from '../../types/reading';
import {
  getBookActivityEndDate,
  getMediaLabel,
  getMediaType,
  getStatusLabel,
  isShortStoryBook,
} from '../../utils/readingUtils';
import {
  ArchiveFilterState,
  ArchiveMediaFilter,
  ArchiveSegment,
  getArchiveCurrentYear,
} from '../../utils/archiveFilters';
import { BookCover } from '../common/BookCover';
import { MediaBadge } from '../common/MediaBadge';
import { StarRatingRow } from '../common/StarRating';

interface ArchiveTabProps {
  books: ReadingBook[];
  onSelectBook: (bookId: string) => void;
  /** 필터 상태는 App 상위 상태가 들고 있다(상세·탭 전환에도 유지) */
  filters: ArchiveFilterState;
  onFiltersChange: (next: ArchiveFilterState) => void;
  /** PC 3단 패널: 지금 3열 상세에 열려 있는 작품 id (목록에서 하이라이트) */
  selectedBookId?: string | null;
  /** PC 3단 패널: 지금 목록에 보이는 작품 id 순서를 알려 준다(첫 작품 자동 선택용) */
  onVisibleBooksChange?: (ids: string[]) => void;
}

type MediaFilter = ArchiveMediaFilter;
type StatTone = 'neutral' | 'sky' | 'emerald' | 'amber';

const CURRENT_YEAR = getArchiveCurrentYear();

// Year a work belongs to in the archive:
// completed -> endDate (fallback startDate), dropped -> droppedDate (fallback startDate), in_progress -> startDate
function getBookArchiveYear(book: ReadingBook): string | null {
  const raw =
    book.status === 'completed'
      ? book.endDate || book.startDate
      : book.status === 'dropped'
        ? book.droppedDate || book.startDate
        : book.startDate;
  if (!raw) return null;
  const match = raw.match(/^\d{4}/);
  return match ? match[0] : null;
}

const MEDIA_FILTERS: Array<{ key: MediaFilter; label: string }> = [
  { key: 'all', label: '전체' },
  { key: 'book', label: '도서' },
  { key: 'movie', label: '영화' },
  { key: 'drama', label: '드라마' },
  { key: 'other', label: '기타' },
];

const STAT_TONE_CLASSES: Record<StatTone, { idle: string; active: string }> = {
  neutral: {
    idle: 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300',
    active: 'bg-stone-900 border-stone-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900',
  },
  sky: {
    idle: 'bg-sky-50/90 dark:bg-sky-950/35 border-sky-200/70 dark:border-sky-900/50 text-sky-800 dark:text-sky-300',
    active: 'bg-sky-600 border-sky-600 text-white',
  },
  emerald: {
    idle: 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200/70 dark:border-emerald-900/50 text-emerald-800 dark:text-emerald-300',
    active: 'bg-emerald-600 border-emerald-600 text-white',
  },
  amber: {
    idle: 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200/70 dark:border-amber-900/50 text-amber-800 dark:text-amber-300',
    active: 'bg-amber-600 border-amber-600 text-white',
  },
};

export const ArchiveTab: React.FC<ArchiveTabProps> = ({
  books,
  onSelectBook,
  filters,
  onFiltersChange,
  selectedBookId = null,
  onVisibleBooksChange,
}) => {
  const { selectedYear, mediaFilter, segment, sortBy, genreFilter, authorFilter, onlyShortStories } =
    filters;

  const updateFilters = (patch: Partial<ArchiveFilterState>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  // Available years (always includes the current year) + '전체 기간'
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    set.add(CURRENT_YEAR);
    for (const b of books) {
      const y = getBookArchiveYear(b);
      if (y) set.add(y);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [books]);

  // 저장된 세션에서 되살린 연도가 지금 작품 목록에 없더라도 선택 상태가 보이도록 칩을 유지한다.
  const yearOptions = useMemo(() => {
    if (selectedYear === 'all' || availableYears.includes(selectedYear)) return availableYears;
    return [selectedYear, ...availableYears].sort((a, b) => b.localeCompare(a));
  }, [availableYears, selectedYear]);

  const yearBooks = useMemo(() => {
    if (selectedYear === 'all') return books;
    return books.filter((b) => getBookArchiveYear(b) === selectedYear);
  }, [books, selectedYear]);

  const mediaCounts = useMemo(() => {
    const map: Record<MediaFilter, number> = {
      all: yearBooks.length,
      book: 0,
      movie: 0,
      drama: 0,
      other: 0,
    };
    for (const b of yearBooks) {
      map[getMediaType(b)] += 1;
    }
    return map;
  }, [yearBooks]);

  const mediaFilteredBooks = useMemo(() => {
    if (mediaFilter === 'all') return yearBooks;
    return yearBooks.filter((b) => getMediaType(b) === mediaFilter);
  }, [yearBooks, mediaFilter]);

  const counts = useMemo(() => {
    let in_progress = 0;
    let completed = 0;
    let dropped = 0;
    for (const b of mediaFilteredBooks) {
      if (b.status === 'in_progress') in_progress += 1;
      else if (b.status === 'completed') completed += 1;
      else if (b.status === 'dropped') dropped += 1;
    }
    return { all: mediaFilteredBooks.length, in_progress, completed, dropped };
  }, [mediaFilteredBooks]);

  const statusSegments: Array<{ key: ArchiveSegment; label: string; tone: StatTone }> = useMemo(
    () => [
      { key: 'all', label: '전체', tone: 'neutral' },
      { key: 'in_progress', label: getStatusLabel('in_progress', mediaFilter), tone: 'sky' },
      { key: 'completed', label: getStatusLabel('completed', mediaFilter), tone: 'emerald' },
      { key: 'dropped', label: getStatusLabel('dropped', mediaFilter), tone: 'amber' },
    ],
    [mediaFilter]
  );

  const hasShortStories = useMemo(
    () =>
      (mediaFilter === 'all' || mediaFilter === 'book') &&
      mediaFilteredBooks.some((b) => isShortStoryBook(b)),
    [mediaFilteredBooks, mediaFilter]
  );
  const availableGenres = useMemo(
    () => Array.from(new Set(mediaFilteredBooks.map((b) => b.genre).filter(Boolean))).sort(),
    [mediaFilteredBooks]
  );
  const availableAuthors = useMemo(
    () => Array.from(new Set(mediaFilteredBooks.map((b) => b.author).filter(Boolean))).sort(),
    [mediaFilteredBooks]
  );

  const filteredBooks = useMemo(() => {
    const list = mediaFilteredBooks.filter((b) => {
      if (segment === 'in_progress' && b.status !== 'in_progress') return false;
      if (segment === 'completed' && b.status !== 'completed') return false;
      if (segment === 'dropped' && b.status !== 'dropped') return false;
      if (genreFilter !== 'all' && b.genre !== genreFilter) return false;
      if (authorFilter !== 'all' && b.author !== authorFilter) return false;
      if (onlyShortStories && !isShortStoryBook(b)) return false;
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'rating') {
        const ra = a.rating ?? -1;
        const rb = b.rating ?? -1;
        if (rb !== ra) return rb - ra;
      }
      const da = getBookActivityEndDate(a);
      const db = getBookActivityEndDate(b);
      if (db !== da) return db.localeCompare(da);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [mediaFilteredBooks, segment, genreFilter, authorFilter, onlyShortStories, sortBy]);

  useEffect(() => {
    onVisibleBooksChange?.(filteredBooks.map((b) => b.id));
  }, [filteredBooks, onVisibleBooksChange]);

  const handleSelectYear = (year: string) => {
    updateFilters({
      selectedYear: year,
      genreFilter: 'all',
      authorFilter: 'all',
      onlyShortStories: false,
    });
  };

  const handleSelectMedia = (next: MediaFilter) => {
    updateFilters({
      mediaFilter: next,
      genreFilter: 'all',
      authorFilter: 'all',
      onlyShortStories: next === 'all' || next === 'book' ? onlyShortStories : false,
    });
  };

  const yearLabel = selectedYear === 'all' ? '전체 기간' : `${selectedYear}년`;
  const mediaLabel = mediaFilter === 'all' ? '작품' : getMediaLabel(mediaFilter);
  const unitLabel = mediaFilter === 'book' ? '권' : '편';

  const emptyMessage = onlyShortStories
    ? `${yearLabel}에 단편소설 모음집이 없어요`
    : segment === 'in_progress'
      ? `${yearLabel}에 ${getStatusLabel('in_progress', mediaFilter)}인 ${mediaLabel}이 없어요`
      : segment === 'completed'
        ? `${yearLabel}에 ${getStatusLabel('completed', mediaFilter)}한 ${mediaLabel}이 없어요`
        : segment === 'dropped'
          ? `${yearLabel}에 ${getStatusLabel('dropped', mediaFilter)}한 ${mediaLabel}이 없어요`
          : `${yearLabel}에 기록된 ${mediaLabel}이 없어요`;

  return (
    <div className="px-2.5 pt-3 pb-nav-safe space-y-3">
      {/* Year Filter Bar: 전체 기간 | 2026년 | 2025년 ... */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(['all', ...yearOptions] as const).map((year) => {
          const isActive = selectedYear === year;
          return (
            <button
              key={year}
              type="button"
              onClick={() => handleSelectYear(year)}
              aria-pressed={isActive}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap active:scale-95 ${
                isActive
                  ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                  : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800'
              }`}
            >
              {year === 'all' ? '전체 기간' : `${year}년`}
            </button>
          );
        })}
      </div>

      {/* Row 1 Filter: 전체 | 도서 | 영화 | 드라마 | 기타 */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {MEDIA_FILTERS.map(({ key, label }) => {
          const isActive = mediaFilter === key;
          const cnt = mediaCounts[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectMedia(key)}
              aria-pressed={isActive}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap active:scale-95 flex items-center gap-1 ${
                isActive
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                  : 'bg-zinc-100/90 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200/80 dark:border-zinc-800'
              }`}
            >
              <span>{label}</span>
              <span
                className={`text-[10px] tabular-nums ${
                  isActive ? 'opacity-80' : 'text-zinc-400 dark:text-zinc-500'
                }`}
              >
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {/* Row 2 Status Filter: 4 Tappable Stat / Filter Boxes (adapts labels to Book vs Video) */}
      <div className="grid grid-cols-4 gap-1.5">
        {statusSegments.map(({ key, label, tone }) => {
          const isActive = segment === key;
          const toneCls = STAT_TONE_CLASSES[tone];
          return (
            <button
              key={key}
              type="button"
              onClick={() => updateFilters({ segment: key })}
              aria-pressed={isActive}
              className={`rounded-2xl border px-1 py-2.5 flex flex-col items-center justify-center gap-1 min-w-0 transition active:scale-95 ${
                isActive ? `${toneCls.active} shadow-sm` : toneCls.idle
              }`}
            >
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap opacity-85">
                {label}
              </span>
              <span className="flex items-baseline gap-0.5 whitespace-nowrap leading-none">
                <span className="text-xl font-extrabold tabular-nums">{counts[key]}</span>
                <span className="text-[10px] font-semibold opacity-80">{unitLabel}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Sort & Genre/Author Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => updateFilters({ sortBy: sortBy === 'latest' ? 'rating' : 'latest' })}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100" />
          {sortBy === 'latest' ? '최신순' : '별점순'}
        </button>

        {hasShortStories && (
          <button
            type="button"
            onClick={() => updateFilters({ onlyShortStories: !onlyShortStories })}
            aria-pressed={onlyShortStories}
            className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold transition active:scale-95 ${
              onlyShortStories
                ? 'bg-amber-600 border-amber-600 text-white'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            단편집만
          </button>
        )}

        <select
          value={genreFilter}
          onChange={(e) => updateFilters({ genreFilter: e.target.value })}
          className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300"
        >
          <option value="all">장르 전체</option>
          {availableGenres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>

        <select
          value={authorFilter}
          onChange={(e) => updateFilters({ authorFilter: e.target.value })}
          className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300"
        >
          <option value="all">작가/감독 전체</option>
          {availableAuthors.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {/* 3-Column Poster/Cover Grid: Aspect 2:3 + Media Badge + Title + Star Rating */}
      {filteredBooks.length === 0 ? (
        <div className="mt-6 p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-center">
          <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{emptyMessage}</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-5 pt-1">
          {filteredBooks.map((book) => {
            const mt = getMediaType(book);
            const isSelected = selectedBookId === book.id;
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelectBook(book.id)}
                aria-current={isSelected ? 'true' : undefined}
                data-selected={isSelected ? 'true' : undefined}
                className="group text-left flex flex-col active:scale-[0.97] transition min-w-0"
              >
                <div
                  className={`relative w-full aspect-[2/3] rounded-lg overflow-hidden shadow-sm border bg-zinc-100 dark:bg-zinc-800 ${
                    isSelected
                      ? 'border-zinc-900 dark:border-zinc-100 ring-2 ring-zinc-900 dark:ring-zinc-100 ring-offset-2 ring-offset-white dark:ring-offset-[#0B0D10]'
                      : 'border-zinc-200/70 dark:border-zinc-800'
                  }`}
                >
                  <BookCover
                    coverUrl={book.coverUrl}
                    title={book.title}
                    type={book.type}
                    mediaType={mt}
                    className="!w-full !h-full !rounded-none !border-0 !shadow-none"
                  />
                  {/* Media Type Badge */}
                  <div className="absolute top-1 left-1 flex items-center gap-1">
                    <MediaBadge mediaType={mt} variant="overlay" />
                  </div>
                  {isShortStoryBook(book) && (
                    <span className="absolute top-1 right-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/95 text-white shadow-sm leading-none">
                      단편집
                    </span>
                  )}
                </div>

                <h3
                  className={`mt-1.5 text-[13px] font-bold truncate leading-tight ${
                    isSelected
                      ? 'text-zinc-900 dark:text-white'
                      : 'text-zinc-900 dark:text-zinc-100'
                  }`}
                >
                  {book.title}
                </h3>

                <div className="mt-1 flex items-center gap-1">
                  <StarRatingRow rating={book.rating} size="xs" />
                  {book.rating != null && (
                    <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {book.rating.toFixed(1)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

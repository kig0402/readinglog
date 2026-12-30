import React, { useMemo, useState } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { ReadingBook } from '../../types/reading';
import { getBookActivityEndDate, isShortStoryBook } from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { StarRatingRow } from '../common/StarRating';

interface ArchiveTabProps {
  books: ReadingBook[];
  onSelectBook: (bookId: string) => void;
}

type ArchiveSegment = 'all' | 'reading' | 'completed' | 'dropped';
type SortKey = 'latest' | 'rating';
type StatTone = 'neutral' | 'sky' | 'emerald' | 'amber';

const CURRENT_YEAR = String(new Date().getFullYear());

// Year a book belongs to in the archive:
// completed -> endDate (fallback startDate), dropped -> droppedDate (fallback startDate), reading -> startDate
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

const STAT_SEGMENTS: Array<{ key: ArchiveSegment; label: string; tone: StatTone }> = [
  { key: 'all', label: '전체', tone: 'neutral' },
  { key: 'reading', label: '읽는중', tone: 'sky' },
  { key: 'completed', label: '완독', tone: 'emerald' },
  { key: 'dropped', label: '중도포기', tone: 'amber' },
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

export const ArchiveTab: React.FC<ArchiveTabProps> = ({ books, onSelectBook }) => {
  const [selectedYear, setSelectedYear] = useState<string>(CURRENT_YEAR);
  const [segment, setSegment] = useState<ArchiveSegment>('all');
  const [sortBy, setSortBy] = useState<SortKey>('latest');
  const [genreFilter, setGenreFilter] = useState('all');
  const [authorFilter, setAuthorFilter] = useState('all');
  const [onlyShortStories, setOnlyShortStories] = useState(false);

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

  const yearBooks = useMemo(() => {
    if (selectedYear === 'all') return books;
    return books.filter((b) => getBookArchiveYear(b) === selectedYear);
  }, [books, selectedYear]);

  const counts = useMemo(() => {
    let reading = 0;
    let completed = 0;
    let dropped = 0;
    for (const b of yearBooks) {
      if (b.status === 'reading') reading += 1;
      else if (b.status === 'completed') completed += 1;
      else if (b.status === 'dropped') dropped += 1;
    }
    return { all: yearBooks.length, reading, completed, dropped };
  }, [yearBooks]);

  const hasShortStories = useMemo(
    () => yearBooks.some((b) => isShortStoryBook(b)),
    [yearBooks]
  );
  const availableGenres = useMemo(
    () => Array.from(new Set(yearBooks.map((b) => b.genre).filter(Boolean))).sort(),
    [yearBooks]
  );
  const availableAuthors = useMemo(
    () => Array.from(new Set(yearBooks.map((b) => b.author).filter(Boolean))).sort(),
    [yearBooks]
  );

  const filteredBooks = useMemo(() => {
    const list = yearBooks.filter((b) => {
      if (segment === 'reading' && b.status !== 'reading') return false;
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
  }, [yearBooks, segment, genreFilter, authorFilter, onlyShortStories, sortBy]);

  const handleSelectYear = (year: string) => {
    setSelectedYear(year);
    setGenreFilter('all');
    setAuthorFilter('all');
    setOnlyShortStories(false);
  };

  const yearLabel = selectedYear === 'all' ? '전체 기간' : `${selectedYear}년`;

  const emptyMessage = onlyShortStories
    ? `${yearLabel}에 단편소설 모음집이 없어요`
    : segment === 'reading'
      ? `${yearLabel}에 읽는 중인 책이 없어요`
      : segment === 'completed'
        ? `${yearLabel}에 완독한 책이 없어요`
        : segment === 'dropped'
          ? `${yearLabel}에 중도포기한 책이 없어요`
          : `${yearLabel}에 기록된 책이 없어요`;

  return (
    <div className="px-2.5 pt-3 pb-nav-safe space-y-3.5">
      {/* Year Filter Bar: 전체 기간 | 2026년 | 2025년 ... */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(['all', ...availableYears] as const).map((year) => {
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

      {/* 4 Tappable Stat / Filter Boxes for the selected year */}
      <div className="grid grid-cols-4 gap-1.5">
        {STAT_SEGMENTS.map(({ key, label, tone }) => {
          const isActive = segment === key;
          const toneCls = STAT_TONE_CLASSES[tone];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSegment(key)}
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
                <span className="text-[10px] font-semibold opacity-80">권</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Sort & Genre/Author Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setSortBy((prev) => (prev === 'latest' ? 'rating' : 'latest'))}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-zinc-900 dark:text-zinc-100" />
          {sortBy === 'latest' ? '최신순' : '별점순'}
        </button>

        {hasShortStories && (
          <button
            type="button"
            onClick={() => setOnlyShortStories((v) => !v)}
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
          onChange={(e) => setGenreFilter(e.target.value)}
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
          onChange={(e) => setAuthorFilter(e.target.value)}
          className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300"
        >
          <option value="all">작가 전체</option>
          {availableAuthors.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {/* 3-Column BookJuk-style Bookshelf Grid: Cover + Title + Star Rating only */}
      {filteredBooks.length === 0 ? (
        <div className="mt-6 p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-center">
          <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">{emptyMessage}</p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-5 pt-1">
          {filteredBooks.map((book) => (
            <button
              key={book.id}
              type="button"
              onClick={() => onSelectBook(book.id)}
              className="group text-left flex flex-col active:scale-[0.97] transition min-w-0"
            >
              <div className="relative w-full aspect-[2/3] rounded-lg overflow-hidden shadow-sm border border-zinc-200/70 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800">
                <BookCover
                  coverUrl={book.coverUrl}
                  title={book.title}
                  type={book.type}
                  className="!w-full !h-full !rounded-none !border-0 !shadow-none"
                />
                {isShortStoryBook(book) && (
                  <span className="absolute top-1 left-1 text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/95 text-white shadow-sm leading-none">
                    단편집
                  </span>
                )}
              </div>

              <h3 className="mt-1.5 text-[13px] font-bold text-zinc-900 dark:text-zinc-100 truncate leading-tight">
                {book.title}
              </h3>

              <div className="mt-1">
                <StarRatingRow rating={book.rating} size="xs" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

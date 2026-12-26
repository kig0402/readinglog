import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search, X } from 'lucide-react';
import { ReadingAiLog, ReadingBook } from '../../types/reading';
import {
  getBookActivityEndDate,
  matchesFullTextSearch,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { StarRatingRow } from '../common/StarRating';

interface ArchiveTabProps {
  books: ReadingBook[];
  aiLogs: ReadingAiLog[];
  onSelectBook: (bookId: string) => void;
  onResumeBook: (bookId: string) => void;
}

type ArchiveSegment = 'all' | 'completed' | 'dropped';
type SortKey = 'latest' | 'rating';

export const ArchiveTab: React.FC<ArchiveTabProps> = ({
  books,
  aiLogs,
  onSelectBook,
}) => {
  const [segment, setSegment] = useState<ArchiveSegment>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('latest');
  const [genreFilter, setGenreFilter] = useState('all');
  const [authorFilter, setAuthorFilter] = useState('all');

  const logsByBookId = useMemo(() => {
    const map = new Map<string, ReadingAiLog[]>();
    for (const log of aiLogs) {
      const arr = map.get(log.bookId) || [];
      arr.push(log);
      map.set(log.bookId, arr);
    }
    return map;
  }, [aiLogs]);

  const counts = useMemo(() => {
    const completed = books.filter((b) => b.status === 'completed').length;
    const dropped = books.filter((b) => b.status === 'dropped').length;
    return { all: books.length, completed, dropped };
  }, [books]);

  const availableGenres = useMemo(
    () => Array.from(new Set(books.map((b) => b.genre).filter(Boolean))).sort(),
    [books]
  );
  const availableAuthors = useMemo(
    () => Array.from(new Set(books.map((b) => b.author).filter(Boolean))).sort(),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const list = books.filter((b) => {
      if (segment === 'completed' && b.status !== 'completed') return false;
      if (segment === 'dropped' && b.status !== 'dropped') return false;
      if (genreFilter !== 'all' && b.genre !== genreFilter) return false;
      if (authorFilter !== 'all' && b.author !== authorFilter) return false;
      if (searchQuery.trim()) {
        const bLogs = logsByBookId.get(b.id) || [];
        if (!matchesFullTextSearch(b, bLogs, searchQuery)) return false;
      }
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
  }, [books, segment, genreFilter, authorFilter, searchQuery, sortBy, logsByBookId]);

  return (
    <div className="px-2.5 pt-3 pb-nav-safe space-y-3.5">
      {/* Segment Tabs: 전체 | 완독 | 중도포기 */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-zinc-200/75 dark:bg-zinc-800/90">
        {(
          [
            ['all', `전체 ${counts.all}`],
            ['completed', `완독 ${counts.completed}`],
            ['dropped', `중도포기 ${counts.dropped}`],
          ] as const
        ).map(([seg, label]) => (
          <button
            key={seg}
            type="button"
            onClick={() => setSegment(seg)}
            className={`py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
              segment === seg
                ? seg === 'dropped'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Unified Full-Text Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="책 검색하기 (제목·작가·메모·AI 기록)"
          className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        )}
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
          <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
            {searchQuery.trim()
              ? `"${searchQuery}" 검색 결과가 없어요`
              : segment === 'dropped'
                ? '중도포기한 책이 없습니다'
                : '보관함에 표시할 책이 없습니다'}
          </p>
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
              <div className="w-full aspect-[2/3] rounded-lg overflow-hidden shadow-sm border border-zinc-200/70 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800">
                <BookCover
                  coverUrl={book.coverUrl}
                  title={book.title}
                  type={book.type}
                  className="!w-full !h-full !rounded-none !border-0 !shadow-none"
                />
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

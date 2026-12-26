import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BookmarkX,
  CheckCircle2,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ReadingAiLog, ReadingBook } from '../../types/reading';
import {
  diffDaysInclusive,
  formatKoreanDate,
  getBookActivityEndDate,
  matchesFullTextSearch,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { StarRatingBadge } from '../common/StarRating';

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
  onResumeBook,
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
      {/* Segment Tabs: 전체 | 완독 | 중도포기(별도보기) */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-stone-200/75 dark:bg-zinc-800/90">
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
            className={`py-2 rounded-xl text-xs font-bold transition ${
              segment === seg
                ? seg === 'dropped'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                : 'text-stone-600 dark:text-zinc-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Unified Full-Text Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="제목·작가·인물·사건·챕터요약·감상·포기사유·밑줄·AI토론 통합 검색"
          className="w-full pl-10 pr-9 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/90 dark:border-zinc-800 text-xs sm:text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-stone-400"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Sort & Genre/Author Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setSortBy((prev) => (prev === 'latest' ? 'rating' : 'latest'))}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-xs font-semibold text-stone-700 dark:text-zinc-300"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-brand-600 dark:text-emerald-400" />
          {sortBy === 'latest' ? '최신순' : '별점순'}
        </button>

        <select
          value={genreFilter}
          onChange={(e) => setGenreFilter(e.target.value)}
          className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-xs text-stone-700 dark:text-zinc-300"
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
          className="shrink-0 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-xs text-stone-700 dark:text-zinc-300"
        >
          <option value="all">작가 전체</option>
          {availableAuthors.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      {/* Dedicated Dropped Info Banner */}
      {segment === 'dropped' && (
        <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <BookmarkX className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            중도포기한 책의 모든 메모와 AI 기록이 보존됩니다. 카드를 눌러 열람하거나 언제든{' '}
            <b>다시 읽기</b>로 복귀할 수 있어요.
          </span>
        </div>
      )}

      {/* Results List */}
      {filteredBooks.length === 0 ? (
        <div className="mt-6 p-8 rounded-3xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 text-center">
          <p className="text-sm font-bold text-stone-700 dark:text-zinc-200">
            {searchQuery.trim()
              ? `"${searchQuery}" 검색 결과가 없어요`
              : segment === 'dropped'
                ? '중도포기한 책이 없습니다'
                : '보관함에 표시할 책이 없습니다'}
          </p>
          <p className="text-xs text-stone-400 dark:text-zinc-500 mt-1">
            {searchQuery.trim()
              ? '제목, 작가, 본문 메모, AI 토론 기록까지 모두 검색했습니다.'
              : '독서를 완료하거나 중도포기하면 이곳에 차곡차곡 쌓입니다.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBooks.map((book) => {
            const bLogs = logsByBookId.get(book.id) || [];

            // Dedicated Dropped Card Layout (when segment === 'dropped' or book.status === 'dropped')
            if (book.status === 'dropped') {
              return (
                <div
                  key={book.id}
                  onClick={() => onSelectBook(book.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onSelectBook(book.id)}
                  className="w-full text-left p-3.5 rounded-3xl bg-white dark:bg-zinc-900 border border-amber-200/90 dark:border-amber-900/60 shadow-sm active:scale-[0.99] transition cursor-pointer"
                >
                  <div className="flex items-start gap-3">
                    <BookCover
                      coverUrl={book.coverUrl}
                      title={book.title}
                      type={book.type}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            중도포기
                          </span>
                          <span className="text-[11px] text-stone-500 dark:text-zinc-400">
                            포기일 {formatKoreanDate(book.droppedDate)}
                          </span>
                        </div>
                        <StarRatingBadge rating={book.rating} />
                      </div>

                      <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 mt-1 line-clamp-2">
                        {book.title}
                      </h3>
                      <p className="text-xs text-stone-500 dark:text-zinc-400 truncate">
                        {book.author || '저자 미상'} · {book.genre}
                      </p>

                      {book.droppedPoint && (
                        <p className="mt-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                          중단 지점: {book.droppedPoint}
                        </p>
                      )}
                    </div>
                  </div>

                  {book.droppedReason && (
                    <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed line-clamp-3">
                      “{book.droppedReason}”
                    </div>
                  )}

                  <div className="mt-2.5 pt-2 border-t border-stone-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-zinc-400">
                      <span>
                        {book.type === 'literature'
                          ? `인물 ${book.characters.length} · 사건 ${book.events.length}`
                          : `챕터 ${book.chapters.length}`}
                      </span>
                      {bLogs.length > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400 font-medium">
                          <Sparkles className="w-3 h-3" />
                          AI 기록 {bLogs.length}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onResumeBook(book.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-brand-50 dark:bg-emerald-950/60 text-brand-700 dark:text-emerald-300 text-xs font-bold active:scale-95 transition"
                    >
                      <RotateCcw className="w-3 h-3" />
                      다시 읽기
                    </button>
                  </div>
                </div>
              );
            }

            // Standard Completed / Reading Archive Card
            const completedDays =
              book.status === 'completed'
                ? diffDaysInclusive(book.startDate, book.endDate)
                : null;

            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelectBook(book.id)}
                className="w-full text-left p-3.5 rounded-3xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 shadow-sm active:scale-[0.99] transition flex items-start gap-3"
              >
                <BookCover
                  coverUrl={book.coverUrl}
                  title={book.title}
                  type={book.type}
                  size="sm"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {book.status === 'completed' ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          완독 · {completedDays}일
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                          독서중 · D+{diffDaysInclusive(book.startDate)}
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400">
                        {book.type === 'literature' ? '문학' : '비문학'}
                      </span>
                    </div>
                    <StarRatingBadge rating={book.rating} />
                  </div>

                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 mt-1 line-clamp-2">
                    {book.title}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-zinc-400 truncate mt-0.5">
                    {book.author || '저자 미상'} · {book.genre}
                  </p>

                  {book.review.trim() && (
                    <p className="text-xs text-stone-600 dark:text-zinc-300 line-clamp-2 mt-1.5 leading-relaxed">
                      {book.review.trim()}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-stone-400 dark:text-zinc-500">
                    <span>
                      {formatKoreanDate(book.startDate)} ~{' '}
                      {book.status === 'completed' ? formatKoreanDate(book.endDate) : '독서중'}
                    </span>
                    {bLogs.length > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400 font-medium">
                        <Sparkles className="w-3 h-3" />
                        AI 토론 {bLogs.length}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

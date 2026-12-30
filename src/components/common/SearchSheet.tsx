import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { ReadingAiLog, ReadingBook } from '../../types/reading';
import {
  findShortStoryMatch,
  getBookActivityEndDate,
  getMediaType,
  getStatusLabel,
  matchesFullTextSearch,
} from '../../utils/readingUtils';
import { BookCover } from './BookCover';
import { MediaBadge } from './MediaBadge';
import { StarRatingRow } from './StarRating';

interface SearchSheetProps {
  open: boolean;
  books: ReadingBook[];
  aiLogs: ReadingAiLog[];
  onClose: () => void;
  onSelectBook: (book: ReadingBook) => void;
}

const STATUS_BADGE_STYLE: Record<ReadingBook['status'], string> = {
  in_progress: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  dropped: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
};

export const SearchSheet: React.FC<SearchSheetProps> = ({
  open,
  books,
  aiLogs,
  onClose,
  onSelectBook,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reset query, lock body scroll, handle Escape, and focus input whenever opened
  useEffect(() => {
    if (!open) return;
    setQuery('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const logsByBookId = useMemo(() => {
    const map = new Map<string, ReadingAiLog[]>();
    for (const log of aiLogs) {
      const arr = map.get(log.bookId) || [];
      arr.push(log);
      map.set(log.bookId, arr);
    }
    return map;
  }, [aiLogs]);

  const trimmedQuery = query.trim();

  const results = useMemo(() => {
    if (!trimmedQuery) return [];
    return books
      .filter((b) => matchesFullTextSearch(b, logsByBookId.get(b.id) || [], trimmedQuery))
      .sort((a, b) => {
        const da = getBookActivityEndDate(a);
        const db = getBookActivityEndDate(b);
        if (db !== da) return db.localeCompare(da);
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
  }, [books, logsByBookId, trimmedQuery]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="작품 검색"
    >
      <div className="mx-auto w-full max-w-lg h-full px-2.5 pt-2.5 pb-2 flex flex-col pointer-events-none">
        <div
          className="pointer-events-auto flex-1 min-h-0 flex flex-col rounded-3xl bg-white dark:bg-[#16191F] shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden animate-search-in"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search Header */}
          <div className="p-3 border-b border-zinc-200/70 dark:border-zinc-800 space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="제목·작가·배우·회차·메모·대사·AI 기록 검색"
                  className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    aria-label="검색어 지우기"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 -m-1 rounded-full text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="검색 닫기"
                className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800 active:scale-95 transition shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {trimmedQuery && (
              <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 px-1">
                검색 결과 {results.length}건
              </p>
            )}
          </div>

          {/* Results */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 pb-safe">
            {!trimmedQuery ? (
              <div className="mt-10 px-4 text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 flex items-center justify-center mb-3">
                  <Search className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                  모든 작품을 한 번에 검색해요
                </p>
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  도서·영화·드라마·기타의 제목·출연진·회차 메모·대사부터
                  <br />
                  단편별 줄거리, AI 토론 기록까지 모두 찾아줘요.
                </p>
              </div>
            ) : results.length === 0 ? (
              <div className="mt-8 p-8 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-center">
                <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
                  “{trimmedQuery}” 검색 결과가 없어요
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  다른 키워드로 검색해 보세요.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {results.map((book) => {
                  const mediaType = getMediaType(book);
                  const statusLabel = getStatusLabel(book.status, mediaType);
                  const storyMatch = findShortStoryMatch(book, trimmedQuery);
                  return (
                    <button
                      key={book.id}
                      type="button"
                      onClick={() => onSelectBook(book)}
                      className="w-full text-left p-2.5 rounded-2xl bg-white dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 active:scale-[0.99] transition flex items-center gap-3"
                    >
                      <BookCover
                        coverUrl={book.coverUrl}
                        title={book.title}
                        type={book.type}
                        mediaType={mediaType}
                        size="xs"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <MediaBadge mediaType={mediaType} />
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE_STYLE[book.status]}`}
                          >
                            {statusLabel}
                          </span>
                          <StarRatingRow rating={book.rating} size="xs" />
                        </div>
                        <h4 className="mt-0.5 text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {book.title}
                        </h4>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {book.author || (mediaType === 'book' ? '저자 미상' : '')}
                          {book.author && book.genre ? ' · ' : ''}
                          {book.genre || ''}
                        </p>
                        {storyMatch && (
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 truncate">
                            단편 「{storyMatch.title.trim() || '제목 없는 단편'}」 일치
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

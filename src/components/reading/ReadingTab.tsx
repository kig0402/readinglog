import React from 'react';
import { BookOpen, Calendar, ChevronRight, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { ReadingAiLog, ReadingBook } from '../../types/reading';
import {
  diffDaysInclusive,
  formatKoreanDate,
  getSortedShortStories,
  isShortStoryBook,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';

interface ReadingTabProps {
  books: ReadingBook[];
  aiLogs: ReadingAiLog[];
  onSelectBook: (bookId: string) => void;
  onOpenAddBook: () => void;
}

export const ReadingTab: React.FC<ReadingTabProps> = ({
  books,
  aiLogs,
  onSelectBook,
  onOpenAddBook,
}) => {
  const readingBooks = books
    .filter((b) => b.status === 'reading')
    .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));

  return (
    <div className="px-2.5 pt-3 pb-nav-safe space-y-3.5">
      {/* Header Summary Strip */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-zinc-900 dark:text-zinc-100 tracking-tight">
            지금 읽고 있는 책
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {readingBooks.length > 0
              ? `병렬 독서 ${readingBooks.length}권 진행 중 · 카드를 눌러 기록하세요`
              : '오른쪽 아래 + 버튼으로 첫 책을 등록해 보세요'}
          </p>
        </div>
        {readingBooks.length > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-bold tabular-nums border border-zinc-200 dark:border-zinc-700">
            {readingBooks.length}권
          </span>
        )}
      </div>

      {/* Empty State */}
      {readingBooks.length === 0 ? (
        <div className="mt-10 rounded-3xl bg-white dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800 p-8 text-center shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 flex items-center justify-center mb-4">
            <BookOpen className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            현재 읽고 있는 책이 없어요
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
            예스24·Google Books 검색으로 표지·페이지·목차를 자동 불러오고
            <br />
            문학/비문학 맞춤 템플릿으로 기록을 시작해 보세요.
          </p>
          <button
            type="button"
            onClick={onOpenAddBook}
            className="mt-5 inline-flex items-center gap-1.5 px-5 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-sm font-bold shadow-sm active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />새 책 등록하기
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {readingBooks.map((book) => {
            const days = diffDaysInclusive(book.startDate);
            const logCount = aiLogs.filter((l) => l.bookId === book.id).length;
            const noteHint =
              isShortStoryBook(book)
                ? `수록 단편 ${getSortedShortStories(book).length}편 · 밑줄 ${book.quotes.length}`
                : book.type === 'literature'
                  ? `인물 ${book.characters.length} · 사건 ${book.events.length} · 밑줄 ${book.quotes.length}`
                  : `챕터 ${book.chapters.filter((c) => c.summary.trim() || c.thoughts.trim()).length}/${book.chapters.length} · 밑줄 ${book.quotes.length}`;

            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onSelectBook(book.id)}
                className="w-full text-left p-3.5 rounded-3xl bg-white dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-800 shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:border-zinc-400 dark:hover:border-zinc-600 active:scale-[0.985] transition flex items-stretch gap-3.5"
              >
                <BookCover
                  coverUrl={book.coverUrl}
                  title={book.title}
                  type={book.type}
                  size="md"
                />

                <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap mb-1">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          book.type === 'literature'
                            ? 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
                            : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        }`}
                      >
                        {book.type === 'literature'
                          ? isShortStoryBook(book)
                            ? '문학 · 단편집'
                            : '문학'
                          : '비문학'}
                      </span>
                      {book.genre && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                          {book.genre}
                        </span>
                      )}
                      {book.resumedCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300">
                          <RotateCcw className="w-2.5 h-2.5" />
                          다시 읽기
                        </span>
                      )}
                    </div>

                    <h3 className="text-[15px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2 break-keep">
                      {book.title}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                      {book.author || '저자 미상'}
                      {book.totalPages ? ` · ${book.totalPages}p` : ''}
                    </p>
                  </div>

                  <div className="pt-2 mt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span>{formatKoreanDate(book.startDate)}</span>
                        <span className="px-1.5 py-0.2 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[11px] font-extrabold tabular-nums">
                          D+{days}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        <span>{noteHint}</span>
                        {logCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-violet-600 dark:text-violet-400 font-medium">
                            <Sparkles className="w-3 h-3" />
                            AI {logCount}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Floating Action Button (Galaxy S25 right-thumb friendly) */}
      <button
        type="button"
        onClick={onOpenAddBook}
        aria-label="새 책 등록"
        className="fixed right-5 bottom-[calc(5.25rem+var(--sab))] z-30 w-14 h-14 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 shadow-lg shadow-black/20 flex items-center justify-center active:scale-90 transition"
      >
        <Plus className="w-7 h-7 stroke-[2.5]" />
      </button>
    </div>
  );
};

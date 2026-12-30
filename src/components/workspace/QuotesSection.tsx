import React, { useState } from 'react';
import { Plus, Quote, Trash2 } from 'lucide-react';
import { MediaType, QuoteNote } from '../../types/reading';
import { generateId } from '../../utils/readingUtils';
import { buildQuoteDraftText } from '../../utils/harusayu';
import { HarusayuSendButton } from '../common/HarusayuSendButton';

interface QuotesSectionProps {
  quotes: QuoteNote[];
  bookTitle: string;
  bookAuthor: string;
  mediaType?: MediaType;
  onChange: (next: QuoteNote[]) => void;
}

export const QuotesSection: React.FC<QuotesSectionProps> = ({
  quotes,
  bookTitle,
  bookAuthor,
  mediaType = 'book',
  onChange,
}) => {
  const isBook = mediaType === 'book';
  const [text, setText] = useState('');
  const [page, setPage] = useState('');
  const [memo, setMemo] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const item: QuoteNote = {
      id: generateId('qt'),
      page: page.trim(),
      text: text.trim(),
      memo: memo.trim() || undefined,
      createdAt: Date.now(),
    };
    onChange([item, ...quotes]);
    setText('');
    setPage('');
    setMemo('');
  };

  const handleDelete = (id: string) => {
    onChange(quotes.filter((q) => q.id !== id));
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Quote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            {isBook ? '인상 깊은 문장 (밑줄)' : '인상 깊은 대사 · 문장'}
          </h3>
        </div>
        <span className="text-xs text-zinc-400 tabular-nums">{quotes.length}개</span>
      </div>

      <form onSubmit={handleAdd} className="space-y-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder={
            isBook
              ? '기억하고 싶은 구절을 빠르게 남겨 보세요'
              : '기억하고 싶은 대사나 문장을 빠르게 남겨 보세요'
          }
          className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={page}
            onChange={(e) => setPage(e.target.value)}
            placeholder={isBook ? '페이지 (p.)' : '장면/회차'}
            className="w-24 shrink-0 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
          />
          <input
            type="text"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="짧은 메모 (선택)"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="px-3.5 py-2 rounded-xl bg-zinc-900 disabled:opacity-40 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold flex items-center gap-1 shrink-0 active:scale-95 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            추가
          </button>
        </div>
      </form>

      {quotes.length > 0 && (
        <div className="space-y-2 pt-1">
          {quotes.map((q) => (
            <div
              key={q.id}
              className="p-3 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-amber-400 dark:border-amber-600"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 flex-1 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  “{q.text}”
                </p>
                <button
                  type="button"
                  onClick={() => handleDelete(q.id)}
                  className="p-1.5 text-zinc-400 hover:text-rose-500 shrink-0"
                  aria-label="문장 삭제"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="mt-1.5 flex items-end justify-between gap-2">
                <div className="min-w-0 flex-1 flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {q.page && (
                    <span className="font-semibold shrink-0">
                      {isBook ? `p.${q.page}` : q.page}
                    </span>
                  )}
                  {q.memo && <span className="min-w-0 break-words">· {q.memo}</span>}
                </div>
                <HarusayuSendButton
                  text={buildQuoteDraftText({ title: bookTitle, author: bookAuthor }, q)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

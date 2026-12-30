import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookText,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { ReadingBook, ShortStoryNote } from '../../types/reading';
import { generateId, getSortedShortStories } from '../../utils/readingUtils';

interface ShortStoryEditorProps {
  book: ReadingBook;
  onUpdateBook: (patch: Partial<ReadingBook>) => void;
}

function storyStatusHint(story: ShortStoryNote): string {
  const parts: string[] = [];
  if (story.characters.trim()) parts.push('등장인물');
  if (story.plot.trim()) parts.push('줄거리');
  if (story.memo.trim()) parts.push('메모');
  if (parts.length === 0) return '제목과 내용을 입력해 주세요';
  return `${parts.join(' · ')} 기록됨`;
}

export const ShortStoryEditor: React.FC<ShortStoryEditorProps> = ({ book, onUpdateBook }) => {
  const stories = getSortedShortStories(book);
  const [expandedId, setExpandedId] = useState<string | null>(() => stories[0]?.id ?? null);

  const commit = (next: ShortStoryNote[]) => {
    onUpdateBook({ shortStories: next.map((s, i) => ({ ...s, order: i })) });
  };

  const handleAdd = () => {
    const story: ShortStoryNote = {
      id: generateId('story'),
      title: '',
      characters: '',
      plot: '',
      memo: '',
      order: stories.length,
    };
    commit([...stories, story]);
    setExpandedId(story.id);
  };

  const handleChange = (
    id: string,
    field: 'title' | 'characters' | 'plot' | 'memo',
    value: string
  ) => {
    commit(stories.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleMove = (id: string, delta: -1 | 1) => {
    const idx = stories.findIndex((s) => s.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= stories.length) return;
    const next = stories.slice();
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    commit(next);
  };

  const handleDelete = (story: ShortStoryNote) => {
    const label = story.title.trim() || '제목 없는 단편';
    const ok = window.confirm(
      `「${label}」을(를) 삭제할까요?\n이 단편에 적은 등장인물·줄거리·메모도 함께 삭제됩니다.`
    );
    if (!ok) return;
    commit(stories.filter((s) => s.id !== story.id));
    if (expandedId === story.id) setExpandedId(null);
  };

  // 단일 작품(장편) 문학에서 단편집으로 전환한 경우, 기존 기록을 보존하고 첫 단편으로 옮길 수 있게 한다.
  const legacyCharacterLines = book.characters.map((c) =>
    c.role.trim() ? `${c.name} — ${c.role.trim()}` : c.name
  );
  const legacyEventsText = book.events
    .map((e, i) => `[${e.location || `#${i + 1}`}] ${e.summary}`)
    .join('\n');
  const legacyHasContent =
    legacyCharacterLines.length > 0 || book.events.length > 0 || book.fullPlot.trim().length > 0;
  const legacyPlot = book.fullPlot.trim() || legacyEventsText;

  const handleMoveLegacyToStory = () => {
    const ok = window.confirm(
      `기존 등장인물 ${book.characters.length}명 · 사건 ${book.events.length}건 · 줄거리 기록을 ${
        stories.length === 0 ? '첫 단편' : '새 단편'
      }으로 옮기고 기존 칸은 비웁니다.\n계속할까요?`
    );
    if (!ok) return;
    const story: ShortStoryNote = {
      id: generateId('story'),
      title: '',
      characters: legacyCharacterLines.join('\n'),
      plot: legacyPlot,
      memo: '',
      order: stories.length,
    };
    const nextStories = [...stories, story].map((s, i) => ({ ...s, order: i }));
    onUpdateBook({
      shortStories: nextStories,
      characters: [],
      events: [],
      fullPlot: '',
    });
    setExpandedId(story.id);
  };

  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookMarked className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">수록 단편</h3>
            <span className="text-xs text-zinc-400 tabular-nums shrink-0">{stories.length}편</span>
          </div>
          <button
            type="button"
            onClick={handleAdd}
            aria-label="단편 추가"
            className="shrink-0 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold flex items-center gap-1 active:scale-95 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            단편 추가
          </button>
        </div>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
          한 권에 실린 단편마다 편 제목·등장인물·줄거리를 나눠 적어 보세요. 입력한 내용은 자동으로
          저장됩니다.
        </p>

        {legacyHasContent && (
          <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 space-y-2">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
              기존 단일 작품 기록이 남아 있어요
            </p>
            <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90 leading-relaxed">
              전환 전에 적어 둔 등장인물 {book.characters.length}명 · 사건 {book.events.length}건 ·
              줄거리는 삭제되지 않고 보존돼요. 한 단편으로 옮겨 시작할 수 있어요.
            </p>
            <button
              type="button"
              onClick={handleMoveLegacyToStory}
              className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold active:scale-95 transition"
            >
              {stories.length === 0 ? '첫 단편으로 옮기기' : '기존 기록을 새 단편으로 옮기기'}
            </button>
          </div>
        )}

        {stories.length === 0 ? (
          <button
            type="button"
            onClick={handleAdd}
            aria-label="첫 단편 추가"
            className="w-full py-7 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/40 text-center space-y-1.5 active:scale-[0.99] transition"
          >
            <span className="mx-auto w-9 h-9 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </span>
            <span className="block text-sm font-bold text-zinc-800 dark:text-zinc-200">
              아직 등록된 단편이 없어요
            </span>
            <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
              버튼을 눌러 수록된 단편을 하나씩 추가해 보세요
            </span>
          </button>
        ) : (
          <div className="space-y-2">
            {stories.map((story, idx) => {
              const isOpen = expandedId === story.id;
              return (
                <div
                  key={story.id}
                  className={`rounded-2xl border overflow-hidden transition ${
                    isOpen
                      ? 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-600 shadow-sm'
                      : 'bg-zinc-50/90 dark:bg-zinc-950/60 border-zinc-200/70 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-0.5 px-2 py-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : story.id)}
                      aria-expanded={isOpen}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left py-0.5"
                    >
                      <span
                        className={`shrink-0 w-7 h-7 rounded-xl text-[11px] font-extrabold flex items-center justify-center tabular-nums ${
                          isOpen
                            ? 'bg-amber-500 text-white'
                            : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {story.title.trim() || '제목 없는 단편'}
                        </span>
                        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {storyStatusHint(story)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(story.id, -1)}
                      disabled={idx === 0}
                      aria-label={`${idx + 1}번 단편 위로 이동`}
                      className="p-1.5 text-zinc-400 disabled:opacity-25 hover:text-zinc-900 dark:hover:text-white"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(story.id, 1)}
                      disabled={idx === stories.length - 1}
                      aria-label={`${idx + 1}번 단편 아래로 이동`}
                      className="p-1.5 text-zinc-400 disabled:opacity-25 hover:text-zinc-900 dark:hover:text-white"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(story)}
                      aria-label={`${idx + 1}번 단편 삭제`}
                      className="p-1.5 text-zinc-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : story.id)}
                      aria-label={isOpen ? `${idx + 1}번 단편 접기` : `${idx + 1}번 단편 펼치기`}
                      className="p-1 text-zinc-400"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-2.5 space-y-2.5 border-t border-zinc-200/70 dark:border-zinc-800">
                      <div>
                        <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                          편 제목
                        </label>
                        <input
                          type="text"
                          value={story.title}
                          onChange={(e) => handleChange(story.id, 'title', e.target.value)}
                          aria-label={`${idx + 1}번 단편 제목`}
                          placeholder="예: 날개, 소나기, 메밀꽃 필 무렵"
                          className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                          <Users className="w-3 h-3" />
                          등장인물
                        </label>
                        <textarea
                          value={story.characters}
                          onChange={(e) => handleChange(story.id, 'characters', e.target.value)}
                          aria-label={`${idx + 1}번 단편 등장인물`}
                          rows={2}
                          placeholder="인물 이름과 특징·관계 (예: 허생 — 선비, 아내 — …)"
                          className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                          <BookText className="w-3 h-3" />
                          줄거리
                        </label>
                        <textarea
                          value={story.plot}
                          onChange={(e) => handleChange(story.id, 'plot', e.target.value)}
                          aria-label={`${idx + 1}번 단편 줄거리`}
                          rows={4}
                          placeholder="이 단편의 줄거리를 간단히 정리해 보세요."
                          className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                          한줄평 · 메모 (선택)
                        </label>
                        <textarea
                          value={story.memo}
                          onChange={(e) => handleChange(story.id, 'memo', e.target.value)}
                          aria-label={`${idx + 1}번 단편 메모`}
                          rows={2}
                          placeholder="인상 깊었던 장면이나 한 줄 감상을 남겨 보세요."
                          className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {stories.length > 0 && (
          <button
            type="button"
            onClick={handleAdd}
            aria-label="단편 추가 (목록 끝)"
            className="w-full py-2.5 rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center gap-1 active:scale-[0.99] transition"
          >
            <Plus className="w-3.5 h-3.5" />
            단편 추가
          </button>
        )}
      </section>
    </div>
  );
};

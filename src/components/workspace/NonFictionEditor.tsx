import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Camera,
  ChevronDown,
  ChevronUp,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ChapterNote, ReadingBook, ReadingSettings } from '../../types/reading';
import { extractChaptersFromImage, refineTocToChapters } from '../../services/gemini';
import { fileToCompressedBase64, generateId } from '../../utils/readingUtils';
import { QuotesSection } from './QuotesSection';

interface NonFictionEditorProps {
  book: ReadingBook;
  subTab: 'chapters' | 'review';
  settings: ReadingSettings;
  onUpdateBook: (patch: Partial<ReadingBook>) => void;
  onToast: (msg: string) => void;
}

export const NonFictionEditor: React.FC<NonFictionEditorProps> = ({
  book,
  subTab,
  settings,
  onUpdateBook,
  onToast,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(book.chapters[0]?.id || null);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [refineLoading, setRefineLoading] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const sortedChapters = book.chapters.slice().sort((a, b) => a.order - b.order);

  const appendChapterTitles = (titles: string[], replaceExisting = false) => {
    const base = replaceExisting ? [] : sortedChapters;
    const added: ChapterNote[] = titles.map((t, idx) => ({
      id: generateId('ch'),
      title: t,
      summary: '',
      thoughts: '',
      order: base.length + idx,
    }));
    const next = [...base, ...added];
    onUpdateBook({ chapters: next });
    if (added[0]) setExpandedId(added[0].id);
  };

  const handleRefineAladinToc = async () => {
    if (!book.rawToc.trim()) {
      onToast('알라딘에서 불러온 목차가 없습니다. 목차 사진 OCR이나 직접 추가를 이용해 주세요.');
      return;
    }
    if (!settings.geminiApiKey.trim()) {
      onToast('설정에서 Gemini API 키를 먼저 입력해 주세요.');
      return;
    }
    setRefineLoading(true);
    try {
      const titles = await refineTocToChapters(settings.geminiApiKey, book.title, book.rawToc);
      if (titles.length === 0) {
        onToast('목차에서 챕터를 추출하지 못했어요.');
        return;
      }
      const shouldReplace =
        book.chapters.length > 0 &&
        book.chapters.every((c) => !c.summary.trim() && !c.thoughts.trim());
      appendChapterTitles(titles, shouldReplace);
      onToast(`AI가 ${titles.length}개의 큰 챕터를 정리해 생성했어요.`);
    } catch (err) {
      onToast((err as Error).message || '목차 정제 중 오류가 발생했어요.');
    } finally {
      setRefineLoading(false);
    }
  };

  const handleOcrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!settings.geminiApiKey.trim()) {
      onToast('목차 사진 OCR을 사용하려면 설정에서 Gemini API 키를 먼저 입력해 주세요.');
      return;
    }
    setOcrLoading(true);
    try {
      const { base64, mimeType } = await fileToCompressedBase64(file);
      const titles = await extractChaptersFromImage(
        settings.geminiApiKey,
        book.title,
        base64,
        mimeType
      );
      if (titles.length === 0) {
        onToast('사진에서 목차 제목을 인식하지 못했어요. 더 선명하게 촬영해 보세요.');
        return;
      }
      appendChapterTitles(titles, false);
      onToast(`목차 사진에서 ${titles.length}개의 큰 챕터를 자동 생성했어요!`);
    } catch (err) {
      onToast((err as Error).message || '목차 사진 OCR 중 오류가 발생했어요.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleManualAddChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterTitle.trim()) return;
    appendChapterTitles([newChapterTitle.trim()], false);
    setNewChapterTitle('');
  };

  const updateChapter = (id: string, patch: Partial<ChapterNote>) => {
    onUpdateBook({
      chapters: book.chapters.map((ch) => (ch.id === id ? { ...ch, ...patch } : ch)),
    });
  };

  const deleteChapter = (id: string) => {
    const remaining = sortedChapters
      .filter((ch) => ch.id !== id)
      .map((ch, idx) => ({ ...ch, order: idx }));
    onUpdateBook({ chapters: remaining });
  };

  const moveChapter = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sortedChapters.length) return;
    const arr = [...sortedChapters];
    const [moved] = arr.splice(index, 1);
    arr.splice(target, 0, moved);
    onUpdateBook({
      chapters: arr.map((ch, idx) => ({ ...ch, order: idx })),
    });
  };

  if (subTab === 'chapters') {
    const filledCount = sortedChapters.filter(
      (c) => c.summary.trim() || c.thoughts.trim()
    ).length;

    return (
      <div className="space-y-4">
        {/* 1. 큰 챕터(목차) 설정 도구 */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                1. 큰 챕터(목차) 설정
              </h3>
            </div>
            <span className="text-xs text-zinc-400 tabular-nums">
              요약 {filledCount}/{sortedChapters.length}
            </span>
          </div>

          {/* Aladin AI Refine + Camera/Image OCR buttons */}
          <div className="flex flex-wrap gap-2">
            {book.rawToc.trim() && (
              <button
                type="button"
                disabled={refineLoading}
                onClick={handleRefineAladinToc}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 active:scale-95 transition"
              >
                {refineLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                불러온 목차 → AI 정제
              </button>
            )}

            <button
              type="button"
              disabled={ocrLoading}
              onClick={() => cameraInputRef.current?.click()}
              className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition"
            >
              {ocrLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              목차 촬영 OCR
            </button>

            <button
              type="button"
              disabled={ocrLoading}
              onClick={() => galleryInputRef.current?.click()}
              className="px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              이미지 OCR
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleOcrFile}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleOcrFile}
              className="hidden"
            />
          </div>

          {/* Manual chapter add */}
          <form onSubmit={handleManualAddChapter} className="flex gap-2">
            <input
              type="text"
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              placeholder="새 큰 챕터 제목 직접 추가 (예: 1장. 사유의 시작)"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={!newChapterTitle.trim()}
              className="px-3.5 py-2.5 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 disabled:opacity-40 text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Plus className="w-4 h-4" />
              추가
            </button>
          </form>
        </section>

        {/* 2. 챕터별 요약 및 단상 (아코디언) */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 px-1">
            2. 챕터별 요약 및 단상 (터치해 펼치기)
          </h3>

          {sortedChapters.length === 0 ? (
            <div className="p-6 rounded-3xl bg-white dark:bg-zinc-900 border border-dashed border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-400 dark:text-zinc-500 leading-relaxed">
              위 버튼으로 불러온 목차를 AI로 정제하거나 목차 사진을 촬영해 보세요.
              <br />
              큰 챕터별 아코디언 요약 칸이 자동으로 만들어집니다.
            </div>
          ) : (
            sortedChapters.map((ch, idx) => {
              const isOpen = expandedId === ch.id;
              const hasContent = Boolean(ch.summary.trim() || ch.thoughts.trim());
              return (
                <div
                  key={ch.id}
                  className={`rounded-3xl bg-white dark:bg-zinc-900 border transition overflow-hidden ${
                    isOpen
                      ? 'border-indigo-400 dark:border-indigo-600 shadow-sm'
                      : 'border-zinc-200/80 dark:border-zinc-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : ch.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${
                          hasContent
                            ? 'bg-indigo-600 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                        {ch.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasContent && !isOpen && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          작성됨
                        </span>
                      )}
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-zinc-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={ch.title}
                          onChange={(e) => updateChapter(ch.id, { title: e.target.value })}
                          className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold"
                          placeholder="챕터 제목"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveChapter(idx, -1)}
                          className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 disabled:opacity-30"
                          aria-label="위로 이동"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedChapters.length - 1}
                          onClick={() => moveChapter(idx, 1)}
                          className="p-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 disabled:opacity-30"
                          aria-label="아래로 이동"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteChapter(ch.id)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          aria-label="챕터 삭제"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                          핵심 요약
                        </label>
                        <textarea
                          value={ch.summary}
                          onChange={(e) => updateChapter(ch.id, { summary: e.target.value })}
                          rows={4}
                          placeholder="이 챕터의 핵심 논지, 개념, 근거를 요약해 보세요."
                          className="w-full mt-1 px-3 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                          나의 단상 (느낀 점 · 질문)
                        </label>
                        <textarea
                          value={ch.thoughts}
                          onChange={(e) => updateChapter(ch.id, { thoughts: e.target.value })}
                          rows={3}
                          placeholder="읽으며 떠오른 생각, 동의하거나 의문이 든 지점을 적어 보세요."
                          className="w-full mt-1 px-3 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    );
  }

  // subTab === 'review' -> 3. 최종 전체 요약 & 감상 + 4. 인상 깊은 문장(밑줄)
  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            3. 최종 전체 요약 & 감상
          </h3>
        </div>
        <textarea
          value={book.review}
          onChange={(e) => onUpdateBook({ review: e.target.value })}
          rows={8}
          placeholder="책 전체의 핵심 요점, 저자가 궁극적으로 말하고자 하는 바, 나만의 결론과 감상을 종합 정리해 보세요."
          className="w-full px-3.5 py-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </section>

      <QuotesSection
        quotes={book.quotes}
        bookTitle={book.title}
        bookAuthor={book.author}
        onChange={(next) => onUpdateBook({ quotes: next })}
      />
    </div>
  );
};

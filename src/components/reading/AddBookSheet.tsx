import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Loader2,
  PenLine,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  AladinBookItem,
  BookType,
  ChapterNote,
  DEFAULT_GENRES,
  ReadingBook,
  ReadingSettings,
} from '../../types/reading';
import { lookupAladinBook, searchAladinBooks } from '../../services/aladin';
import { extractChaptersFromImage, refineTocToChapters } from '../../services/gemini';
import { fileToCompressedBase64, generateId, todayDateKey } from '../../utils/readingUtils';
import { BottomSheet } from '../layout/BottomSheet';
import { BookCover } from '../common/BookCover';

interface AddBookSheetProps {
  open: boolean;
  onClose: () => void;
  settings: ReadingSettings;
  onAddBook: (book: ReadingBook) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}

export const AddBookSheet: React.FC<AddBookSheetProps> = ({
  open,
  onClose,
  settings,
  onAddBook,
  onOpenSettings,
  onToast,
}) => {
  const [mode, setMode] = useState<'aladin' | 'manual'>('aladin');
  const [query, setQuery] = useState('');
  const [queryType, setQueryType] = useState<'Keyword' | 'Title' | 'Author' | 'ISBN'>('Keyword');
  const [searching, setSearching] = useState(false);
  const [lookingUpId, setLookingUpId] = useState<string | null>(null);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<AladinBookItem[]>([]);

  // Book draft form
  const [step, setStep] = useState<'search' | 'confirm'>('search');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [genre, setGenre] = useState('세계문학');
  const [type, setType] = useState<BookType>('literature');
  const [coverUrl, setCoverUrl] = useState('');
  const [isbn13, setIsbn13] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [rawToc, setRawToc] = useState('');
  const [startDate, setStartDate] = useState(todayDateKey());
  const [chapters, setChapters] = useState<string[]>([]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [refineLoading, setRefineLoading] = useState(false);

  const ocrInputRef = useRef<HTMLInputElement | null>(null);

  const allGenres = Array.from(new Set([...DEFAULT_GENRES, ...(settings.customGenres || [])]));

  const resetAll = () => {
    setQuery('');
    setSearchError('');
    setResults([]);
    setStep('search');
    setTitle('');
    setAuthor('');
    setPublisher('');
    setGenre('세계문학');
    setType('literature');
    setCoverUrl('');
    setIsbn13('');
    setTotalPages('');
    setRawToc('');
    setStartDate(todayDateKey());
    setChapters([]);
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setSearchError('');
    setSearching(true);
    try {
      const items = await searchAladinBooks(
        settings.aladinTtbKey,
        query,
        queryType,
        settings.aladinProxyUrl
      );
      setResults(items);
      if (items.length === 0) {
        setSearchError('검색 결과가 없습니다. 다른 키워드나 직접 입력을 이용해 보세요.');
      }
    } catch (err) {
      setSearchError((err as Error).message || '알라딘 검색 중 오류가 발생했습니다.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectAladinBook = async (item: AladinBookItem) => {
    const itemKey = item.isbn13 || String(item.itemId) || item.title;
    setLookingUpId(itemKey);
    let detailed = item;
    try {
      const looked = await lookupAladinBook(
        settings.aladinTtbKey,
        item,
        settings.aladinProxyUrl
      );
      if (looked) {
        detailed = {
          ...item,
          ...looked,
          cover: looked.cover || item.cover,
          totalPages: looked.totalPages ?? item.totalPages,
          rawToc: looked.rawToc || item.rawToc,
        };
      }
    } catch {
      // Fallback gracefully to ItemSearch data
    } finally {
      setLookingUpId(null);
    }

    setTitle(detailed.title);
    setAuthor(detailed.author);
    setPublisher(detailed.publisher);
    setGenre(detailed.genre);
    setType(detailed.suggestedType);
    setCoverUrl(detailed.cover);
    setIsbn13(detailed.isbn13 || detailed.isbn);
    setTotalPages(detailed.totalPages ? String(detailed.totalPages) : '');
    setRawToc(detailed.rawToc || '');
    setChapters([]);
    setStartDate(todayDateKey());
    setStep('confirm');
  };

  const handleRefineToc = async () => {
    if (!rawToc.trim()) {
      onToast('정제할 알라딘 목차 데이터가 없습니다. 사진 OCR이나 직접 추가를 이용해 주세요.');
      return;
    }
    if (!settings.geminiApiKey.trim()) {
      onToast('Gemini API 키를 설정하면 목차를 큰 챕터로 자동 정제할 수 있어요.');
      return;
    }
    setRefineLoading(true);
    try {
      const parsed = await refineTocToChapters(settings.geminiApiKey, title, rawToc);
      if (parsed.length > 0) {
        setChapters(parsed);
        onToast(`${parsed.length}개의 큰 챕터를 추출했어요.`);
      } else {
        onToast('챕터를 추출하지 못했습니다. 직접 입력해 주세요.');
      }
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
      onToast('목차 사진 OCR을 위해 설정에서 Gemini API 키를 먼저 입력해 주세요.');
      return;
    }
    setOcrLoading(true);
    try {
      const { base64, mimeType } = await fileToCompressedBase64(file);
      const parsed = await extractChaptersFromImage(
        settings.geminiApiKey,
        title,
        base64,
        mimeType
      );
      if (parsed.length > 0) {
        setChapters((prev) => [...prev, ...parsed]);
        onToast(`사진에서 ${parsed.length}개 챕터를 인식했어요.`);
      } else {
        onToast('이미지에서 목차를 인식하지 못했어요.');
      }
    } catch (err) {
      onToast((err as Error).message || '목차 OCR 중 오류가 발생했어요.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveBook = () => {
    if (!title.trim()) {
      onToast('책 제목을 입력해 주세요.');
      return;
    }
    const now = Date.now();
    const initialChapters: ChapterNote[] =
      type === 'nonfiction'
        ? chapters.map((chTitle, idx) => ({
            id: generateId('ch'),
            title: chTitle,
            summary: '',
            thoughts: '',
            order: idx,
          }))
        : [];

    const newBook: ReadingBook = {
      id: generateId('book'),
      type,
      status: 'reading',
      title: title.trim(),
      author: author.trim(),
      publisher: publisher.trim(),
      genre: genre.trim() || (type === 'literature' ? '세계문학' : '인문'),
      coverUrl: coverUrl.trim(),
      isbn13: isbn13.trim(),
      totalPages: totalPages ? Math.max(1, Number(totalPages) || 0) : null,
      rawToc: rawToc.trim(),
      startDate: startDate || todayDateKey(),
      endDate: null,
      rating: null,
      droppedDate: null,
      droppedPoint: '',
      droppedReason: '',
      resumedCount: 0,
      characters: [],
      events: [],
      fullPlot: '',
      chapters: initialChapters,
      review: '',
      quotes: [],
      createdAt: now,
      updatedAt: now,
    };

    onAddBook(newBook);
    onToast(`《${newBook.title}》 독서를 시작했어요!`);
    handleClose();
  };

  const isFormVisible = mode === 'manual' || step === 'confirm';

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title={step === 'confirm' ? '도서 정보 및 유형 확인' : '새 책 등록'}
      subtitle={
        step === 'confirm'
          ? '문학/비문학 템플릿을 선택하고 독서를 시작하세요'
          : '알라딘 Open API로 검색하거나 직접 입력하세요'
      }
      maxHeightClass="max-h-[92vh]"
    >
      {/* Mode switcher (when not on confirm step) */}
      {step === 'search' && (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-200/70 dark:bg-zinc-800/80 mb-4">
          <button
            type="button"
            onClick={() => setMode('aladin')}
            className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === 'aladin'
                ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                : 'text-stone-500 dark:text-zinc-400'
            }`}
          >
            <Search className="w-4 h-4" />
            알라딘 검색
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === 'manual'
                ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                : 'text-stone-500 dark:text-zinc-400'
            }`}
          >
            <PenLine className="w-4 h-4" />
            직접 입력
          </button>
        </div>
      )}

      {/* Aladin Search Step */}
      {mode === 'aladin' && step === 'search' && (
        <div className="space-y-3">
          {!settings.aladinTtbKey.trim() && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 flex items-center justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                알라딘 검색을 사용하려면 <b>TTBKey</b>를 설정해 주세요.
              </div>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onOpenSettings();
                }}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Settings className="w-3.5 h-3.5" />
                설정
              </button>
            </div>
          )}

          <form onSubmit={handleSearch} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="책 제목, 작가 또는 ISBN 검색"
                className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm text-stone-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="px-4 py-3 rounded-2xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition"
              >
                {searching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                검색
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  ['Keyword', '통합'],
                  ['Title', '제목'],
                  ['Author', '작가'],
                  ['ISBN', 'ISBN'],
                ] as const
              ).map(([qt, label]) => (
                <button
                  key={qt}
                  type="button"
                  onClick={() => setQueryType(qt)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                    queryType === qt
                      ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-stone-200/70 text-stone-600 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </form>

          {searchError && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900/50">
              {searchError}
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs text-stone-500 dark:text-zinc-400">
                검색 결과 {results.length}건 · 선택하면 페이지 수와 목차를 불러옵니다
              </p>
              {results.map((item) => {
                const key = item.isbn13 || String(item.itemId) || item.title;
                const isBusy = lookingUpId === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={Boolean(lookingUpId)}
                    onClick={() => handleSelectAladinBook(item)}
                    className="w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 hover:border-brand-500 flex items-start gap-3 active:scale-[0.99] transition"
                  >
                    <BookCover coverUrl={item.cover} title={item.title} type={item.suggestedType} size="sm" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                          {item.title}
                        </h3>
                        {isBusy && <Loader2 className="w-4 h-4 animate-spin text-brand-600 shrink-0" />}
                      </div>
                      <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 truncate">
                        {item.author}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300">
                          {item.publisher}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-brand-50 dark:bg-brand-700/20 text-brand-700 dark:text-emerald-300 font-medium">
                          {item.genre}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Confirmation / Manual Entry Form */}
      {isFormVisible && (
        <div className="space-y-4">
          {step === 'confirm' && (
            <button
              type="button"
              onClick={() => setStep('search')}
              className="text-xs font-semibold text-brand-600 dark:text-emerald-400 underline underline-offset-2"
            >
              ← 알라딘 검색 결과로 돌아가기
            </button>
          )}

          {/* Book Type Selection (Prominent!) */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-600 dark:text-zinc-400">
              도서 유형 선택 (기록 템플릿 결정)
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setType('literature')}
                className={`p-3 rounded-2xl border-2 text-left transition ${
                  type === 'literature'
                    ? 'border-brand-600 bg-brand-50/70 dark:bg-emerald-950/30 dark:border-emerald-500'
                    : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    문학
                  </span>
                  {type === 'literature' && (
                    <Check className="w-4 h-4 text-brand-600 dark:text-emerald-400" />
                  )}
                </div>
                <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1">
                  등장인물 · 사건 로그 · 줄거리 · 감상
                </p>
              </button>

              <button
                type="button"
                onClick={() => setType('nonfiction')}
                className={`p-3 rounded-2xl border-2 text-left transition ${
                  type === 'nonfiction'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 dark:border-indigo-500'
                    : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                    비문학
                  </span>
                  {type === 'nonfiction' && (
                    <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-1">
                  큰 챕터 목차 · 아코디언 요약 · 종합 검토
                </p>
              </button>
            </div>
          </div>

          {/* Preview + Core fields */}
          <div className="flex items-start gap-3">
            <BookCover coverUrl={coverUrl} title={title || '새 책'} type={type} size="md" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <div>
                <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                  책 제목 *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="책 제목 입력"
                  className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                  작가
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="저자 이름"
                  className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                출판사
              </label>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                placeholder="출판사"
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                장르
              </label>
              <select
                value={allGenres.includes(genre) ? genre : allGenres[0]}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
              >
                {allGenres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                독서 시작일
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                전체 페이지 수
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                placeholder="예: 368"
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
              />
            </div>
          </div>

          {mode === 'manual' && (
            <div>
              <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                표지 이미지 URL (선택)
              </label>
              <input
                type="url"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700 text-sm"
              />
            </div>
          )}

          {/* Non-fiction quick TOC helper */}
          {type === 'nonfiction' && (
            <div className="p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-indigo-200/70 dark:border-indigo-900/50 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                  비문학 큰 챕터(목차) 미리 준비 (선택)
                </span>
                <span className="text-[11px] text-indigo-600 dark:text-indigo-300">
                  {chapters.length > 0 ? `${chapters.length}개 준비됨` : rawToc ? '알라딘 목차 있음' : '등록 후에도 가능'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {rawToc && (
                  <button
                    type="button"
                    disabled={refineLoading}
                    onClick={handleRefineToc}
                    className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {refineLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    알라딘 목차 → AI 큰 챕터 정제
                  </button>
                )}
                <button
                  type="button"
                  disabled={ocrLoading}
                  onClick={() => ocrInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
                >
                  {ocrLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  목차 사진 OCR
                </button>
                <input
                  ref={ocrInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleOcrFile}
                  className="hidden"
                />
              </div>
              {chapters.length > 0 && (
                <ul className="space-y-1 max-h-32 overflow-y-auto text-xs text-stone-700 dark:text-zinc-300 pt-1">
                  {chapters.map((c, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {idx + 1}. {c}
                      </span>
                      <button
                        type="button"
                        onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[11px] text-rose-500 shrink-0"
                      >
                        삭제
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveBook}
            className="w-full py-3.5 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm shadow-md active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <BookOpen className="w-4 h-4" />
            독서 시작하기
          </button>
        </div>
      )}
    </BottomSheet>
  );
};

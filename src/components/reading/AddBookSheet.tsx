import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  ExternalLink,
  Film,
  Layers,
  Loader2,
  PenLine,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  BookSearchItem,
  BookSearchSource,
  BookType,
  ChapterNote,
  DEFAULT_GENRES,
  ReadingBook,
  ReadingSettings,
} from '../../types/reading';
import {
  enrichYes24BookDetail,
  searchGoogleBooks,
  searchYes24Books,
} from '../../services/bookSearch';
import { extractChaptersFromImage, refineTocToChapters } from '../../services/gemini';
import { fileToCompressedBase64, generateId, todayDateKey } from '../../utils/readingUtils';
import { BottomSheet } from '../layout/BottomSheet';
import { BookCover } from '../common/BookCover';
import { AddVideoMediaPanel } from './AddVideoMediaPanel';
import { AddOtherMediaPanel } from './AddOtherMediaPanel';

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
  const hasYes24Key = Boolean(settings.yes24ApiKey?.trim());
  const [mediaTab, setMediaTab] = useState<'book' | 'video' | 'other'>('book');
  const [mode, setMode] = useState<'search' | 'manual'>('search');
  const [searchSource, setSearchSource] = useState<BookSearchSource>(
    hasYes24Key ? 'yes24' : 'google'
  );
  const [query, setQuery] = useState('');
  const [yes24Category, setYes24Category] = useState<'BOOK' | 'FOREIGN' | 'EBOOK' | 'ALL'>('BOOK');
  const [googleQueryType, setGoogleQueryType] = useState<'Keyword' | 'Title' | 'Author' | 'ISBN'>(
    'Keyword'
  );
  const [searching, setSearching] = useState(false);
  const [lookingUpId, setLookingUpId] = useState<string | null>(null);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<BookSearchItem[]>([]);

  // Book draft form
  const [step, setStep] = useState<'search' | 'confirm'>('search');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [publisher, setPublisher] = useState('');
  const [genre, setGenre] = useState('');
  const [type, setType] = useState<BookType>('literature');
  const [isShortStoryCollection, setIsShortStoryCollection] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const [isbn13, setIsbn13] = useState('');
  const [totalPages, setTotalPages] = useState('');
  const [rawToc, setRawToc] = useState('');
  const [startDate, setStartDate] = useState(todayDateKey());
  const [chapters, setChapters] = useState<string[]>([]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [refineLoading, setRefineLoading] = useState(false);

  const ocrInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setSearchSource(settings.yes24ApiKey?.trim() ? 'yes24' : 'google');
    }
  }, [open, settings.yes24ApiKey]);

  const allGenres = Array.from(new Set([...DEFAULT_GENRES, ...(settings.customGenres || [])]));

  const resetAll = () => {
    setMediaTab('book');
    setQuery('');
    setSearchError('');
    setResults([]);
    setStep('search');
    setTitle('');
    setAuthor('');
    setPublisher('');
    setGenre('');
    setType('literature');
    setIsShortStoryCollection(false);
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

  const runSearch = async (targetSource: BookSearchSource) => {
    if (!query.trim()) return;
    setSearchError('');
    setSearching(true);
    try {
      const items =
        targetSource === 'yes24'
          ? await searchYes24Books(
              settings.yes24ApiKey,
              query,
              yes24Category,
              settings.bookSearchProxyUrl
            )
          : await searchGoogleBooks(query, googleQueryType);

      setResults(items);
      if (items.length === 0) {
        setSearchError(
          targetSource === 'yes24'
            ? '예스24 검색 결과가 없습니다. Google Books로 검색하거나 직접 입력해 보세요.'
            : 'Google Books 검색 결과가 없습니다. 다른 키워드나 직접 입력을 이용해 보세요.'
        );
      }
    } catch (err) {
      setSearchError((err as Error).message || '도서 검색 중 오류가 발생했습니다.');
    } finally {
      setSearching(false);
    }
  };

  const handleSearchSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    await runSearch(searchSource);
  };

  const handleSelectBook = async (item: BookSearchItem) => {
    const itemKey = item.isbn13 || item.itemId || item.title;
    setLookingUpId(itemKey);
    let detailed = item;
    if (item.source === 'yes24' && settings.yes24ApiKey?.trim()) {
      try {
        detailed = await enrichYes24BookDetail(
          settings.yes24ApiKey,
          item,
          settings.bookSearchProxyUrl
        );
      } catch {
        // Fallback gracefully to search item
      }
    }
    setLookingUpId(null);

    setTitle(detailed.title);
    setAuthor(detailed.author);
    setPublisher(detailed.publisher);
    setGenre(detailed.genre);
    setType(detailed.suggestedType);
    setIsShortStoryCollection(false);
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
      onToast('정제할 목차 데이터가 없습니다. 목차 사진 OCR이나 직접 추가를 이용해 주세요.');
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
      mediaType: 'book',
      type,
      status: 'in_progress',
      title: title.trim(),
      author: author.trim(),
      publisher: publisher.trim(),
      genre: genre.trim() || (type === 'literature' ? '' : '인문'),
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
      isShortStoryCollection: type === 'literature' ? isShortStoryCollection : false,
      shortStories: [],
      chapters: initialChapters,
      review: '',
      quotes: [],
      createdAt: now,
      updatedAt: now,
    };

    onAddBook(newBook);
    onToast(
      newBook.isShortStoryCollection
        ? `《${newBook.title}》 단편소설 모음집으로 독서를 시작했어요!`
        : `《${newBook.title}》 독서를 시작했어요!`
    );
    handleClose();
  };

  const isFormVisible = mediaTab === 'book' && (mode === 'manual' || step === 'confirm');

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title={mediaTab === 'book' && step === 'confirm' ? '도서 정보 및 유형 확인' : '새 작품 등록'}
      subtitle={
        mediaTab === 'book'
          ? step === 'confirm'
            ? '문학/비문학 템플릿을 선택하고 독서를 시작하세요'
            : '예스24 또는 Google Books로 검색하거나 직접 입력하세요'
          : mediaTab === 'video'
            ? 'TMDB에서 영화·드라마를 검색해 포스터·출연진·회차를 불러오세요'
            : '다큐멘터리·공연·전시 등 기타 작품을 직접 등록하세요'
      }
      maxHeightClass="max-h-[92vh]"
    >
      {/* Top 3-Tab Media Switcher: 도서 | 영화·드라마 | 기타(직접입력) */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-zinc-200/75 dark:bg-zinc-800/90 mb-3.5">
        {(
          [
            ['book', '도서', BookOpen],
            ['video', '영화·드라마', Film],
            ['other', '기타(직접입력)', Layers],
          ] as const
        ).map(([tabKey, label, Icon]) => {
          const active = mediaTab === tabKey;
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => setMediaTab(tabKey)}
              className={`py-2 px-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Movie / Drama Tab */}
      {mediaTab === 'video' && (
        <AddVideoMediaPanel
          settings={settings}
          onAddBook={onAddBook}
          onOpenSettings={() => {
            resetAll();
            onOpenSettings();
          }}
          onToast={onToast}
          onDone={handleClose}
        />
      )}

      {/* Other Media Tab */}
      {mediaTab === 'other' && (
        <AddOtherMediaPanel
          onAddBook={onAddBook}
          onToast={onToast}
          onDone={handleClose}
        />
      )}

      {/* Book Tab: Mode switcher */}
      {mediaTab === 'book' && step === 'search' && (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/80 mb-3.5">
          <button
            type="button"
            onClick={() => setMode('search')}
            className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === 'search'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Search className="w-4 h-4" />
            도서 검색
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 transition ${
              mode === 'manual'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <PenLine className="w-4 h-4" />
            직접 입력
          </button>
        </div>
      )}

      {/* Search Step */}
      {mediaTab === 'book' && mode === 'search' && step === 'search' && (
        <div className="space-y-3">
          {/* Provider Switcher: YES24 vs Google Books */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSearchSource('yes24');
                setSearchError('');
              }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-bold border transition whitespace-nowrap ${
                searchSource === 'yes24'
                  ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 text-sky-800 dark:text-sky-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              예스24
            </button>
            <button
              type="button"
              onClick={() => {
                setSearchSource('google');
                setSearchError('');
              }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-sm font-bold border transition whitespace-nowrap ${
                searchSource === 'google'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Google Books
            </button>
          </div>

          {searchSource === 'yes24' && !hasYes24Key && (
            <div className="p-3 rounded-2xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-800/50 flex items-center justify-between gap-2.5">
              <div className="text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
                예스24 무료 <b>API Key</b>를 등록하면 목차·페이지까지 자동 입력됩니다. 키가 없다면{' '}
                <b>Google Books</b>로 바로 검색하세요.
              </div>
              <button
                type="button"
                onClick={() => {
                  resetAll();
                  onOpenSettings();
                }}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Settings className="w-3.5 h-3.5" />
                설정
              </button>
            </div>
          )}

          <form onSubmit={handleSearchSubmit} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  searchSource === 'yes24'
                    ? '책 제목, 작가 또는 ISBN-13 검색 (예스24)'
                    : '책 제목, 작가 또는 ISBN 검색 (Google Books)'
                }
                className="flex-1 px-4 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-200"
              />
              <button
                type="submit"
                disabled={searching || !query.trim()}
                className="px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-sm font-semibold shrink-0 flex items-center gap-1.5 active:scale-95 transition"
              >
                {searching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                검색
              </button>
            </div>

            {searchSource === 'yes24' ? (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    ['BOOK', '국내도서'],
                    ['FOREIGN', '외국도서'],
                    ['EBOOK', '전자책'],
                    ['ALL', '전체'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setYes24Category(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                      yes24Category === cat
                        ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-zinc-200/70 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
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
                    onClick={() => setGoogleQueryType(qt)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                      googleQueryType === qt
                        ? 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'bg-zinc-200/70 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </form>

          {searchError && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900/50 space-y-2">
              <p>{searchError}</p>
              {searchSource === 'yes24' && query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchSource('google');
                    runSearch('google');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  Google Books로 바로 검색해 보기
                </button>
              )}
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                검색 결과 {results.length}건 · 선택하면 상세 정보
                {searchSource === 'yes24' ? '(페이지·목차 포함)' : ''}를 불러옵니다
              </p>
              {results.map((item) => {
                const key = `${item.source}_${item.isbn13 || item.itemId || item.title}`;
                const isBusy = lookingUpId === (item.isbn13 || item.itemId || item.title);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={Boolean(lookingUpId)}
                    onClick={() => handleSelectBook(item)}
                    className="w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 flex items-start gap-3 active:scale-[0.99] transition"
                  >
                    <BookCover
                      coverUrl={item.cover}
                      title={item.title}
                      type={item.suggestedType}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                          {item.title}
                        </h3>
                        {isBusy && (
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-900 dark:text-zinc-100 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 truncate">
                        {item.author || '저자 미상'}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        {item.publisher && (
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {item.publisher}
                          </span>
                        )}
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 font-medium">
                          {item.genre}
                        </span>
                        {item.totalPages && (
                          <span className="text-[11px] text-zinc-400">{item.totalPages}p</span>
                        )}
                        {item.rawToc && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 font-semibold">
                            목차 포함
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {searchSource === 'yes24' && (
                <div className="pt-1 flex items-center justify-center gap-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                  <span>도서 정보 제공:</span>
                  <a
                    href="https://www.yes24.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline inline-flex items-center gap-0.5 hover:text-zinc-600"
                  >
                    예스24
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              )}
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
              className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 underline underline-offset-2"
            >
              ← 검색 결과로 돌아가기
            </button>
          )}

          {/* Book Type Selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              도서 유형 선택 (기록 템플릿 결정)
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setType('literature')}
                className={`p-3 rounded-2xl border-2 text-left transition ${
                  type === 'literature'
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-100/80 dark:bg-zinc-800/60 dark:border-zinc-200'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    문학
                  </span>
                  {type === 'literature' && (
                    <Check className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  등장인물 · 사건 로그 · 줄거리 · 감상
                </p>
              </button>

              <button
                type="button"
                onClick={() => setType('nonfiction')}
                className={`p-3 rounded-2xl border-2 text-left transition ${
                  type === 'nonfiction'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 dark:border-indigo-500'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    비문학
                  </span>
                  {type === 'nonfiction' && (
                    <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  큰 챕터 목차 · 아코디언 요약 · 종합 검토
                </p>
              </button>
            </div>

            {type === 'literature' && (
              <div className="mt-2 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 p-2.5 space-y-2">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  문학 형식
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsShortStoryCollection(false)}
                    aria-pressed={!isShortStoryCollection}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                      !isShortStoryCollection
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    장편 · 단일 작품
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsShortStoryCollection(true)}
                    aria-pressed={isShortStoryCollection}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                      isShortStoryCollection
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    단편소설 모음집
                  </button>
                </div>
                {isShortStoryCollection && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                    한 권에 여러 단편이 실린 책이에요. 등록한 뒤 [수록 단편] 탭에서 편마다 제목·등장인물·줄거리를
                    따로 기록할 수 있어요.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Preview + Core fields */}
          <div className="flex items-start gap-3">
            <BookCover coverUrl={coverUrl} title={title || '새 책'} type={type} size="md" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <div>
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  책 제목 *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="책 제목 입력"
                  className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  작가
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="저자 이름"
                  className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                출판사
              </label>
              <input
                type="text"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                placeholder="출판사"
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                장르
              </label>
              <select
                value={allGenres.includes(genre) ? genre : ''}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              >
                <option value="">장르 미지정</option>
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
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                독서 시작일
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                전체 페이지 수
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                placeholder="예: 368"
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
          </div>

          {mode === 'manual' && (
            <div>
              <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                표지 이미지 URL (선택)
              </label>
              <input
                type="url"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full mt-0.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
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
                  {chapters.length > 0
                    ? `${chapters.length}개 준비됨`
                    : rawToc
                      ? '예스24 목차 있음'
                      : '등록 후에도 가능'}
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
                    불러온 목차 → AI 큰 챕터 정제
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
                <ul className="space-y-1 max-h-32 overflow-y-auto text-xs text-zinc-700 dark:text-zinc-300 pt-1">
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
            className="w-full py-3.5 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 font-bold text-sm shadow-md active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <BookOpen className="w-4 h-4" />
            독서 시작하기
          </button>
        </div>
      )}
    </BottomSheet>
  );
};

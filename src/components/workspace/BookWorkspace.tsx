import React, { useState } from 'react';
import {
  ArrowLeft,
  BookmarkX,
  CheckCircle2,
  Copy,
  Edit3,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BookType,
  DEFAULT_GENRES,
  DEFAULT_OTHER_GENRES,
  DEFAULT_VIDEO_GENRES,
  ReadingAiLog,
  ReadingBook,
  ReadingSettings,
} from '../../types/reading';
import {
  buildOneClickReviewText,
  diffDaysInclusive,
  formatKoreanDate,
  getMediaActionLabels,
  getMediaType,
  getSortedShortStories,
  getStatusLabel,
  isShortStoryBook,
  todayDateKey,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { MediaBadge } from '../common/MediaBadge';
import { StarRatingBadge, StarRatingInput } from '../common/StarRating';
import { BottomSheet } from '../layout/BottomSheet';
import { LiteratureEditor } from './LiteratureEditor';
import { NonFictionEditor } from './NonFictionEditor';
import { MediaEditor } from './MediaEditor';
import { AiDiscussionPanel } from './AiDiscussionPanel';
import { useBackLayer, useBackNav } from '../../hooks/useBackNavigation';

interface BookWorkspaceProps {
  book: ReadingBook;
  bookAiLogs: ReadingAiLog[];
  settings: ReadingSettings;
  onBack: () => void;
  onUpdateBook: (bookId: string, patch: Partial<ReadingBook>) => void;
  onDeleteBook: (bookId: string) => void;
  onCompleteBook: (bookId: string, endDate: string, rating: number) => void;
  onDropBook: (
    bookId: string,
    payload: {
      droppedDate: string;
      droppedPoint: string;
      droppedReason: string;
      rating: number | null;
    }
  ) => void;
  onResumeBook: (bookId: string) => void;
  onSaveAiLog: (log: ReadingAiLog) => void;
  onDeleteAiLog: (logId: string) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
  /** PC 3단 패널 3열 인라인 표시: 넓은 폭에 맞춰 내용 폭을 넓히고 상단 안전 여백을 뺀다 */
  wide?: boolean;
}

export const BookWorkspace: React.FC<BookWorkspaceProps> = ({
  book,
  bookAiLogs,
  settings,
  onBack,
  onUpdateBook,
  onDeleteBook,
  onCompleteBook,
  onDropBook,
  onResumeBook,
  onSaveAiLog,
  onDeleteAiLog,
  onOpenSettings,
  onToast,
  wide = false,
}) => {
  const [section, setSection] = useState<'primary' | 'review' | 'ai'>('primary');
  const nav = useBackNav();

  // Complete modal state
  const [completeOpen, setCompleteOpen] = useState(false);
  const [endDateDraft, setEndDateDraft] = useState(book.endDate || todayDateKey());
  const [ratingDraft, setRatingDraft] = useState<number>(book.rating ?? 4.0);

  // Drop modal state
  const [dropOpen, setDropOpen] = useState(false);
  const [droppedDateDraft, setDroppedDateDraft] = useState(book.droppedDate || todayDateKey());
  const [droppedPointDraft, setDroppedPointDraft] = useState(book.droppedPoint || '');
  const [droppedReasonDraft, setDroppedReasonDraft] = useState(book.droppedReason || '');
  const [droppedRatingDraft, setDroppedRatingDraft] = useState<number | null>(book.rating);

  // Edit book metadata modal state
  const [editMetaOpen, setEditMetaOpen] = useState(false);
  const [metaTitle, setMetaTitle] = useState(book.title);
  const [metaAuthor, setMetaAuthor] = useState(book.author);
  const [metaPublisher, setMetaPublisher] = useState(book.publisher);
  const [metaGenre, setMetaGenre] = useState(book.genre);
  const [metaType, setMetaType] = useState<BookType>(book.type);
  const [metaIsShortStory, setMetaIsShortStory] = useState(Boolean(book.isShortStoryCollection));
  const [metaStartDate, setMetaStartDate] = useState(book.startDate);
  const [metaPages, setMetaPages] = useState(book.totalPages ? String(book.totalPages) : '');

  // Swipe back closes the top-most modal first, then walks back through workspace sections.
  useBackLayer(completeOpen, () => setCompleteOpen(false));
  useBackLayer(dropOpen, () => setDropOpen(false));
  useBackLayer(editMetaOpen, () => setEditMetaOpen(false));

  const handleSectionChange = (next: 'primary' | 'review' | 'ai') => {
    if (next === section) return;
    const prev = section;
    const token = nav.nextToken('bookSection');
    nav.pushLayer(token, () => setSection(prev));
    setSection(next);
  };

  const mediaType = getMediaType(book);
  const isBook = mediaType === 'book';
  const labels = getMediaActionLabels(mediaType);

  const allGenres = Array.from(
    new Set(
      mediaType === 'book'
        ? [...DEFAULT_GENRES, ...(settings.customGenres || [])]
        : mediaType === 'other'
          ? [...DEFAULT_OTHER_GENRES, book.genre].filter(Boolean)
          : [...DEFAULT_VIDEO_GENRES, book.genre].filter(Boolean)
    )
  );

  const handleCopyReview = async () => {
    const formatted = buildOneClickReviewText(book, bookAiLogs);
    try {
      await navigator.clipboard.writeText(formatted);
      onToast('감상문과 AI 토론 인사이트를 클립보드에 복사했어요!');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = formatted;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      onToast('감상문과 AI 토론 인사이트를 복사했어요!');
    }
  };

  const openCompleteSheet = () => {
    setEndDateDraft(book.endDate || todayDateKey());
    setRatingDraft(book.rating ?? 4.0);
    setCompleteOpen(true);
  };

  const openDropSheet = () => {
    setDroppedDateDraft(book.droppedDate || todayDateKey());
    setDroppedPointDraft(book.droppedPoint || '');
    setDroppedReasonDraft(book.droppedReason || '');
    setDroppedRatingDraft(book.rating);
    setDropOpen(true);
  };

  const openMetaSheet = () => {
    setMetaTitle(book.title);
    setMetaAuthor(book.author);
    setMetaPublisher(book.publisher);
    setMetaGenre(book.genre);
    setMetaType(book.type);
    setMetaIsShortStory(Boolean(book.isShortStoryCollection));
    setMetaStartDate(book.startDate);
    setMetaPages(book.totalPages ? String(book.totalPages) : '');
    setEditMetaOpen(true);
  };

  const handleSaveMeta = () => {
    if (!metaTitle.trim()) return;
    const nextIsShortStory = isBook && metaType === 'literature' && metaIsShortStory;
    const wasShortStory = isShortStoryBook(book);
    const legacyExists =
      book.characters.length > 0 || book.events.length > 0 || Boolean(book.fullPlot.trim());
    onUpdateBook(book.id, {
      title: metaTitle.trim(),
      author: metaAuthor.trim(),
      publisher: metaPublisher.trim(),
      genre: metaGenre,
      type: isBook ? metaType : book.type,
      isShortStoryCollection: nextIsShortStory,
      startDate: metaStartDate || book.startDate,
      totalPages: isBook && metaPages ? Math.max(1, Number(metaPages) || 0) : book.totalPages,
    });
    setEditMetaOpen(false);
    if (isBook && !wasShortStory && nextIsShortStory && legacyExists) {
      onToast('단편소설 모음집으로 전환했어요. 기존 기록은 보존돼요.');
    } else if (isBook && !wasShortStory && nextIsShortStory) {
      onToast('단편소설 모음집으로 전환했어요. [수록 단편]에서 단편을 추가해 보세요.');
    } else if (isBook && wasShortStory && !nextIsShortStory) {
      onToast('장편 · 단일 작품으로 바꿨어요. 단편 기록은 보존돼요.');
    } else {
      onToast('작품 정보를 수정했어요.');
    }
  };

  const handleDelete = () => {
    if (window.confirm(`《${book.title}》의 모든 기록과 AI 로그를 삭제할까요?`)) {
      onDeleteBook(book.id);
      onBack();
      onToast('작품 기록을 삭제했습니다.');
    }
  };

  const completedDays =
    book.status === 'completed' ? diffDaysInclusive(book.startDate, book.endDate) : null;
  const shortStoryMode = isShortStoryBook(book);
  const shortStoryCount = getSortedShortStories(book).length;

  const primaryTabLabel = isBook
    ? shortStoryMode
      ? '수록 단편'
      : book.type === 'literature'
        ? '인물 · 사건'
        : '챕터 요약'
    : mediaType === 'movie'
      ? '인물 · 장면'
      : mediaType === 'drama'
        ? '인물 · 회차'
        : '인물 · 메모';

  const reviewTabLabel = isBook
    ? shortStoryMode
      ? '전체 메모 · 감상'
      : book.type === 'literature'
        ? '줄거리 · 감상'
        : '전체 요약 · 밑줄'
    : '감상 · 대사';

  return (
    <div className={`min-h-full bg-white dark:bg-[#0B0D10] ${wide ? 'pb-10' : 'pb-16'}`}>
      {/* Sticky Top Bar */}
      <header
        className={`sticky top-0 z-30 ${
          wide ? '' : 'pt-safe'
        } bg-white/95 dark:bg-[#0B0D10]/95 backdrop-blur-md border-b border-zinc-200/70 dark:border-zinc-800/80`}
      >
        <div
          className={`h-12 flex items-center justify-between gap-2 ${
            wide ? 'max-w-4xl mx-auto px-6' : 'max-w-lg mx-auto px-3'
          }`}
        >
          <button
            type="button"
            onClick={onBack}
            className="p-2 -ml-1 rounded-full hover:bg-zinc-200/70 dark:hover:bg-zinc-800 active:scale-95 transition flex items-center gap-1 text-zinc-700 dark:text-zinc-200"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="text-xs font-bold">목록</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyReview}
              className="px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1 active:scale-95 transition"
            >
              <Copy className="w-3.5 h-3.5" />
              감상문 복사
            </button>
            <button
              type="button"
              onClick={openMetaSheet}
              className="p-2 rounded-full text-zinc-500 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="작품 정보 수정"
            >
              <Edit3 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className={`mx-auto space-y-3 ${wide ? 'max-w-4xl px-6 pt-4' : 'max-w-lg px-2 pt-3'}`}>
        {/* Hero Card */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3.5 shadow-sm space-y-3">
          <div className="flex items-start gap-3.5">
            <BookCover
              coverUrl={book.coverUrl}
              title={book.title}
              type={book.type}
              mediaType={mediaType}
              size="md"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <MediaBadge mediaType={mediaType} />
                {isBook && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      book.type === 'literature'
                        ? 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200'
                        : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                    }`}
                  >
                    {book.type === 'literature'
                      ? shortStoryMode
                        ? '문학 · 단편집'
                        : '문학 템플릿'
                      : '비문학 템플릿'}
                  </span>
                )}
                {shortStoryMode && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 tabular-nums">
                    수록 단편 {shortStoryCount}편
                  </span>
                )}
                {book.genre && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                    {book.genre}
                  </span>
                )}
              </div>

              <h1 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 mt-1.5 leading-snug break-keep">
                {book.title}
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {[
                  book.author || (isBook ? '저자 미상' : ''),
                  book.publisher || '',
                  isBook && book.totalPages ? `${book.totalPages}p` : '',
                  !isBook && book.releaseDate ? book.releaseDate.slice(0, 4) : '',
                  mediaType === 'movie' && book.runtimeMinutes ? `${book.runtimeMinutes}분` : '',
                  mediaType === 'drama' && book.episodeCount ? `${book.episodeCount}부작` : '',
                ]
                  .filter((part) => Boolean(part))
                  .join(' · ')}
              </p>

              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {book.status === 'in_progress' && (
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {formatKoreanDate(book.startDate)} 시작 · D+{diffDaysInclusive(book.startDate)}
                  </span>
                )}
                {book.status === 'completed' && (
                  <>
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {completedDays}일 만에 {labels.completeVerb} ({formatKoreanDate(book.startDate)} ~{' '}
                      {formatKoreanDate(book.endDate)})
                    </span>
                    <StarRatingBadge rating={book.rating} />
                  </>
                )}
                {book.status === 'dropped' && (
                  <>
                    <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                      {getStatusLabel('dropped', mediaType)} ({formatKoreanDate(book.droppedDate)})
                    </span>
                    <StarRatingBadge rating={book.rating} />
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Status Actions */}
          {book.status === 'in_progress' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={openCompleteSheet}
                className="py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                {labels.completeAction}
              </button>
              <button
                type="button"
                onClick={openDropSheet}
                className="py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <BookmarkX className="w-4 h-4" />
                {labels.dropAction}
              </button>
            </div>
          )}

          {book.status === 'completed' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={openCompleteSheet}
                className="py-2 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold"
              >
                {labels.completeVerb}일 · 별점 수정
              </button>
              <button
                type="button"
                onClick={() => {
                  onResumeBook(book.id);
                  onToast(`${getStatusLabel('in_progress', mediaType)} 상태로 되돌렸어요.`);
                }}
                className="py-2 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {labels.resumeAction}
              </button>
            </div>
          )}

          {book.status === 'dropped' && (
            <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  {labels.dropVerb} 지점: {book.droppedPoint || '미기재'}
                </span>
                <button
                  type="button"
                  onClick={openDropSheet}
                  className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 underline"
                >
                  {labels.dropVerb} 메모 수정
                </button>
              </div>
              {book.droppedReason && (
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {book.droppedReason}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  onResumeBook(book.id);
                  onToast(`《${book.title}》 ${labels.resumeAction}를 시작했어요! 감상중 탭으로 복귀했습니다.`);
                }}
                className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
              >
                <RotateCcw className="w-4 h-4" />
                {labels.resumeAction} (감상중으로 복귀)
              </button>
            </div>
          )}
        </section>

        {/* Workspace Sub-Navigation */}
        <div className={`grid grid-cols-3 gap-1 p-1 rounded-2xl bg-zinc-200/75 dark:bg-zinc-800/90 sticky ${wide ? 'top-12' : 'top-[calc(3rem+max(var(--sat),0.75rem))]'} z-20 backdrop-blur-sm`}>
          <button
            type="button"
            onClick={() => handleSectionChange('primary')}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              section === 'primary'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {primaryTabLabel}
          </button>
          <button
            type="button"
            onClick={() => handleSectionChange('review')}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              section === 'review'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {reviewTabLabel}
          </button>
          <button
            type="button"
            onClick={() => handleSectionChange('ai')}
            className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition ${
              section === 'ai'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            AI 토론
            {bookAiLogs.length > 0 && (
              <span
                className={`text-[10px] px-1.5 rounded-full ${
                  section === 'ai'
                    ? 'bg-white/25 text-white'
                    : 'bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300'
                }`}
              >
                {bookAiLogs.length}
              </span>
            )}
          </button>
        </div>

        {/* Workspace Active Editor */}
        {section === 'ai' ? (
          <AiDiscussionPanel
            key={book.id}
            book={book}
            bookAiLogs={bookAiLogs}
            settings={settings}
            onUpdateBook={onUpdateBook}
            onSaveAiLog={onSaveAiLog}
            onDeleteAiLog={onDeleteAiLog}
            onOpenSettings={onOpenSettings}
            onToast={onToast}
          />
        ) : !isBook ? (
          <MediaEditor
            book={book}
            subTab={section === 'primary' ? 'notes' : 'review'}
            onUpdateBook={(patch) => onUpdateBook(book.id, patch)}
          />
        ) : book.type === 'literature' ? (
          <LiteratureEditor
            book={book}
            subTab={section === 'primary' ? 'notes' : 'review'}
            onUpdateBook={(patch) => onUpdateBook(book.id, patch)}
          />
        ) : (
          <NonFictionEditor
            book={book}
            subTab={section === 'primary' ? 'chapters' : 'review'}
            settings={settings}
            onUpdateBook={(patch) => onUpdateBook(book.id, patch)}
            onToast={onToast}
          />
        )}
      </div>

      {/* Complete BottomSheet */}
      <BottomSheet
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title={labels.completeAction}
        subtitle={`《${book.title}》 ${labels.completeVerb} 축하합니다!`}
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              {labels.completeDateLabel}
            </label>
            <input
              type="date"
              value={endDateDraft}
              onChange={(e) => setEndDateDraft(e.target.value)}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 font-medium">
              {formatKoreanDate(book.startDate)} ~ {formatKoreanDate(endDateDraft)} (
              {diffDaysInclusive(book.startDate, endDateDraft)}일 만에 {labels.completeVerb})
            </p>
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 block mb-2">
              별점 (5점 만점 · 0.5점 단위)
            </label>
            <StarRatingInput
              value={ratingDraft}
              onChange={(r) => setRatingDraft(r ?? 3.0)}
            />
          </div>

          <button
            type="button"
            onClick={() => {
              onCompleteBook(book.id, endDateDraft, ratingDraft);
              setCompleteOpen(false);
              onToast(`《${book.title}》 ${labels.completeVerb} 처리 완료! (★ ${ratingDraft.toFixed(1)})`);
            }}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md active:scale-95 transition"
          >
            {labels.completeSave}
          </button>
        </div>
      </BottomSheet>

      {/* Drop BottomSheet */}
      <BottomSheet
        open={dropOpen}
        onClose={() => setDropOpen(false)}
        title={labels.dropAction}
        subtitle="모든 메모와 AI 기록은 삭제되지 않고 보관함에 그대로 보존됩니다"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                {labels.dropDateLabel}
              </label>
              <input
                type="date"
                value={droppedDateDraft}
                onChange={(e) => setDroppedDateDraft(e.target.value)}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                {labels.dropPointLabel}
              </label>
              <input
                type="text"
                value={droppedPointDraft}
                onChange={(e) => setDroppedPointDraft(e.target.value)}
                placeholder={labels.dropPointPlaceholder}
                className="w-full mt-1 px-3 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              {labels.dropVerb} 사유 메모
            </label>
            <textarea
              value={droppedReasonDraft}
              onChange={(e) => setDroppedReasonDraft(e.target.value)}
              rows={3}
              placeholder="지금은 맞지 않았던 이유나 다음에 다시 볼 때 참고할 메모를 남겨 보세요."
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm resize-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 block mb-2">
              별점 (선택 사항 · 미부여 가능)
            </label>
            <StarRatingInput
              value={droppedRatingDraft}
              onChange={setDroppedRatingDraft}
              allowClear
            />
          </div>

          <button
            type="button"
            onClick={() => {
              onDropBook(book.id, {
                droppedDate: droppedDateDraft,
                droppedPoint: droppedPointDraft,
                droppedReason: droppedReasonDraft,
                rating: droppedRatingDraft,
              });
              setDropOpen(false);
              onToast(`${labels.dropVerb} 기록으로 보관했어요. 언제든 ${labels.resumeAction}로 복귀할 수 있어요.`);
            }}
            className="w-full py-3.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-sm shadow-md active:scale-95 transition"
          >
            {labels.dropSave}
          </button>
        </div>
      </BottomSheet>

      {/* Edit Metadata BottomSheet */}
      <BottomSheet
        open={editMetaOpen}
        onClose={() => setEditMetaOpen(false)}
        title="작품 기본 정보 수정"
      >
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-zinc-500">제목</label>
            <input
              type="text"
              value={metaTitle}
              onChange={(e) => setMetaTitle(e.target.value)}
              className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-semibold text-zinc-500">{labels.creatorLabel}</label>
              <input
                type="text"
                value={metaAuthor}
                onChange={(e) => setMetaAuthor(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-500">{labels.publisherLabel}</label>
              <input
                type="text"
                value={metaPublisher}
                onChange={(e) => setMetaPublisher(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
          </div>

          <div className={isBook ? 'grid grid-cols-2 gap-2' : ''}>
            {isBook && (
              <div>
                <label className="text-xs font-semibold text-zinc-500">템플릿 유형</label>
                <select
                  value={metaType}
                  onChange={(e) => setMetaType(e.target.value as BookType)}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
                >
                  <option value="literature">문학</option>
                  <option value="nonfiction">비문학</option>
                </select>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-zinc-500">장르</label>
              <select
                value={allGenres.includes(metaGenre) ? metaGenre : allGenres[0]}
                onChange={(e) => setMetaGenre(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              >
                {allGenres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isBook && metaType === 'literature' && (
            <div className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
              <label className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">문학 형식</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setMetaIsShortStory(false)}
                  aria-pressed={!metaIsShortStory}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    !metaIsShortStory
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                      : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  장편 · 단일 작품
                </button>
                <button
                  type="button"
                  onClick={() => setMetaIsShortStory(true)}
                  aria-pressed={metaIsShortStory}
                  className={`py-2 rounded-xl text-xs font-bold border transition ${
                    metaIsShortStory
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  단편소설 모음집
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                단편소설 모음집은 [수록 단편] 탭에서 편마다 제목·등장인물·줄거리를 나눠 기록해요.
              </p>
              {metaIsShortStory &&
                !isShortStoryBook(book) &&
                (book.characters.length > 0 ||
                  book.events.length > 0 ||
                  Boolean(book.fullPlot.trim())) && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                    기존 등장인물·사건·줄거리 기록은 삭제되지 않고 보존돼요. 저장 후 [수록 단편]에서 첫
                    단편으로 옮길 수 있어요.
                  </p>
                )}
            </div>
          )}

          <div className={isBook ? 'grid grid-cols-2 gap-2' : ''}>
            <div>
              <label className="text-xs font-semibold text-zinc-500">{labels.startDateLabel}</label>
              <input
                type="date"
                value={metaStartDate}
                onChange={(e) => setMetaStartDate(e.target.value)}
                className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
              />
            </div>
            {isBook && (
              <div>
                <label className="text-xs font-semibold text-zinc-500">전체 페이지 수</label>
                <input
                  type="number"
                  value={metaPages}
                  onChange={(e) => setMetaPages(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-sm"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveMeta}
            className="w-full py-3 rounded-2xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold text-sm"
          >
            변경 사항 저장
          </button>

          <button
            type="button"
            onClick={handleDelete}
            className="w-full py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />이 작품의 모든 기록 영구 삭제
          </button>
        </div>
      </BottomSheet>
    </div>
  );
};

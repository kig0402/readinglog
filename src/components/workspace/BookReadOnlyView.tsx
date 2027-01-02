import React, { useState } from 'react';
import {
  ArrowLeft,
  BookmarkX,
  BookMarked,
  BookText,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Heart,
  ListChecks,
  Quote,
  RotateCcw,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import { ReadingAiLog, ReadingBook } from '../../types/reading';
import {
  buildOneClickReviewText,
  diffDaysInclusive,
  formatKoreanDate,
  getMediaActionLabels,
  getMediaType,
  getSortedEpisodes,
  getSortedShortStories,
  getStatusLabel,
  isShortStoryBook,
} from '../../utils/readingUtils';
import { buildQuoteDraftText } from '../../utils/harusayu';
import { resolveWatchaTargetUrl } from '../../utils/watchaLink';
import { BookCover } from '../common/BookCover';
import { MediaBadge } from '../common/MediaBadge';
import { HarusayuSendButton } from '../common/HarusayuSendButton';
import { StarRatingRow } from '../common/StarRating';

interface BookReadOnlyViewProps {
  book: ReadingBook;
  bookAiLogs: ReadingAiLog[];
  onBack: () => void;
  onEdit: () => void;
  onResumeBook: (bookId: string) => void;
  onToast: (msg: string) => void;
  /** 상단 왓챠피디아 칩: 왓챠피디아 탭(네이티브 오버레이·웹 iframe)으로 해당 작품/검색을 바로 연다 */
  onOpenWatcha: (url: string) => void;
  /** PC 3단 패널 3열 인라인 표시: 넓은 폭에 맞춰 내용 폭을 넓히고 상단 안전 여백을 뺀다 */
  wide?: boolean;
}

export const BookReadOnlyView: React.FC<BookReadOnlyViewProps> = ({
  book,
  bookAiLogs,
  onBack,
  onEdit,
  onResumeBook,
  onToast,
  onOpenWatcha,
  wide = false,
}) => {
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [castOpen, setCastOpen] = useState(true);
  const [notesSectionOpen, setNotesSectionOpen] = useState(true);
  const mediaType = getMediaType(book);
  const isBook = mediaType === 'book';
  const labels = getMediaActionLabels(mediaType);
  // 1순위 왓챠피디아 작품 주소(watchaUrl), 없으면 제목 자동 검색 주소
  const watchaTargetUrl = resolveWatchaTargetUrl(book);
  const shortStoryMode = isShortStoryBook(book);
  const sortedStories = getSortedShortStories(book);
  const sortedEpisodes = getSortedEpisodes(book);
  const filledEpisodes = sortedEpisodes.filter(
    (ep) => ep.summary.trim() || (ep.thoughts || '').trim()
  );
  const [openStoryIds, setOpenStoryIds] = useState<string[]>(() =>
    sortedStories.length > 0 ? [sortedStories[0].id] : []
  );

  const toggleStory = (id: string) => {
    setOpenStoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };
  const allStoriesOpen =
    sortedStories.length > 0 && sortedStories.every((s) => openStoryIds.includes(s.id));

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

  const completedDays =
    book.status === 'completed' ? diffDaysInclusive(book.startDate, book.endDate) : null;
  const sortedChapters = book.chapters.slice().sort((a, b) => a.order - b.order);
  const filledChapters = sortedChapters.filter(
    (c) => c.summary.trim() || c.thoughts.trim()
  );
  const sortedAiLogs = bookAiLogs.slice().sort((a, b) => b.createdAt - a.createdAt);

  const hasStoryNotes = sortedStories.some(
    (s) => s.title.trim() || s.characters.trim() || s.plot.trim() || s.memo.trim()
  );
  const hasAnyNotes =
    (isBook
      ? book.type === 'literature'
        ? book.characters.length > 0 ||
          book.events.length > 0 ||
          Boolean(book.fullPlot.trim()) ||
          Boolean(book.review.trim()) ||
          (shortStoryMode && hasStoryNotes)
        : filledChapters.length > 0 || Boolean(book.review.trim())
      : book.characters.length > 0 ||
        book.events.length > 0 ||
        filledEpisodes.length > 0 ||
        Boolean(book.overview?.trim()) ||
        Boolean(book.fullPlot.trim()) ||
        Boolean(book.review.trim())) ||
    book.quotes.length > 0 ||
    sortedAiLogs.length > 0;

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
            wide ? 'max-w-4xl mx-auto px-6' : 'max-w-lg mx-auto px-2.5'
          }`}
        >
          <button
            type="button"
            onClick={onBack}
            className="p-2 -ml-1 rounded-full hover:bg-zinc-200/70 dark:hover:bg-zinc-800 active:scale-95 transition flex items-center gap-1 text-zinc-700 dark:text-zinc-200 shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
            <span className="text-xs font-bold whitespace-nowrap">보관함</span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyReview}
              className="px-2.5 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              복사
            </button>
            <button
              type="button"
              onClick={onEdit}
              className="px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              편집
            </button>
          </div>
        </div>
      </header>

      <div
        className={`mx-auto space-y-3 ${
          wide ? 'max-w-4xl px-6 pt-4' : 'max-w-lg px-2.5 pt-3'
        }`}
      >
        {/* Summary Hero (Read-Only) */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-4 shadow-sm">
          <div className="flex items-start gap-3.5">
            <BookCover
              coverUrl={book.coverUrl}
              title={book.title}
              type={book.type}
              mediaType={mediaType}
              size="lg"
            />
            <div className="flex-1 min-w-0">
              {/* 뱃지 줄: 유형·상태·왓챠 칩은 절대 줄바꿈 없이 한 줄(높이 18px 통일),
                  자리가 정말 모자랄 때는 긴 장르·단편집 뱃지 글자만 말줄임으로 줄인다. */}
              <div className="flex items-center gap-1 flex-nowrap min-w-0">
                <MediaBadge mediaType={mediaType} className="shrink-0 h-[18px] [&>svg]:w-2.5 [&>svg]:h-2.5" />
                {book.status === 'completed' && (
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-bold leading-[18px] px-1.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                    {getStatusLabel('completed', mediaType)}
                  </span>
                )}
                {book.status === 'dropped' && (
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-bold leading-[18px] px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                    {getStatusLabel('dropped', mediaType)}
                  </span>
                )}
                {book.status === 'in_progress' && (
                  <span className="shrink-0 whitespace-nowrap text-[10px] font-bold leading-[18px] px-1.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/80 dark:text-sky-300">
                    {getStatusLabel('in_progress', mediaType)}
                  </span>
                )}
                {shortStoryMode && (
                  <span className="min-w-0 truncate text-[10px] font-bold leading-[18px] px-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 tabular-nums">
                    단편집 · 수록 단편 {sortedStories.length}편
                  </span>
                )}
                {book.genre && (
                  <span className="min-w-0 truncate text-[10px] leading-[18px] px-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                    {book.genre}
                  </span>
                )}
                {watchaTargetUrl && (
                  <a
                    href={watchaTargetUrl}
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenWatcha(watchaTargetUrl);
                    }}
                    aria-label={`왓챠피디아에서 ${book.title} 보기`}
                    className="ml-auto shrink-0 inline-flex items-center gap-0.5 h-[18px] whitespace-nowrap text-[10px] font-bold leading-none px-2 rounded-full bg-[#E0044E] hover:bg-[#C70045] text-white shadow-sm active:scale-95 transition"
                  >
                    왓챠
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" strokeWidth={2.5} />
                  </a>
                )}
              </div>

              <h1 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 mt-1.5 leading-snug break-keep">
                {book.title}
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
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

              {/* Star Rating Row */}
              <div className="mt-2.5 flex items-center gap-2">
                <StarRatingRow rating={book.rating} size="sm" />
                <span className="text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {book.rating != null ? `${book.rating.toFixed(1)} / 5.0` : '별점 미부여'}
                </span>
              </div>

              {/* Dates */}
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2">
                {book.status === 'completed'
                  ? `${formatKoreanDate(book.startDate)} ~ ${formatKoreanDate(book.endDate)} (${completedDays}일 만에 ${labels.completeVerb})`
                  : book.status === 'dropped'
                    ? `${formatKoreanDate(book.startDate)} ~ ${formatKoreanDate(book.droppedDate)}`
                    : `${formatKoreanDate(book.startDate)} 시작 · D+${diffDaysInclusive(book.startDate)}`}
              </p>
            </div>
          </div>

          {book.status === 'dropped' && (
            <div className="mt-3.5 p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                <BookmarkX className="w-3.5 h-3.5 shrink-0" />
                <span>{labels.dropVerb} 지점: {book.droppedPoint || '미기재'}</span>
              </div>
              {book.droppedReason.trim() && (
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {book.droppedReason.trim()}
                </p>
              )}
              <button
                type="button"
                onClick={() => onResumeBook(book.id)}
                className="w-full py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {labels.resumeAction} (감상중으로 복귀)
              </button>
            </div>
          )}
        </section>

        {/* Empty State */}
        {!hasAnyNotes && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-8 text-center space-y-3">
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
              아직 작성된 감상 기록이 없어요
            </p>
            <p className="text-xs text-zinc-400 dark:text-zinc-500">
              상단 [편집] 버튼을 눌러 기록을 남겨 보세요.
            </p>
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold"
            >
              <Edit3 className="w-3.5 h-3.5" />
              기록 작성하기
            </button>
          </section>
        )}

        {/* Short Story Collection Read-Only Records (단편별 등장인물 · 줄거리) */}
        {shortStoryMode && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookMarked className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  수록 단편 ({sortedStories.length})
                </h2>
              </div>
              {sortedStories.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setOpenStoryIds(allStoriesOpen ? [] : sortedStories.map((s) => s.id))
                  }
                  className="text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                >
                  {allStoriesOpen ? '모두 접기' : '모두 펼치기'}
                </button>
              )}
            </div>

            {sortedStories.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500 py-2 text-center">
                아직 기록된 단편이 없어요. 상단 [편집]에서 단편을 추가해 보세요.
              </p>
            ) : (
              <div className="space-y-2">
                {sortedStories.map((story, idx) => {
                  const isOpen = openStoryIds.includes(story.id);
                  const hasAnyBody = Boolean(
                    story.characters.trim() || story.plot.trim() || story.memo.trim()
                  );
                  return (
                    <div
                      key={story.id}
                      className={`rounded-xl border overflow-hidden ${
                        isOpen
                          ? 'bg-zinc-50/90 dark:bg-zinc-950/70 border-zinc-300 dark:border-zinc-700'
                          : 'bg-zinc-50/70 dark:bg-zinc-950/50 border-zinc-200/60 dark:border-zinc-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleStory(story.id)}
                        aria-expanded={isOpen}
                        className="w-full p-3 text-left flex items-start gap-2.5"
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
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 leading-snug break-keep">
                            {story.title.trim() || '제목 없는 단편'}
                          </h3>
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5 truncate">
                            {[story.characters.trim() ? '등장인물' : '', story.plot.trim() ? '줄거리' : '', story.memo.trim() ? '메모' : '']
                              .filter(Boolean)
                              .join(' · ') || '내용 없음'}
                          </p>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="px-3 pb-3 pt-2.5 space-y-2.5 border-t border-zinc-200/60 dark:border-zinc-800">
                          {story.characters.trim() && (
                            <div>
                              <div className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                                <Users className="w-3 h-3" />
                                등장인물
                              </div>
                              <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                                {story.characters.trim()}
                              </p>
                            </div>
                          )}
                          {story.plot.trim() && (
                            <div>
                              <div className="flex items-center gap-1 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                                <BookText className="w-3 h-3" />
                                줄거리
                              </div>
                              <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                                {story.plot.trim()}
                              </p>
                            </div>
                          )}
                          {story.memo.trim() && (
                            <div>
                              <div className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                                한줄평 · 메모
                              </div>
                              <p className="mt-1 text-xs text-amber-900 dark:text-amber-200 leading-relaxed whitespace-pre-wrap">
                                💭 {story.memo.trim()}
                              </p>
                            </div>
                          )}
                          {!hasAnyBody && (
                            <p className="text-xs text-zinc-400 dark:text-zinc-500">
                              아직 적은 내용이 없어요.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Non-Book Media Read-Only Records (Movie / Drama / Other) */}
        {!isBook && (
          <>
            {book.overview?.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-zinc-500" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    기본 줄거리 · 소개
                  </h2>
                </div>
                <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                  {book.overview.trim()}
                </p>
              </section>
            )}

            {book.characters.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {mediaType === 'other' ? '인물 / 핵심 키워드' : '등장인물'} ({book.characters.length})
                  </h2>
                </div>
                <div className="space-y-2">
                  {book.characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800 flex items-start gap-2.5"
                    >
                      {mediaType !== 'other' && ch.profileUrl && (
                        <img
                          src={ch.profileUrl}
                          alt={ch.actorName || ch.name}
                          loading="lazy"
                          className="w-9 h-9 rounded-full object-cover shrink-0 bg-zinc-200 dark:bg-zinc-800"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                          {ch.name}
                          {ch.actorName && (
                            <span className="ml-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                              ({ch.actorName})
                            </span>
                          )}
                        </p>
                        {ch.role && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed whitespace-pre-wrap">
                            {ch.role}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {mediaType === 'movie' && book.events.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    사건별 · 장면별 메모 ({book.events.length})
                  </h2>
                </div>
                <div className="space-y-2">
                  {book.events.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800 flex items-start gap-2.5"
                    >
                      <span className="shrink-0 mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300">
                        {ev.location || `#${idx + 1}`}
                      </span>
                      <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {ev.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(mediaType === 'drama' || mediaType === 'other') && filledEpisodes.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Tv className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {mediaType === 'drama' ? '회차별 핵심 내용 메모' : '회차 / 주제별 메모'} (
                    {filledEpisodes.length})
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {filledEpisodes.map((ep, idx) => {
                    const epBadge =
                      ep.seasonNumber && ep.episodeNumber
                        ? `S${ep.seasonNumber}·${ep.episodeNumber}화`
                        : ep.episodeNumber
                          ? `${ep.episodeNumber}화`
                          : `#${idx + 1}`;
                    return (
                      <div
                        key={ep.id}
                        className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800 space-y-1.5"
                      >
                        <h3 className="text-xs font-extrabold text-violet-700 dark:text-violet-300">
                          [{epBadge}] {ep.title}
                        </h3>
                        {ep.summary.trim() && (
                          <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                            {ep.summary.trim()}
                          </p>
                        )}
                        {ep.thoughts?.trim() && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed whitespace-pre-wrap pt-1 border-t border-zinc-200/60 dark:border-zinc-800">
                            💭 {ep.thoughts.trim()}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {book.fullPlot.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <BookText className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    전체 줄거리 · 핵심 정리
                  </h2>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {book.fullPlot.trim()}
                </p>
              </section>
            )}

            {book.review.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">최종 감상</h2>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {book.review.trim()}
                </p>
              </section>
            )}
          </>
        )}

        {/* Literature Read-Only Records */}
        {isBook && book.type === 'literature' && (
          <>
            {book.characters.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    등장인물 ({book.characters.length})
                  </h2>
                </div>
                <div className="space-y-2">
                  {book.characters.map((ch) => (
                    <div
                      key={ch.id}
                      className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800"
                    >
                      <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                        {ch.name}
                      </p>
                      {ch.role && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                          {ch.role}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {book.events.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    주요 사건 로그 ({book.events.length})
                  </h2>
                </div>
                <div className="space-y-2">
                  {book.events.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800 flex items-start gap-2.5"
                    >
                      <span className="shrink-0 mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                        {ev.location || `#${idx + 1}`}
                      </span>
                      <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                        {ev.summary}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {book.fullPlot.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <BookText className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {shortStoryMode ? '작품 전체 메모' : '전체 줄거리'}
                  </h2>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {book.fullPlot.trim()}
                </p>
              </section>
            )}

            {book.review.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">나의 감상</h2>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {book.review.trim()}
                </p>
              </section>
            )}
          </>
        )}

        {/* Non-Fiction Read-Only Records */}
        {isBook && book.type === 'nonfiction' && (
          <>
            {filledChapters.length > 0 && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-3">
                <div className="flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    챕터별 요약 및 단상 ({filledChapters.length})
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {filledChapters.map((ch, idx) => (
                    <div
                      key={ch.id}
                      className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/60 dark:border-zinc-800 space-y-1.5"
                    >
                      <h3 className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                        {idx + 1}. {ch.title}
                      </h3>
                      {ch.summary.trim() && (
                        <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                          {ch.summary.trim()}
                        </p>
                      )}
                      {ch.thoughts.trim() && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed whitespace-pre-wrap pt-1 border-t border-zinc-200/60 dark:border-zinc-800">
                          💭 {ch.thoughts.trim()}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {book.review.trim() && (
              <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    최종 전체 요약 & 감상
                  </h2>
                </div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {book.review.trim()}
                </p>
              </section>
            )}
          </>
        )}

        {/* Shared Quotes */}
        {book.quotes.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Quote className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                인상 깊은 문장 ({book.quotes.length})
              </h2>
            </div>
            <div className="space-y-2">
              {book.quotes.map((q) => (
                <div
                  key={q.id}
                  className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border-l-4 border-amber-400 dark:border-amber-600"
                >
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    “{q.text}”
                  </p>
                  <div className="mt-1.5 flex items-end justify-between gap-2">
                    <p className="min-w-0 flex-1 text-[11px] text-zinc-500 dark:text-zinc-400 break-words">
                      {q.page ? `p.${q.page}` : ''}
                      {q.page && q.memo ? ' · ' : ''}
                      {q.memo || ''}
                    </p>
                    <HarusayuSendButton
                      text={buildQuoteDraftText(
                        { title: book.title, author: book.author },
                        q
                      )}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Saved AI Discussion Logs */}
        {sortedAiLogs.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                AI 독서 토론 기록 ({sortedAiLogs.length})
              </h2>
            </div>
            <div className="space-y-2">
              {sortedAiLogs.map((log) => {
                const isOpen = expandedLogId === log.id;
                return (
                  <div
                    key={log.id}
                    className="rounded-xl bg-violet-50/60 dark:bg-violet-950/25 border border-violet-200/70 dark:border-violet-900/50 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedLogId(isOpen ? null : log.id)}
                      className="w-full p-3 text-left flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300">
                          {new Date(log.createdAt).toLocaleDateString('ko-KR')} ·{' '}
                          {log.persona === 'warm_partner' ? '다정한 파트너' : '날카로운 질문자'}
                        </span>
                        <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
                          {log.summaryTitle}
                        </h3>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-3 pt-1 border-t border-violet-200/50 dark:border-violet-900/40">
                        <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                          {log.summaryBody}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

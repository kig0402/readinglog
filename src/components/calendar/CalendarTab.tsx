import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  List,
  Search,
  X,
} from 'lucide-react';
import { ReadingBook } from '../../types/reading';
import {
  diffDaysInclusive,
  formatDateKey,
  formatKoreanDate,
  getBookActivityEndDate,
  todayDateKey,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { StarRatingBadge } from '../common/StarRating';

interface CalendarTabProps {
  books: ReadingBook[];
  onSelectBook: (bookId: string) => void;
}

type StatusFilter = 'all' | 'completed' | 'dropped';
type ViewMode = 'calendar' | 'list';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SWIPE_ANIM_MS = 250;

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

function buildMonthCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: Array<{ dateKey: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push({ dateKey: null, dayNum: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateKey: formatDateKey(new Date(year, month, d)),
      dayNum: d,
    });
  }
  return cells;
}

export const CalendarTab: React.FC<CalendarTabProps> = ({ books, onSelectBook }) => {
  const now = new Date();
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDate] = useState<string>(todayDateKey());

  // 3-panel smooth swipe state
  const pagerRef = useRef<HTMLDivElement | null>(null);
  const [dragPx, setDragPx] = useState(0);
  const [snapTarget, setSnapTarget] = useState<'center' | 'prev' | 'next'>('center');
  const [isAnimating, setIsAnimating] = useState(false);
  const switchingRef = useRef(false);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    axis: 'none' | 'x' | 'y';
    lastDx: number;
  }>({
    startX: 0,
    startY: 0,
    startTime: 0,
    axis: 'none',
    lastDx: 0,
  });

  // Filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [genreFilter, setGenreFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [titleQuery, setTitleQuery] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);

  // Top 3 Mini Statistics (Strictly separated)
  const stats = useMemo(() => {
    const curY = String(now.getFullYear());
    const curYM = `${curY}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let completedThisMonth = 0;
    let completedThisYear = 0;
    let droppedThisMonth = 0;
    let droppedThisYear = 0;

    for (const b of books) {
      if (b.status === 'completed' && b.endDate) {
        if (b.endDate.startsWith(curY)) completedThisYear += 1;
        if (b.endDate.startsWith(curYM)) completedThisMonth += 1;
      } else if (b.status === 'dropped' && b.droppedDate) {
        if (b.droppedDate.startsWith(curY)) droppedThisYear += 1;
        if (b.droppedDate.startsWith(curYM)) droppedThisMonth += 1;
      }
    }

    return {
      completedThisMonth,
      completedThisYear,
      droppedThisMonth,
      droppedThisYear,
    };
  }, [books]);

  // Distinct genres & authors for filter dropdowns
  const availableGenres = useMemo(
    () => Array.from(new Set(books.map((b) => b.genre).filter(Boolean))).sort(),
    [books]
  );
  const availableAuthors = useMemo(
    () => Array.from(new Set(books.map((b) => b.author).filter(Boolean))).sort(),
    [books]
  );

  // Filtered books
  const filteredBooks = useMemo(() => {
    const q = titleQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter === 'completed' && b.status !== 'completed') return false;
      if (statusFilter === 'dropped' && b.status !== 'dropped') return false;
      if (genreFilter !== 'all' && b.genre !== genreFilter) return false;
      if (authorFilter !== 'all' && b.author !== authorFilter) return false;
      if (q && !b.title.toLowerCase().includes(q) && !b.author.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [books, statusFilter, genreFilter, authorFilter, titleQuery]);

  // 3 panels: prev, current, next month
  const prevYM = useMemo(() => shiftMonth(year, month, -1), [year, month]);
  const nextYM = useMemo(() => shiftMonth(year, month, 1), [year, month]);

  const panelMonths = useMemo(
    () => [
      { key: `${prevYM.year}-${prevYM.month}`, ...prevYM, cells: buildMonthCells(prevYM.year, prevYM.month) },
      { key: `${year}-${month}`, year, month, cells: buildMonthCells(year, month) },
      { key: `${nextYM.year}-${nextYM.month}`, ...nextYM, cells: buildMonthCells(nextYM.year, nextYM.month) },
    ],
    [prevYM, year, month, nextYM]
  );

  // Compute booksByDate with span metadata across the 3-month window for seamless connected horizontal bars
  const { booksByDate, spansByDate } = useMemo(() => {
    const map = new Map<string, ReadingBook[]>();
    const spanMap = new Map<
      string,
      Array<{
        book: ReadingBook;
        isStart: boolean;
        isEnd: boolean;
      }>
    >();

    const windowStartDate = new Date(prevYM.year, prevYM.month, 1);
    const windowEndDate = new Date(nextYM.year, nextYM.month + 1, 0);
    const windowStart = formatDateKey(windowStartDate);
    const windowEnd = formatDateKey(windowEndDate);

    // Sort deterministically so parallel books stay on the same horizontal bar track across consecutive days
    const orderedBooks = [...filteredBooks].sort((a, b) => {
      if (a.startDate !== b.startDate) return (a.startDate || '').localeCompare(b.startDate || '');
      return a.id.localeCompare(b.id);
    });

    for (const b of orderedBooks) {
      const s = b.startDate || windowStart;
      const e =
        b.status === 'completed'
          ? b.endDate || s
          : b.status === 'dropped'
            ? b.droppedDate || s
            : todayDateKey();

      const rangeStart = s <= e ? s : e;
      const rangeEnd = s <= e ? e : s;

      if (rangeEnd < windowStart || rangeStart > windowEnd) continue;

      const cur = new Date(
        Math.max(
          windowStartDate.getTime(),
          new Date(
            Number(rangeStart.slice(0, 4)),
            Number(rangeStart.slice(5, 7)) - 1,
            Number(rangeStart.slice(8, 10))
          ).getTime()
        )
      );
      const endLimit = new Date(
        Math.min(
          windowEndDate.getTime(),
          new Date(
            Number(rangeEnd.slice(0, 4)),
            Number(rangeEnd.slice(5, 7)) - 1,
            Number(rangeEnd.slice(8, 10))
          ).getTime()
        )
      );

      while (cur <= endLimit) {
        const key = formatDateKey(cur);
        const list = map.get(key) || [];
        list.push(b);
        map.set(key, list);

        const sList = spanMap.get(key) || [];
        sList.push({
          book: b,
          isStart: key === rangeStart,
          isEnd: key === rangeEnd,
        });
        spanMap.set(key, sList);

        cur.setDate(cur.getDate() + 1);
      }
    }
    return { booksByDate: map, spansByDate: spanMap };
  }, [filteredBooks, prevYM, nextYM]);

  const selectedDayBooks = useMemo(() => {
    return booksByDate.get(selectedDate) || [];
  }, [booksByDate, selectedDate]);

  // Sorted list view books
  const sortedListBooks = useMemo(() => {
    return [...filteredBooks].sort((a, b) => {
      const da = getBookActivityEndDate(a);
      const db = getBookActivityEndDate(b);
      if (db !== da) return db.localeCompare(da);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }, [filteredBooks]);

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (genreFilter !== 'all' ? 1 : 0) +
    (authorFilter !== 'all' ? 1 : 0) +
    (titleQuery.trim() ? 1 : 0);

  // Smooth 3-panel animated month switch
  const animateSwitchMonth = useCallback(
    (delta: -1 | 1) => {
      if (switchingRef.current) return;
      switchingRef.current = true;
      setDragPx(0);
      setIsAnimating(true);
      setSnapTarget(delta > 0 ? 'next' : 'prev');

      window.setTimeout(() => {
        const next = shiftMonth(year, month, delta);
        setIsAnimating(false);
        setSnapTarget('center');
        setYear(next.year);
        setMonth(next.month);
        switchingRef.current = false;
      }, SWIPE_ANIM_MS);
    },
    [year, month]
  );

  const jumpToToday = () => {
    const t = new Date();
    setIsAnimating(false);
    setSnapTarget('center');
    setDragPx(0);
    setYear(t.getFullYear());
    setMonth(t.getMonth());
    setSelectedDate(todayDateKey());
  };

  // Touch handlers for silky-smooth 3-panel swipe
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (switchingRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      axis: 'none',
      lastDx: 0,
    };
    setIsAnimating(false);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (switchingRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchRef.current.startX;
    const dy = t.clientY - touchRef.current.startY;

    if (touchRef.current.axis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        touchRef.current.axis = 'x';
      } else {
        touchRef.current.axis = 'y';
        return;
      }
    }

    if (touchRef.current.axis === 'x') {
      const maxDrag = pagerRef.current?.clientWidth || 360;
      const clamped = Math.max(-maxDrag, Math.min(maxDrag, dx));
      touchRef.current.lastDx = clamped;
      setDragPx(clamped);
    }
  };

  const handleTouchEnd = () => {
    if (switchingRef.current) return;
    if (touchRef.current.axis !== 'x') {
      setDragPx(0);
      return;
    }

    const dx = touchRef.current.lastDx;
    const elapsed = Math.max(1, Date.now() - touchRef.current.startTime);
    const velocity = Math.abs(dx) / elapsed; // px/ms
    const width = pagerRef.current?.clientWidth || 360;
    const threshold = width * 0.2;

    if (dx <= -threshold || (dx < -32 && velocity > 0.35)) {
      animateSwitchMonth(1);
    } else if (dx >= threshold || (dx > 32 && velocity > 0.35)) {
      animateSwitchMonth(-1);
    } else {
      // Spring back to center
      setIsAnimating(true);
      setDragPx(0);
      setSnapTarget('center');
      window.setTimeout(() => {
        setIsAnimating(false);
      }, SWIPE_ANIM_MS);
    }
    touchRef.current.axis = 'none';
  };

  const trackTransform = useMemo(() => {
    if (snapTarget === 'prev') return 'translate3d(0%, 0, 0)';
    if (snapTarget === 'next') return 'translate3d(-66.666667%, 0, 0)';
    if (dragPx !== 0) return `translate3d(calc(-33.333333% + ${dragPx}px), 0, 0)`;
    return 'translate3d(-33.333333%, 0, 0)';
  }, [snapTarget, dragPx]);

  const isCurrentMonthToday =
    year === now.getFullYear() && month === now.getMonth();

  const renderBookRecordCard = (book: ReadingBook) => {
    const isCompleted = book.status === 'completed';
    const isDropped = book.status === 'dropped';
    const completedDays = isCompleted ? diffDaysInclusive(book.startDate, book.endDate) : null;

    return (
      <button
        key={book.id}
        type="button"
        onClick={() => onSelectBook(book.id)}
        className="w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 flex items-center gap-3 active:scale-[0.99] transition"
      >
        <BookCover coverUrl={book.coverUrl} title={book.title} type={book.type} size="xs" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {isCompleted && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                완독 · {completedDays}일 만에 완독
              </span>
            )}
            {isDropped && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                중도포기{book.droppedPoint ? ` (${book.droppedPoint})` : ''}
              </span>
            )}
            {book.status === 'reading' && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                독서중 · D+{diffDaysInclusive(book.startDate)}
              </span>
            )}
            <StarRatingBadge rating={book.rating} />
          </div>
          <h4 className="text-sm font-bold text-stone-900 dark:text-zinc-100 truncate mt-0.5">
            {book.title}
          </h4>
          <p className="text-[11px] text-stone-500 dark:text-zinc-400 truncate">
            {book.author || '저자 미상'} · {book.genre} · {formatKoreanDate(book.startDate)} ~{' '}
            {isCompleted
              ? formatKoreanDate(book.endDate)
              : isDropped
                ? formatKoreanDate(book.droppedDate)
                : '진행 중'}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="px-2.5 pt-3 pb-nav-safe space-y-3.5">
      {/* Top 3 Mini Stat Cards (Clean non-wrapping layout) */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/70 dark:border-emerald-900/50 p-3 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 leading-tight whitespace-nowrap">
            이번 달 완독
          </span>
          <div className="mt-2 flex items-baseline gap-0.5 whitespace-nowrap">
            <span className="text-2xl font-extrabold tabular-nums text-emerald-900 dark:text-emerald-200">
              {stats.completedThisMonth}
            </span>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">권</span>
          </div>
        </div>

        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/70 dark:border-amber-900/50 p-3 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 leading-tight whitespace-nowrap">
            중도포기
          </span>
          <div className="mt-1.5 space-y-0.5">
            <div className="flex items-baseline justify-between gap-1 whitespace-nowrap">
              <span className="text-[11px] text-amber-700/90 dark:text-amber-400/90">이번 달</span>
              <span className="text-sm font-extrabold tabular-nums text-amber-900 dark:text-amber-200">
                {stats.droppedThisMonth}권
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-1 whitespace-nowrap">
              <span className="text-[11px] text-amber-700/80 dark:text-amber-400/80">올해 누적</span>
              <span className="text-sm font-extrabold tabular-nums text-amber-900 dark:text-amber-200">
                {stats.droppedThisYear}권
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-stone-100/90 dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-3 flex flex-col justify-between min-w-0">
          <span className="text-[11px] font-semibold text-stone-600 dark:text-zinc-400 leading-tight whitespace-nowrap">
            올해 완독
          </span>
          <div className="mt-2 flex items-baseline gap-0.5 whitespace-nowrap">
            <span className="text-2xl font-extrabold tabular-nums text-stone-900 dark:text-zinc-100">
              {stats.completedThisYear}
            </span>
            <span className="text-xs font-semibold text-stone-600 dark:text-zinc-400">권</span>
          </div>
        </div>
      </div>

      {/* View Toggle + Filter Toggle Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-2xl bg-stone-200/70 dark:bg-zinc-800/90">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              viewMode === 'calendar'
                ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                : 'text-stone-500 dark:text-zinc-400'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            캘린더 뷰
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              viewMode === 'list'
                ? 'bg-white dark:bg-zinc-900 text-stone-900 dark:text-zinc-100 shadow-sm'
                : 'text-stone-500 dark:text-zinc-400'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            목록 뷰
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className={`px-3 py-2 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border transition ${
            showFilters || activeFilterCount > 0
              ? 'bg-brand-50 dark:bg-emerald-950/50 border-brand-500 text-brand-700 dark:text-emerald-300'
              : 'bg-white dark:bg-zinc-900 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-300'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          필터
          {activeFilterCount > 0 && (
            <span className="px-1.5 rounded-full bg-brand-600 text-white text-[10px]">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Status Quick Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            ['all', '전체 상태'],
            ['completed', '완독'],
            ['dropped', '중도포기'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setStatusFilter(val)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
              statusFilter === val
                ? val === 'completed'
                  ? 'bg-emerald-600 text-white'
                  : val === 'dropped'
                    ? 'bg-amber-600 text-white'
                    : 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-white dark:bg-zinc-900 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Expandable Detailed Filters */}
      {showFilters && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={titleQuery}
              onChange={(e) => setTitleQuery(e.target.value)}
              placeholder="책 제목 또는 작가 필터"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-xs"
            />
            {titleQuery && (
              <button
                type="button"
                onClick={() => setTitleQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-xs"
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
              className="px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-xs"
            >
              <option value="all">작가 전체</option>
              {availableAuthors.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setGenreFilter('all');
                setAuthorFilter('all');
                setTitleQuery('');
              }}
              className="text-xs font-semibold text-rose-600 dark:text-rose-400"
            >
              필터 모두 초기화
            </button>
          )}
        </div>
      )}

      {/* CALENDAR VIEW (3-panel smooth horizontal swipe) */}
      {viewMode === 'calendar' ? (
        <div className="space-y-3">
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-3.5 shadow-sm">
            {/* Month Header */}
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => animateSwitchMonth(-1)}
                className="p-2 rounded-xl hover:bg-stone-100 dark:hover:bg-zinc-800 active:scale-95 transition"
                aria-label="이전 달"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-stone-900 dark:text-zinc-100 tabular-nums">
                  {year}년 {month + 1}월
                </h3>
                {!isCurrentMonthToday && (
                  <button
                    type="button"
                    onClick={jumpToToday}
                    className="px-2 py-0.5 rounded-lg bg-brand-50 dark:bg-emerald-950/60 text-brand-700 dark:text-emerald-300 text-[11px] font-bold"
                  >
                    오늘
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => animateSwitchMonth(1)}
                className="p-2 rounded-xl hover:bg-stone-100 dark:hover:bg-zinc-800 active:scale-95 transition"
                aria-label="다음 달"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 mb-1.5">
              {WEEKDAYS.map((wd, idx) => (
                <div
                  key={wd}
                  className={`text-center text-[11px] font-semibold py-1 ${
                    idx === 0
                      ? 'text-rose-500'
                      : idx === 6
                        ? 'text-sky-500'
                        : 'text-stone-400 dark:text-zinc-500'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* 3-Panel Swipe Viewport */}
            <div
              ref={pagerRef}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
              className="overflow-hidden touch-pan-y select-none"
            >
              <div
                className="flex w-[300%] will-change-transform"
                style={{
                  transform: trackTransform,
                  transition: isAnimating
                    ? `transform ${SWIPE_ANIM_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`
                    : 'none',
                }}
              >
                {panelMonths.map((panel) => (
                  <div key={panel.key} className="w-1/3 shrink-0 grid grid-cols-7 gap-y-1">
                    {panel.cells.map((cell, idx) => {
                      if (!cell.dateKey || cell.dayNum == null) {
                        return <div key={`empty-${panel.key}-${idx}`} className="h-[54px]" />;
                      }
                      const daySpans = spansByDate.get(cell.dateKey) || [];
                      const visibleSpans = daySpans.slice(0, 3);
                      const extraCount = daySpans.length - visibleSpans.length;
                      const isSelected = selectedDate === cell.dateKey;
                      const isToday = todayDateKey() === cell.dateKey;
                      const colIdx = idx % 7;

                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          onClick={() => setSelectedDate(cell.dateKey!)}
                          className={`h-[54px] flex flex-col items-stretch justify-start pt-1.5 pb-1 transition relative ${
                            isSelected
                              ? 'bg-brand-600 text-white rounded-xl shadow-sm z-10'
                              : isToday
                                ? 'bg-brand-50 dark:bg-emerald-950/50 text-brand-700 dark:text-emerald-300 font-bold rounded-xl'
                                : 'hover:bg-stone-100 dark:hover:bg-zinc-800/70 text-stone-800 dark:text-zinc-200 rounded-xl'
                          }`}
                        >
                          <span className="text-xs font-semibold tabular-nums leading-none text-center">
                            {cell.dayNum}
                          </span>

                          {/* Connected horizontal reading span bars */}
                          <div className="mt-1.5 flex flex-col gap-[2.5px] w-full">
                            {visibleSpans.map(({ book, isStart, isEnd }) => {
                              const roundLeft = isStart || colIdx === 0;
                              const roundRight = isEnd || colIdx === 6;

                              const barColor =
                                book.status === 'completed'
                                  ? isSelected
                                    ? 'bg-emerald-200'
                                    : 'bg-emerald-500'
                                  : book.status === 'dropped'
                                    ? isSelected
                                      ? 'bg-amber-200'
                                      : 'bg-amber-500'
                                    : isSelected
                                      ? 'bg-sky-200'
                                      : 'bg-sky-400';

                              return (
                                <div
                                  key={book.id}
                                  className={`h-[5px] ${barColor} ${
                                    isStart ? 'ml-1.5' : ''
                                  } ${isEnd ? 'mr-1.5' : ''} ${
                                    roundLeft ? 'rounded-l-full' : ''
                                  } ${roundRight ? 'rounded-r-full' : ''}`}
                                />
                              );
                            })}
                            {extraCount > 0 && (
                              <span
                                className={`text-[8px] leading-none text-center font-bold ${
                                  isSelected ? 'text-white/85' : 'text-stone-400 dark:text-zinc-500'
                                }`}
                              >
                                +{extraCount}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Legend */}
            <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-zinc-800 flex items-center justify-center gap-4 text-[11px] text-stone-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-full bg-emerald-500" /> 완독 기간
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-full bg-amber-500" /> 중도포기 기간
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-1.5 rounded-full bg-sky-400" /> 독서중
              </span>
            </div>
          </div>

          {/* Selected Date Details */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-stone-600 dark:text-zinc-400 px-1">
              {formatKoreanDate(selectedDate)} 독서 기록 ({selectedDayBooks.length}권)
            </h4>
            {selectedDayBooks.length === 0 ? (
              <div className="p-5 rounded-2xl bg-white/70 dark:bg-zinc-900/60 border border-dashed border-stone-200 dark:border-zinc-800 text-center text-xs text-stone-400 dark:text-zinc-500">
                이 날짜에 해당하는 독서 기록이 없습니다.
              </div>
            ) : (
              selectedDayBooks.map(renderBookRecordCard)
            )}
          </div>
        </div>
      ) : (
        /* LIST VIEW */
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-stone-500 dark:text-zinc-400">
              날짜순 독서 기록 {sortedListBooks.length}권
            </span>
          </div>
          {sortedListBooks.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-center text-xs text-stone-400">
              조건에 맞는 독서 기록이 없습니다.
            </div>
          ) : (
            sortedListBooks.map(renderBookRecordCard)
          )}
        </div>
      )}
    </div>
  );
};

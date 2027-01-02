import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  List,
  Search,
  X,
} from 'lucide-react';
import { MediaType, ReadingBook } from '../../types/reading';
import {
  MEDIA_TYPES,
  diffDaysInclusive,
  formatDateKey,
  formatKoreanDate,
  getBookActivityEndDate,
  getMediaActionLabels,
  getMediaLabel,
  getMediaType,
  getStatusLabel,
  todayDateKey,
} from '../../utils/readingUtils';
import { BookCover } from '../common/BookCover';
import { MediaBadge, MediaIcon } from '../common/MediaBadge';
import { StarRatingBadge } from '../common/StarRating';
import { useBackLayer } from '../../hooks/useBackNavigation';

interface CalendarTabProps {
  books: ReadingBook[];
  onSelectBook: (bookId: string) => void;
  jumpToTodaySignal?: number;
  /** PC 3단 패널: 지금 3열 상세에 열려 있는 작품 id (목록에서 하이라이트) */
  selectedBookId?: string | null;
  /** PC 3단 패널: 지금 목록(선택한 날짜 or 목록 뷰)에 보이는 작품 id 순서를 알려 준다 */
  onVisibleBooksChange?: (ids: string[]) => void;
}

type StatusFilter = 'all' | 'completed' | 'in_progress' | 'dropped';
type ViewMode = 'calendar' | 'list';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SWIPE_ANIM_MS = 250;

const READING_BAR_COLORS = [
  { bar: 'bg-sky-500 dark:bg-sky-500/90 text-white', dot: 'bg-sky-500' },
  { bar: 'bg-violet-500 dark:bg-violet-500/90 text-white', dot: 'bg-violet-500' },
  { bar: 'bg-rose-500 dark:bg-rose-500/90 text-white', dot: 'bg-rose-500' },
  { bar: 'bg-teal-500 dark:bg-teal-500/90 text-white', dot: 'bg-teal-500' },
  { bar: 'bg-indigo-500 dark:bg-indigo-500/90 text-white', dot: 'bg-indigo-500' },
  { bar: 'bg-fuchsia-500 dark:bg-fuchsia-500/90 text-white', dot: 'bg-fuchsia-500' },
  { bar: 'bg-cyan-600 dark:bg-cyan-600/90 text-white', dot: 'bg-cyan-600' },
  { bar: 'bg-blue-500 dark:bg-blue-500/90 text-white', dot: 'bg-blue-500' },
];

function hashBookId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getBookBarStyle(book: ReadingBook): { bar: string; dot: string } {
  if (book.status === 'completed') {
    return { bar: 'bg-emerald-600 dark:bg-emerald-500/90 text-white', dot: 'bg-emerald-500' };
  }
  if (book.status === 'dropped') {
    return { bar: 'bg-amber-600 dark:bg-amber-500/90 text-white', dot: 'bg-amber-500' };
  }
  return READING_BAR_COLORS[hashBookId(book.id) % READING_BAR_COLORS.length];
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

interface CalendarCell {
  dateKey: string | null;
  dayNum: number | null;
}

function buildMonthWeeks(year: number, month: number): CalendarCell[][] {
  const firstDay = new Date(year, month, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: CalendarCell[] = [];
  for (let i = 0; i < startWeekday; i++) {
    cells.push({ dateKey: null, dayNum: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      dateKey: formatDateKey(new Date(year, month, d)),
      dayNum: d,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateKey: null, dayNum: null });
  }
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export const CalendarTab: React.FC<CalendarTabProps> = ({
  books,
  onSelectBook,
  jumpToTodaySignal = 0,
  selectedBookId = null,
  onVisibleBooksChange,
}) => {
  const now = new Date();
  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDate] = useState<string>(todayDateKey());

  useEffect(() => {
    if (jumpToTodaySignal === 0) return;
    const t = new Date();
    setViewMode('calendar');
    setIsAnimating(false);
    setSnapTarget('center');
    setDragPx(0);
    setYear(t.getFullYear());
    setMonth(t.getMonth());
    setSelectedDate(todayDateKey());
  }, [jumpToTodaySignal]);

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

  // 연·월 선택 팝업 (상단 '2027년 1월' 제목 클릭 시 열림)
  const [ymPickerOpen, setYmPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(year);

  // Swipe back closes the filter panel first and then returns from list view
  // to the calendar view before leaving the calendar tab.
  useBackLayer(showFilters, () => setShowFilters(false));
  useBackLayer(viewMode === 'list', () => setViewMode('calendar'));
  useBackLayer(ymPickerOpen, () => setYmPickerOpen(false));

  // ESC로 연·월 선택 팝업 닫기
  useEffect(() => {
    if (!ymPickerOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setYmPickerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ymPickerOpen]);

  // 달력에 기록이 있는 달(완료·하차 기록일 기준)을 연·월별로 집계 — 팝업의 달별 건수 표시용
  const monthRecordCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of books) {
      if (b.status !== 'completed' && b.status !== 'dropped') continue;
      const dateStr =
        b.status === 'completed' ? b.endDate || b.startDate : b.droppedDate || b.startDate;
      if (!dateStr || dateStr.length < 7) continue;
      const key = dateStr.slice(0, 7);
      map[key] = (map[key] || 0) + 1;
    }
    return map;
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
      if (statusFilter === 'in_progress' && b.status !== 'in_progress') return false;
      if (statusFilter === 'dropped' && b.status !== 'dropped') return false;
      if (genreFilter !== 'all' && b.genre !== genreFilter) return false;
      if (authorFilter !== 'all' && b.author !== authorFilter) return false;
      if (q && !b.title.toLowerCase().includes(q) && !b.author.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [books, statusFilter, genreFilter, authorFilter, titleQuery]);

  // Monthly & Annual statistics (overall + per-media completed & dropped counts)
  const { monthlyStats, annualStats } = useMemo(() => {
    const makeEmpty = () => ({
      totalCompleted: 0,
      totalDropped: 0,
      byMedia: {
        book: { completed: 0, dropped: 0 },
        movie: { completed: 0, dropped: 0 },
        drama: { completed: 0, dropped: 0 },
        other: { completed: 0, dropped: 0 },
      } as Record<MediaType, { completed: number; dropped: number }>,
    });

    const mStats = makeEmpty();
    const yStats = makeEmpty();
    const yearPrefix = `${year}-`;
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;

    for (const b of books) {
      if (b.status !== 'completed' && b.status !== 'dropped') continue;
      const dateStr =
        b.status === 'completed'
          ? b.endDate || b.startDate
          : b.droppedDate || b.startDate;
      if (!dateStr) continue;
      const mt = getMediaType(b);
      if (dateStr.startsWith(yearPrefix)) {
        if (b.status === 'completed') {
          yStats.totalCompleted += 1;
          yStats.byMedia[mt].completed += 1;
        } else {
          yStats.totalDropped += 1;
          yStats.byMedia[mt].dropped += 1;
        }
      }
      if (dateStr.startsWith(monthPrefix)) {
        if (b.status === 'completed') {
          mStats.totalCompleted += 1;
          mStats.byMedia[mt].completed += 1;
        } else {
          mStats.totalDropped += 1;
          mStats.byMedia[mt].dropped += 1;
        }
      }
    }

    return { monthlyStats: mStats, annualStats: yStats };
  }, [books, year, month]);

  // 3 panels: prev, current, next month
  const prevYM = useMemo(() => shiftMonth(year, month, -1), [year, month]);
  const nextYM = useMemo(() => shiftMonth(year, month, 1), [year, month]);

  const panelMonths = useMemo(
    () => [
      { key: `${prevYM.year}-${prevYM.month}`, ...prevYM, weeks: buildMonthWeeks(prevYM.year, prevYM.month) },
      { key: `${year}-${month}`, year, month, weeks: buildMonthWeeks(year, month) },
      { key: `${nextYM.year}-${nextYM.month}`, ...nextYM, weeks: buildMonthWeeks(nextYM.year, nextYM.month) },
    ],
    [prevYM, year, month, nextYM]
  );

  // Compute deterministic book order & active ranges
  const bookRanges = useMemo(() => {
    const today = todayDateKey();
    return [...filteredBooks]
      .sort((a, b) => {
        if (a.startDate !== b.startDate) return (a.startDate || '').localeCompare(b.startDate || '');
        return a.id.localeCompare(b.id);
      })
      .map((b) => {
        const s = b.startDate || today;
        const e =
          b.status === 'completed'
            ? b.endDate || s
            : b.status === 'dropped'
              ? b.droppedDate || s
              : today;
        return {
          book: b,
          rangeStart: s <= e ? s : e,
          rangeEnd: s <= e ? e : s,
        };
      });
  }, [filteredBooks]);

  // Compute booksByDate for selected day list
  const booksByDate = useMemo(() => {
    const map = new Map<string, ReadingBook[]>();
    const windowStartDate = new Date(prevYM.year, prevYM.month, 1);
    const windowEndDate = new Date(nextYM.year, nextYM.month + 1, 0);
    const windowStart = formatDateKey(windowStartDate);
    const windowEnd = formatDateKey(windowEndDate);

    for (const { book, rangeStart, rangeEnd } of bookRanges) {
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
        list.push(book);
        map.set(key, list);
        cur.setDate(cur.getDate() + 1);
      }
    }
    return map;
  }, [bookRanges, prevYM, nextYM]);

  const computeWeekSegments = useCallback(
    (week: CalendarCell[]) => {
      const validIndices = week
        .map((c, i) => (c.dateKey ? i : -1))
        .filter((i) => i >= 0);
      if (validIndices.length === 0) return { segments: [], maxLanes: 0 };

      const weekFirstDate = week[validIndices[0]].dateKey!;
      const weekLastDate = week[validIndices[validIndices.length - 1]].dateKey!;

      type WeekSeg = {
        book: ReadingBook;
        startCol: number;
        span: number;
        isStart: boolean;
        isEnd: boolean;
        lane: number;
      };

      const raw: Array<Omit<WeekSeg, 'lane'>> = [];

      for (const { book, rangeStart, rangeEnd } of bookRanges) {
        if (rangeEnd < weekFirstDate || rangeStart > weekLastDate) continue;

        let startCol = -1;
        let endCol = -1;
        for (let col = 0; col < 7; col++) {
          const dk = week[col].dateKey;
          if (!dk) continue;
          if (dk >= rangeStart && dk <= rangeEnd) {
            if (startCol === -1) startCol = col;
            endCol = col;
          }
        }
        if (startCol === -1 || endCol === -1) continue;

        raw.push({
          book,
          startCol,
          span: endCol - startCol + 1,
          isStart: week[startCol].dateKey === rangeStart,
          isEnd: week[endCol].dateKey === rangeEnd,
        });
      }

      // Greedy lane packing so parallel books stay cleanly separated on distinct horizontal tracks
      const laneEnds: number[] = [];
      const segments: WeekSeg[] = [];
      for (const seg of raw) {
        let lane = laneEnds.findIndex((endCol) => endCol < seg.startCol);
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(seg.startCol + seg.span - 1);
        } else {
          laneEnds[lane] = seg.startCol + seg.span - 1;
        }
        segments.push({ ...seg, lane });
      }

      return { segments, maxLanes: laneEnds.length };
    },
    [bookRanges]
  );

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

  // PC 3단 패널: 지금 2열에 있는 목록(달력 뷰=선택 날짜 기록 / 목록 뷰=전체 기록)의 id 순서를 알린다.
  useEffect(() => {
    if (!onVisibleBooksChange) return;
    const list = viewMode === 'calendar' ? selectedDayBooks : sortedListBooks;
    onVisibleBooksChange(list.map((b) => b.id));
  }, [onVisibleBooksChange, viewMode, selectedDayBooks, sortedListBooks]);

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

  const openYmPicker = () => {
    setPickerYear(year);
    setYmPickerOpen(true);
  };

  // 팝업에서 고른 연·월로 달력 패널을 바로 이동한다(스와이프 애니메이션 없이 즉시 교체).
  const selectMonthFromPicker = (nextMonth: number) => {
    setIsAnimating(false);
    setSnapTarget('center');
    setDragPx(0);
    setYear(pickerYear);
    setMonth(nextMonth);
    setYmPickerOpen(false);
  };

  const selectTodayFromPicker = () => {
    setYmPickerOpen(false);
    jumpToToday();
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
    const mediaType = getMediaType(book);
    const labels = getMediaActionLabels(mediaType);
    const isCompleted = book.status === 'completed';
    const isDropped = book.status === 'dropped';
    const completedDays = isCompleted ? diffDaysInclusive(book.startDate, book.endDate) : null;
    const isSelected = selectedBookId === book.id;

    return (
      <button
        key={book.id}
        type="button"
        onClick={() => onSelectBook(book.id)}
        aria-current={isSelected ? 'true' : undefined}
        data-selected={isSelected ? 'true' : undefined}
        className={`w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border flex items-center gap-3 active:scale-[0.99] transition ${
          isSelected
            ? 'border-zinc-900 dark:border-zinc-100 ring-2 ring-zinc-900/75 dark:ring-zinc-100/75'
            : 'border-zinc-200/80 dark:border-zinc-800'
        }`}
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
            {isCompleted && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                {labels.completeVerb} · {completedDays}일
              </span>
            )}
            {isDropped && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                {getStatusLabel('dropped', mediaType)}
                {book.droppedPoint ? ` (${book.droppedPoint})` : ''}
              </span>
            )}
            {book.status === 'in_progress' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <span className={`w-2 h-2 rounded-full ${getBookBarStyle(book).dot}`} />
                {getStatusLabel('in_progress', mediaType)} · D+{diffDaysInclusive(book.startDate)}
              </span>
            )}
            <StarRatingBadge rating={book.rating} />
          </div>
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
            {book.title}
          </h4>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {book.author || (mediaType === 'book' ? '저자 미상' : '')}
            {book.author && book.genre ? ' · ' : ''}
            {book.genre ? `${book.genre} · ` : ''}
            {formatKoreanDate(book.startDate)} ~{' '}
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
      {/* View Toggle + Filter Toggle Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/90">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              viewMode === 'calendar'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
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
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400'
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
              ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
              : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          필터
          {activeFilterCount > 0 && (
            <span className="px-1.5 rounded-full bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-[10px]">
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
            ['completed', '완료'],
            ['in_progress', '진행중'],
            ['dropped', '중도하차'],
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
                  : val === 'in_progress'
                    ? 'bg-sky-600 text-white'
                    : val === 'dropped'
                      ? 'bg-amber-600 text-white'
                      : 'bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Expandable Detailed Filters */}
      {showFilters && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={titleQuery}
              onChange={(e) => setTitleQuery(e.target.value)}
              placeholder="책 제목 또는 작가 필터"
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
            />
            {titleQuery && (
              <button
                type="button"
                onClick={() => setTitleQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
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
              className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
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
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-3.5 shadow-sm">
            {/* Month Header */}
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => animateSwitchMonth(-1)}
                className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition"
                aria-label="이전 달"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  data-testid="calendar-ym-trigger"
                  onClick={openYmPicker}
                  aria-haspopup="dialog"
                  aria-expanded={ymPickerOpen}
                  aria-label={`연·월 선택 — 현재 ${year}년 ${month + 1}월`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 -ml-1 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition"
                >
                  <span className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums whitespace-nowrap">
                    {year}년 {month + 1}월
                  </span>
                  <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                </button>
                {!isCurrentMonthToday && (
                  <button
                    type="button"
                    onClick={jumpToToday}
                    className="px-2 py-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-[11px] font-bold shrink-0"
                  >
                    오늘
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => animateSwitchMonth(1)}
                className="p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition"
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
                        : 'text-zinc-400 dark:text-zinc-500'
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
                  <div key={panel.key} className="w-1/3 shrink-0 space-y-1">
                    {panel.weeks.map((week, wIdx) => {
                      const { segments, maxLanes } = computeWeekSegments(week);
                      const laneSlots = Math.max(2, Math.min(maxLanes, 4));
                      const rowHeight = 26 + laneSlots * 16 + 4;
                      const hiddenCount = maxLanes > 4 ? maxLanes - 4 : 0;

                      return (
                        <div
                          key={`${panel.key}-w${wIdx}`}
                          className="relative"
                          style={{ height: `${rowHeight}px` }}
                        >
                          {/* Day cells background/touch grid */}
                          <div className="grid grid-cols-7 h-full">
                            {week.map((cell, colIdx) => {
                              if (!cell.dateKey || cell.dayNum == null) {
                                return (
                                  <div
                                    key={`empty-${panel.key}-${wIdx}-${colIdx}`}
                                    className="h-full"
                                  />
                                );
                              }
                              const isSelected = selectedDate === cell.dateKey;
                              const isToday = todayDateKey() === cell.dateKey;

                              return (
                                <button
                                  key={cell.dateKey}
                                  type="button"
                                  onClick={() => setSelectedDate(cell.dateKey!)}
                                  className={`h-full flex flex-col items-center justify-start pt-1 rounded-xl transition ${
                                    isSelected
                                      ? 'bg-zinc-900/10 dark:bg-zinc-100/15 ring-1 ring-zinc-900/70 dark:ring-zinc-200/70'
                                      : isToday
                                        ? 'bg-zinc-100/90 dark:bg-zinc-800/70'
                                        : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50'
                                  }`}
                                >
                                  <span
                                    className={`text-[11px] font-semibold tabular-nums leading-none w-5 h-5 flex items-center justify-center rounded-full ${
                                      isSelected
                                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold'
                                        : isToday
                                          ? 'text-zinc-900 dark:text-zinc-100 font-extrabold'
                                          : colIdx === 0
                                            ? 'text-rose-500'
                                            : colIdx === 6
                                              ? 'text-sky-500'
                                              : 'text-zinc-800 dark:text-zinc-200'
                                    }`}
                                  >
                                    {cell.dayNum}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Seamless overlaid horizontal book bars with mini titles */}
                          <div className="pointer-events-none absolute inset-x-0 top-[26px]">
                            {segments
                              .filter((seg) => seg.lane < 4)
                              .map((seg) => {
                                const style = getBookBarStyle(seg.book);
                                const leftPct = (seg.startCol / 7) * 100;
                                const widthPct = (seg.span / 7) * 100;
                                const padLeft = seg.isStart ? '3px' : '0px';
                                const padRight = seg.isEnd ? '3px' : '0px';
                                const showTitle = seg.isStart || seg.startCol === 0;

                                return (
                                  <div
                                    key={`${seg.book.id}-${wIdx}`}
                                    className={`absolute h-[14px] flex items-center overflow-hidden ${style.bar} ${
                                      seg.isStart || seg.startCol === 0 ? 'rounded-l-[5px]' : ''
                                    } ${
                                      seg.isEnd || seg.startCol + seg.span === 7
                                        ? 'rounded-r-[5px]'
                                        : ''
                                    }`}
                                    style={{
                                      top: `${seg.lane * 16}px`,
                                      left: `calc(${leftPct}% + ${padLeft})`,
                                      width: `calc(${widthPct}% - ${padLeft} - ${padRight})`,
                                    }}
                                  >
                                    {showTitle && (
                                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold leading-none truncate px-1 tracking-tight min-w-0">
                                        <MediaIcon
                                          mediaType={getMediaType(seg.book)}
                                          className="w-2.5 h-2.5 shrink-0 opacity-90"
                                        />
                                        <span className="truncate">{seg.book.title}</span>
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            {hiddenCount > 0 && (
                              <span
                                className="absolute right-1 text-[8px] font-bold text-zinc-500 dark:text-zinc-400"
                                style={{ top: `${4 * 16 - 2}px` }}
                              >
                                +{hiddenCount}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            {/* Legend */}
            <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-center flex-wrap gap-x-3.5 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-2 rounded-sm bg-emerald-600" /> 완료
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 h-2 rounded-sm bg-amber-600" /> 중도하차
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-flex gap-0.5">
                  <span className="w-2.5 h-2 rounded-sm bg-sky-500" />
                  <span className="w-2.5 h-2 rounded-sm bg-violet-500" />
                  <span className="w-2.5 h-2 rounded-sm bg-rose-500" />
                </span>
                진행중 (작품별 색상)
              </span>
            </div>
          </div>

          {/* Monthly & Annual Statistics Card */}
          <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-3.5 shadow-sm space-y-3">
            {/* 월간 통계 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100">
                  월간 통계 · {year}년 {month + 1}월
                </h4>
                <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    완료 {monthlyStats.totalCompleted}
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    하차 {monthlyStats.totalDropped}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MEDIA_TYPES.map((mt) => {
                  const s = monthlyStats.byMedia[mt];
                  return (
                    <div
                      key={`m-${mt}`}
                      className="rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 px-2 py-2 text-center"
                    >
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                        <MediaIcon mediaType={mt} className="w-3 h-3" />
                        <span>{getMediaLabel(mt)}</span>
                      </div>
                      <div className="mt-1 text-[11px] font-extrabold tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {s.completed}
                        </span>
                        <span className="text-zinc-300 dark:text-zinc-700 mx-0.5">/</span>
                        <span className="text-amber-600 dark:text-amber-400">{s.dropped}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 연간 통계 */}
            <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold text-zinc-900 dark:text-zinc-100">
                  연간 통계 · {year}년
                </h4>
                <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    완료 {annualStats.totalCompleted}
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">·</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    하차 {annualStats.totalDropped}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MEDIA_TYPES.map((mt) => {
                  const s = annualStats.byMedia[mt];
                  return (
                    <div
                      key={`y-${mt}`}
                      className="rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800 px-2 py-2 text-center"
                    >
                      <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                        <MediaIcon mediaType={mt} className="w-3 h-3" />
                        <span>{getMediaLabel(mt)}</span>
                      </div>
                      <div className="mt-1 text-[11px] font-extrabold tabular-nums">
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {s.completed}
                        </span>
                        <span className="text-zinc-300 dark:text-zinc-700 mx-0.5">/</span>
                        <span className="text-amber-600 dark:text-amber-400">{s.dropped}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[10px] text-right text-zinc-400 dark:text-zinc-500">
                표기: 완료 / 하차
              </p>
            </div>
          </section>

          {/* Selected Date Details */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-zinc-600 dark:text-zinc-400 px-1">
              {formatKoreanDate(selectedDate)} 감상 기록 ({selectedDayBooks.length}건)
            </h4>
            {selectedDayBooks.length === 0 ? (
              <div className="p-5 rounded-2xl bg-white/70 dark:bg-zinc-900/60 border border-dashed border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-400 dark:text-zinc-500">
                이 날짜에 해당하는 감상 기록이 없습니다.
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
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              날짜순 감상 기록 {sortedListBooks.length}건
            </span>
          </div>
          {sortedListBooks.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-400">
              조건에 맞는 감상 기록이 없습니다.
            </div>
          ) : (
            sortedListBooks.map(renderBookRecordCard)
          )}
        </div>
      )}

      {/* 연·월 선택 팝업 (상단 'YYYY년 M월' 클릭) */}
      {ymPickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] animate-fade-in flex items-center justify-center p-4"
          onClick={() => setYmPickerOpen(false)}
          data-testid="calendar-ym-picker-backdrop"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="연·월 선택"
            data-testid="calendar-ym-picker"
            className="w-full max-w-[340px] rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-zinc-900 dark:text-zinc-100">
                연·월 선택
              </h3>
              <button
                type="button"
                data-testid="calendar-ym-close"
                aria-label="연·월 선택 닫기"
                onClick={() => setYmPickerOpen(false)}
                className="p-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 active:scale-95 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 연도 이동 */}
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-1.5">
              <button
                type="button"
                data-testid="calendar-ym-prev-year"
                aria-label="이전 해"
                disabled={pickerYear <= 1900}
                onClick={() => setPickerYear((y) => Math.max(1900, y - 1))}
                className="p-2 rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 active:scale-95 transition disabled:opacity-30"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span
                data-testid="calendar-ym-year"
                className="text-base font-extrabold text-zinc-900 dark:text-zinc-100 tabular-nums"
              >
                {pickerYear}년
              </span>
              <button
                type="button"
                data-testid="calendar-ym-next-year"
                aria-label="다음 해"
                disabled={pickerYear >= 2100}
                onClick={() => setPickerYear((y) => Math.min(2100, y + 1))}
                className="p-2 rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 active:scale-95 transition disabled:opacity-30"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* 1월~12월 그리드 */}
            <div className="grid grid-cols-4 gap-1.5">
              {Array.from({ length: 12 }, (_, m) => {
                const count = monthRecordCounts[`${pickerYear}-${String(m + 1).padStart(2, '0')}`] || 0;
                const active = pickerYear === year && m === month;
                const isThisMonth = pickerYear === now.getFullYear() && m === now.getMonth();
                return (
                  <button
                    key={`ym-${m + 1}`}
                    type="button"
                    data-testid={`calendar-ym-month-${m + 1}`}
                    aria-pressed={active}
                    aria-label={`${pickerYear}년 ${m + 1}월${count > 0 ? ` · 기록 ${count}건` : ''}`}
                    onClick={() => selectMonthFromPicker(m)}
                    className={`relative h-14 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                      active
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                        : isThisMonth
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="leading-none">{m + 1}월</span>
                    {count > 0 && (
                      <span
                        data-testid={`calendar-ym-month-count-${m + 1}`}
                        className={`text-[10px] font-bold tabular-nums leading-none ${
                          active
                            ? 'text-white/85 dark:text-zinc-900/80'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-400 dark:text-zinc-500 leading-snug">
              작은 숫자는 그 달에 완료·하차한 기록 수예요.
            </p>

            <button
              type="button"
              data-testid="calendar-ym-today"
              onClick={selectTodayFromPicker}
              className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-bold active:scale-[0.99] transition"
            >
              오늘로 이동 ({now.getFullYear()}년 {now.getMonth() + 1}월)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

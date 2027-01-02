import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CalendarDays,
  Clapperboard,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { MainTab, ReadingBook } from './types/reading';
import { useReadingStore } from './hooks/useReadingStore';
import { useTheme } from './hooks/useTheme';
import { useIsDesktop } from './hooks/useIsDesktop';
import { ReadingTab } from './components/reading/ReadingTab';
import { CalendarTab } from './components/calendar/CalendarTab';
import { ArchiveTab } from './components/archive/ArchiveTab';
import { WatchaTab, hasNativeWatcha, openNativeWatchaOverlay } from './components/watcha/WatchaTab';
import { AddBookSheet } from './components/reading/AddBookSheet';
import { BookWorkspace } from './components/workspace/BookWorkspace';
import { BookReadOnlyView } from './components/workspace/BookReadOnlyView';
import { SettingsSheet } from './components/settings/SettingsSheet';
import { SearchSheet } from './components/common/SearchSheet';
import { BackNavProvider, useBackNavController } from './hooks/useBackNavigation';
import { getMediaActionLabels, getMediaType } from './utils/readingUtils';
import {
  ArchiveFilterState,
  getArchiveCurrentYear,
  loadArchiveFilters,
  loadArchiveScroll,
  saveArchiveFilters,
  saveArchiveScroll,
} from './utils/archiveFilters';
import {
  AUTO_BACKUP_FILE,
  AUTO_BACKUP_PATH,
  AutoBackupState,
  buildAutoBackupJson,
  currentSeoulMonth,
  downloadAutoBackupInBrowser,
  hasBackupRecords,
  loadAutoBackupState,
  markAutoBackupDone,
  nativeAutoBackupBridge,
  saveAutoBackupEnabled,
  writeAutoBackupNative,
} from './services/autoBackup';

/** visualViewport 높이가 이만큼 이상 줄면 소프트 키보드가 올라온 것으로 본다 (주소창 변화는 이보다 작다) */
const KEYBOARD_MIN_HEIGHT_PX = 120;

/** PC 3단 패널(≥1024px) 왼쪽 메뉴 — 앱의 실제 탭 4개 그대로 */
const DESKTOP_NAV: Array<{ tab: MainTab; label: string; icon: typeof BookOpen }> = [
  { tab: 'reading', label: '감상중', icon: BookOpen },
  { tab: 'calendar', label: '캘린더', icon: CalendarDays },
  { tab: 'archive', label: '보관함', icon: Archive },
  { tab: 'watcha', label: '왓챠피디아', icon: Clapperboard },
];

export default function App() {
  const store = useReadingStore();
  const { isDark } = useTheme(store.settings.theme, store.settings.fontSize || 'normal');
  const nav = useBackNavController();
  // PC(데스크톱 ≥1024px)에서는 3단 패널, 모바일에서는 기존 레이아웃 그대로
  const isDesktop = useIsDesktop();

  const [activeTab, setActiveTab] = useState<MainTab>('reading');
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [bookViewMode, setBookViewMode] = useState<'edit' | 'readonly'>('edit');
  const [addBookOpen, setAddBookOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string>('');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [calendarTodaySignal, setCalendarTodaySignal] = useState(0);
  // 작품 상세의 '왓챠피디아' 칩으로 들어올 때 왓챠피디아 탭 iframe에 바로 띄울 주소(웹·구 APK).
  // null이면 기존처럼 왓챠피디아 홈을 띄운다.
  const [watchaDeepLinkUrl, setWatchaDeepLinkUrl] = useState<string | null>(null);

  // ---- 보관함(Archive) 필터·스크롤 상태 ----
  // 작품 상세를 열거나 다른 탭을 다녀와도(컴포넌트가 언마운트돼도) 직전 필터와 스크롤 위치가
  // 그대로 유지되도록 App 상위 상태에서 들고, 같은 세션의 새로고침·웹뷰 재로드에도 유지되게
  // sessionStorage에 함께 저장한다.
  const [archiveFilters, setArchiveFilters] = useState<ArchiveFilterState>(() =>
    loadArchiveFilters(getArchiveCurrentYear())
  );
  useEffect(() => {
    saveArchiveFilters(archiveFilters);
  }, [archiveFilters]);
  const [initialArchiveScroll] = useState<number>(() => loadArchiveScroll());
  const archiveScrollRef = useRef<number>(initialArchiveScroll);
  const archiveRestoringRef = useRef(false);
  const archiveScrollSaveTimerRef = useRef<number | null>(null);
  const recordArchiveScroll = useCallback((persistNow = false) => {
    if (archiveRestoringRef.current) return;
    const y = Math.max(0, Math.round(window.scrollY));
    archiveScrollRef.current = y;
    if (archiveScrollSaveTimerRef.current) {
      window.clearTimeout(archiveScrollSaveTimerRef.current);
      archiveScrollSaveTimerRef.current = null;
    }
    if (persistNow) {
      saveArchiveScroll(y);
      return;
    }
    archiveScrollSaveTimerRef.current = window.setTimeout(() => {
      archiveScrollSaveTimerRef.current = null;
      saveArchiveScroll(archiveScrollRef.current);
    }, 200);
  }, []);

  const activeTabRef = useRef<MainTab>(activeTab);
  activeTabRef.current = activeTab;
  // 네이티브 왓챠피디아 오버레이를 닫았을 때 돌아갈 직전의 독서로그 탭 (watcha 제외)
  const lastNonWatchaTabRef = useRef<MainTab>('reading');
  // 새 APK의 네이티브 최상위 WebView 브리지 사용 가능 여부
  const nativeWatcha = hasNativeWatcha();
  useEffect(() => {
    if (activeTab !== 'watcha') lastNonWatchaTabRef.current = activeTab;
  }, [activeTab]);
  // 네이티브 환경에서는 왓챠피디아를 최상위 WebView 오버레이로만 연다. 오버레이를 닫으면
  // (← 독서로그·뒤로가기) 직전에 보던 독서로그 화면이 그대로 드러나야 하므로 'watcha' 탭 상태로는
  // 전환하지 않는다(중간 안내 카드 화면 없음). 혹시 다른 경로로 'watcha' 탭 상태가 되더라도
  // 직전 탭으로 즉시 되돌리고 오버레이를 연다.
  useEffect(() => {
    if (!nativeWatcha || activeTab !== 'watcha') return;
    openNativeWatchaOverlay();
    setActiveTab(lastNonWatchaTabRef.current);
  }, [activeTab, nativeWatcha]);
  const tokensRef = useRef<{
    settings?: string;
    search?: string;
    addBook?: string;
    book?: string;
    bookMode?: string;
    tab?: string;
  }>({});

  useEffect(() => {
    const isTextField = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return !['checkbox', 'radio', 'button', 'submit', 'file', 'date'].includes(type);
      }
      return el.isContentEditable;
    };

    let blurTimer: number | null = null;
    const onFocusIn = (e: FocusEvent) => {
      if (blurTimer) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      // 포커스가 입력칸이 아닌 버튼·링크 등으로 옮겨가면(예: 검색 실행) 하단 탭 바를 바로 되돌린다.
      setIsInputFocused(isTextField(e.target));
    };
    const onFocusOut = () => {
      blurTimer = window.setTimeout(() => {
        setIsInputFocused(isTextField(document.activeElement));
      }, 120);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  // 왓챠피디아 iframe 안의 입력칸(검색 탭 등)을 눌러 키보드가 올라오면 부모 문서에서는 focusin이 잡히지 않는다.
  // 그래서 visualViewport(또는 window.innerHeight)가 키보드 높이만큼 줄어든 것으로 키보드 열림을 감지한다.
  // 키보드가 올라와 있는 동안에는 하단 탭 바와 같은 높이의 pb-tabbar 패딩을 함께 숨겨, 키보드 바로 위에
  // 흰 여백이 남지 않고 iframe이 남은 높이를 끝까지 채우게 한다.
  useEffect(() => {
    const vv = window.visualViewport;
    const readHeight = () => Math.round(vv ? vv.height : window.innerHeight);
    let baseHeight = 0;
    let baseWidth = 0;
    const update = () => {
      const h = readHeight();
      const w = window.innerWidth;
      if (w !== baseWidth) {
        // 첫 측정이거나 회전 등으로 폭이 바뀌면 지금 높이를 기준으로 다시 잡는다.
        baseWidth = w;
        baseHeight = h;
      } else if (h > baseHeight) {
        // 키보드가 닫혔거나 주소창이 숨는 등으로 높이가 커지면 기준을 갱신한다.
        baseHeight = h;
      }
      setIsKeyboardOpen(baseHeight - h >= KEYBOARD_MIN_HEIGHT_PX);
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    vv?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      vv?.removeEventListener('resize', update);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // ---- 매월 1일 자동 JSON 덮어쓰기 백업 ----
  const [autoBackup, setAutoBackup] = useState<AutoBackupState>(() => loadAutoBackupState());
  const autoBackupTryRef = useRef('');
  const [foregroundTick, setForegroundTick] = useState(0);

  // 앱이 다시 포그라운드로 돌아올 때마다 자동 백업 조건을 다시 확인
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setForegroundTick((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // 로그인/초기 데이터 로드가 끝나고 실제 기록이 1건 이상일 때만 실행.
  // 성공 시에만 lastAutoBackupMonth 저장 + 은은한 토스트.
  const tryAutoBackup = useCallback(
    ({ resetAttempt = false }: { resetAttempt?: boolean } = {}) => {
      if (!store.dataReady) return false;
      const ym = currentSeoulMonth();
      const st = loadAutoBackupState();
      if (!st.enabled) return false;
      if (st.lastMonth === ym) return false;
      if (!nativeAutoBackupBridge()) return false;
      if (!hasBackupRecords(store.books)) return false;
      if (!resetAttempt && autoBackupTryRef.current === ym) return false;
      autoBackupTryRef.current = ym;
      const json = buildAutoBackupJson(store.books, store.aiLogs, store.settings);
      if (!writeAutoBackupNative(json)) return false;
      setAutoBackup(markAutoBackupDone(ym, new Date().toISOString()));
      showToast(`매월 1일 자동 백업 완료 · ${AUTO_BACKUP_PATH}`);
      return true;
    },
    [store.dataReady, store.books, store.aiLogs, store.settings, showToast]
  );

  useEffect(() => {
    tryAutoBackup();
  }, [tryAutoBackup, autoBackup.enabled, foregroundTick]);

  const handleToggleAutoBackup = useCallback(
    (enabled: boolean) => {
      const nextEnabled = Boolean(enabled);
      saveAutoBackupEnabled(nextEnabled);
      setAutoBackup((prev) => ({ ...prev, enabled: nextEnabled }));
      if (!nextEnabled) {
        showToast('매월 1일 자동 백업을 껐어요');
        return;
      }
      autoBackupTryRef.current = '';
      if (tryAutoBackup({ resetAttempt: true })) return;
      const st = loadAutoBackupState();
      if (st.lastMonth === currentSeoulMonth()) {
        showToast('매월 1일 자동 백업을 켰어요 · 이번 달 자동 백업은 이미 끝났어요');
      } else if (!nativeAutoBackupBridge()) {
        showToast('매월 1일 자동 백업을 켰어요 · Android 앱에서 자동 저장돼요');
      } else if (!hasBackupRecords(store.books)) {
        showToast('매월 1일 자동 백업을 켰어요 · 기록이 생기면 이번 달 첫 실행 때 백업해요');
      } else if (!store.dataReady) {
        showToast('매월 1일 자동 백업을 켰어요 · 데이터를 불러오면 자동으로 백업해요');
      } else {
        showToast('자동 백업을 저장하지 못했어요 · 저장 공간을 확인해 주세요');
      }
    },
    [tryAutoBackup, store.books, store.dataReady, showToast]
  );

  // 수동 1탭: 지금 바로 JSON 덮어쓰기 백업 (브라우저/구 APK는 일반 다운로드 폴백)
  const handleManualOverwriteBackup = useCallback(() => {
    if (!hasBackupRecords(store.books)) {
      showToast('백업할 기록이 없어요');
      return;
    }
    const json = buildAutoBackupJson(store.books, store.aiLogs, store.settings);
    if (nativeAutoBackupBridge()) {
      if (writeAutoBackupNative(json)) {
        showToast(`JSON 덮어쓰기 백업 완료 · ${AUTO_BACKUP_PATH}`);
      } else {
        showToast('백업 파일을 저장하지 못했어요 · 저장 공간을 확인해 주세요');
      }
      return;
    }
    downloadAutoBackupInBrowser(AUTO_BACKUP_FILE, json);
    showToast(`백업 파일 다운로드됨: ${AUTO_BACKUP_FILE}`);
  }, [store.books, store.aiLogs, store.settings, showToast]);

  // ---- History-backed navigation (Android back gesture / browser back) ----
  // Priority when swiping back: top-most modal/sheet -> workspace sub view ->
  // read-only -> edit mode -> book detail -> previous main tab -> exit.
  const clearBookTokens = () => {
    tokensRef.current.book = undefined;
    tokensRef.current.bookMode = undefined;
  };

  const closeBook = () => {
    // PC 3단: 3열 상세를 닫은 상태(빈 상태)를 그 탭의 선택으로 기억해, 탭을 돌아와도 멋대로 다시 열지 않는다.
    if (isDesktop) desktopSelectionByTabRef.current[activeTabRef.current] = null;
    const token = tokensRef.current.book;
    clearBookTokens();
    setSelectedBookId(null);
    setBookViewMode('edit');
    if (token) nav.closeLayer(token);
  };

  const attachBookLayer = (bookId: string, mode: 'edit' | 'readonly', replaceTop: boolean) => {
    if (tokensRef.current.book) return;
    // 보관함에서 작품 상세를 열기 직전의 스크롤 위치를 기억한다(뒤로가기 복귀 시 복원).
    if (activeTabRef.current === 'archive') recordArchiveScroll(true);
    const token = nav.nextToken('book');
    tokensRef.current.book = token;
    tokensRef.current.bookMode = undefined;
    const onBack = () => {
      clearBookTokens();
      setSelectedBookId(null);
      setBookViewMode('edit');
    };
    if (replaceTop && nav.size() > 0) {
      nav.replaceTop(token, onBack);
    } else {
      nav.pushLayer(token, onBack);
    }
    setSelectedBookId(bookId);
    setBookViewMode(mode);
  };

  const pushBookLayer = (bookId: string, mode: 'edit' | 'readonly') => {
    attachBookLayer(bookId, mode, false);
  };

  // Layers inside the current tab (calendar list view / filter panel) sit above
  // the active tab entry. They must be popped before a book or another tab is
  // opened, because the tab content unmounts and would orphan those entries.
  const tabBaseIndex = () => {
    const currentTabToken = tokensRef.current.tab;
    return currentTabToken && nav.has(currentTabToken) ? nav.indexOf(currentTabToken) : -1;
  };

  const closeTabSubviewsThen = (fn: () => void) => {
    const baseIndex = tabBaseIndex();
    const layersAbove = nav.size() - (baseIndex + 1);
    if (layersAbove <= 0) {
      fn();
      return;
    }
    nav.closeAbove(baseIndex, fn);
  };

  const openBook = (bookId: string, mode: 'edit' | 'readonly' = 'edit') => {
    if (tokensRef.current.book) return;
    closeTabSubviewsThen(() => pushBookLayer(bookId, mode));
  };

  const enterBookEdit = () => {
    if (bookViewMode !== 'readonly') return;
    if (!tokensRef.current.book) {
      setBookViewMode('edit');
      return;
    }
    const token = nav.nextToken('bookMode');
    tokensRef.current.bookMode = token;
    nav.pushLayer(token, () => {
      tokensRef.current.bookMode = undefined;
      setBookViewMode('readonly');
    });
    setBookViewMode('edit');
  };

  const openSettings = () => {
    if (tokensRef.current.settings) {
      setSettingsOpen(true);
      return;
    }
    const token = nav.nextToken('settings');
    tokensRef.current.settings = token;
    nav.pushLayer(token, () => {
      tokensRef.current.settings = undefined;
      setSettingsOpen(false);
    });
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    const token = tokensRef.current.settings;
    tokensRef.current.settings = undefined;
    setSettingsOpen(false);
    if (token) nav.closeLayer(token);
  };

  const openSettingsFromAddBook = () => {
    // AddBookSheet resets its form, then hands the layer over to Settings.
    const addToken = tokensRef.current.addBook;
    tokensRef.current.addBook = undefined;
    setAddBookOpen(false);
    if (tokensRef.current.settings) {
      setSettingsOpen(true);
      return;
    }
    const token = nav.nextToken('settings');
    tokensRef.current.settings = token;
    const onBack = () => {
      tokensRef.current.settings = undefined;
      setSettingsOpen(false);
    };
    if (addToken) {
      nav.replaceTop(token, onBack);
    } else {
      nav.pushLayer(token, onBack);
    }
    setSettingsOpen(true);
  };

  const openSearch = () => {
    if (tokensRef.current.search) {
      setSearchOpen(true);
      return;
    }
    const token = nav.nextToken('search');
    tokensRef.current.search = token;
    nav.pushLayer(token, () => {
      tokensRef.current.search = undefined;
      setSearchOpen(false);
    });
    setSearchOpen(true);
  };

  const closeSearch = () => {
    const token = tokensRef.current.search;
    tokensRef.current.search = undefined;
    setSearchOpen(false);
    if (token) nav.closeLayer(token);
  };

  const openAddBook = () => {
    if (tokensRef.current.addBook) {
      setAddBookOpen(true);
      return;
    }
    const token = nav.nextToken('addBook');
    tokensRef.current.addBook = token;
    nav.pushLayer(token, () => {
      tokensRef.current.addBook = undefined;
      setAddBookOpen(false);
    });
    setAddBookOpen(true);
  };

  const closeAddBook = () => {
    const token = tokensRef.current.addBook;
    tokensRef.current.addBook = undefined;
    setAddBookOpen(false);
    if (token) nav.closeLayer(token);
  };

  const handleAddBook = (book: ReadingBook) => {
    store.addBook(book);
    const addToken = tokensRef.current.addBook;
    tokensRef.current.addBook = undefined;
    setAddBookOpen(false);
    if (isDesktop) {
      // PC 3단: 새 작품을 3열 상세에 바로 띄운다(목록·히스토리 레이어는 그대로).
      desktopSelectionByTabRef.current[activeTabRef.current] = { id: book.id, mode: 'edit' };
      setSelectedBookId(book.id);
      setBookViewMode('edit');
      return;
    }
    // Hand the Add Book history entry over to the new book workspace.
    attachBookLayer(book.id, 'edit', Boolean(addToken));
  };

  const handleSearchSelectBook = (book: ReadingBook) => {
    const searchToken = tokensRef.current.search;
    tokensRef.current.search = undefined;
    setSearchOpen(false);
    const mode: 'edit' | 'readonly' = book.status === 'in_progress' ? 'edit' : 'readonly';
    if (isDesktop) {
      desktopSelectionByTabRef.current[activeTabRef.current] = { id: book.id, mode };
      setSelectedBookId(book.id);
      setBookViewMode(mode);
      return;
    }
    if (tokensRef.current.book) return;
    const baseIndex = tabBaseIndex();
    const subviewCount = searchToken ? nav.size() - (baseIndex + 1) - 1 : 0;
    if (searchToken && subviewCount <= 0) {
      // Reuse the search history entry so back returns straight to the book list
      // instead of reopening the search sheet.
      attachBookLayer(book.id, mode, true);
      return;
    }
    if (searchToken) {
      // Calendar sub views sit below the search entry: pop them together first.
      nav.closeAbove(baseIndex, () => pushBookLayer(book.id, mode));
      return;
    }
    pushBookLayer(book.id, mode);
  };

  const performTabSwitch = (tab: MainTab) => {
    if (tab === 'watcha' && hasNativeWatcha()) {
      // 새 APK: 탭 전환(히스토리 push) 대신 최상위 네이티브 오버레이만 연다.
      openNativeWatchaOverlay();
      return;
    }
    const prev = activeTabRef.current;
    if (tab === prev) return;
    const prevToken = tokensRef.current.tab;
    const token = nav.nextToken('tab');
    tokensRef.current.tab = token;
    nav.pushLayer(token, () => {
      tokensRef.current.tab = prevToken;
      setActiveTab(prev);
    });
    setActiveTab(tab);
  };

  const handleTabSelect = (tab: MainTab) => {
    // 보관함을 떠나기 직전의 스크롤 위치를 기억한다(다른 탭 갔다가 돌아올 때 복원).
    if (activeTabRef.current === 'archive' && tab !== 'archive' && !tokensRef.current.book) {
      recordArchiveScroll(true);
    }
    if (tab === 'watcha' && hasNativeWatcha()) {
      // 새 APK: 하단 왓챠피디아 탭을 누르면 최상위 네이티브 WebView 오버레이를 바로 연다.
      // activeTab·히스토리·스크롤을 바꾸지 않으므로, 오버레이를 닫는 순간(← 미디어로그·뒤로가기)
      // 중간 안내 카드 없이 직전에 보던 미디어로그 탭(스크롤·하위 화면 상태 포함)이 그대로 보인다.
      openNativeWatchaOverlay();
      return;
    }
    if (tab === activeTabRef.current) {
      if (tab === 'calendar') setCalendarTodaySignal((n) => n + 1);
      // 같은 왓챠피디아 탭을 다시 누르면 작품 바로가기 주소를 지우고 홈을 보여준다.
      if (tab === 'watcha') setWatchaDeepLinkUrl(null);
      return;
    }
    // 왓챠피디아 탭을 떠나면 작품 바로가기 주소는 지운다(다음에 탭으로 들어오면 홈부터).
    if (activeTabRef.current === 'watcha') setWatchaDeepLinkUrl(null);
    if (tab === 'watcha') {
      // 왓챠피디아 탭은 뷰포트 높이 셸(h-dvh)로 전환되므로 스크롤을 맨 위로 되돌린다.
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
    closeTabSubviewsThen(() => performTabSwitch(tab));
  };

  const selectedBook = useMemo(
    () => (selectedBookId ? store.books.find((b) => b.id === selectedBookId) || null : null),
    [store.books, selectedBookId]
  );

  // 보관함에서 연 작품 상세는 항상 맨 위부터 보여준다(보관함을 깊이 스크롤한 위치에서 열어도
  // 상세가 중간·하단부터 보이지 않도록). 적용 범위는 보관함에서 연 경우로 한정한다.
  const archiveDetailOpen = activeTab === 'archive' && Boolean(selectedBook);
  useLayoutEffect(() => {
    if (archiveDetailOpen) window.scrollTo(0, 0);
  }, [archiveDetailOpen, selectedBookId]);

  // ---- 보관함 스크롤 기억·복원 ----
  // 보관함이 화면에 보이는 동안에만 현재 스크롤 위치를 기록한다.
  const archiveVisible = activeTab === 'archive' && !selectedBook;
  useEffect(() => {
    if (!archiveVisible) return undefined;
    const onScroll = () => recordArchiveScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [archiveVisible, recordArchiveScroll]);

  // 보관함으로 돌아온(상세 닫기·탭 복귀·앱 재진입) 직후 기억한 스크롤 위치로 되돌린다.
  // 목록 높이가 잠시 부족해도(렌더 직후) 도달할 때까지 잠깐 재시도하고, 사용자가 스크롤을
  // 시작하면 즉시 양보한다.
  useLayoutEffect(() => {
    if (!archiveVisible) return undefined;
    const target = archiveScrollRef.current;
    if (target <= 1) return undefined;
    let cancelled = false;
    let raf = 0;
    const deadline = performance.now() + 1500;
    archiveRestoringRef.current = true;
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      archiveRestoringRef.current = false;
      window.removeEventListener('touchstart', onUserIntent);
      window.removeEventListener('wheel', onUserIntent);
      window.removeEventListener('keydown', onUserIntent);
      if (!cancelled) {
        archiveScrollRef.current = Math.max(0, Math.round(window.scrollY));
        saveArchiveScroll(archiveScrollRef.current);
      }
    };
    const onUserIntent = () => {
      cancelled = true;
      finish();
    };
    const step = () => {
      raf = 0;
      if (cancelled) return;
      window.scrollTo(0, target);
      if (Math.abs(window.scrollY - target) <= 2 || performance.now() > deadline) {
        finish();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    window.addEventListener('touchstart', onUserIntent, { passive: true });
    window.addEventListener('wheel', onUserIntent, { passive: true });
    window.addEventListener('keydown', onUserIntent);
    step();
    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('touchstart', onUserIntent);
      window.removeEventListener('wheel', onUserIntent);
      window.removeEventListener('keydown', onUserIntent);
      archiveRestoringRef.current = false;
    };
  }, [archiveVisible]);

  // PC 3단: 3열에서 다른 작품을 열면(또는 탭을 옮기면) 상세도 맨 위부터 보여 준다.
  const desktopDetailPaneRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isDesktop) return;
    if (desktopDetailPaneRef.current) desktopDetailPaneRef.current.scrollTop = 0;
  }, [isDesktop, activeTab, selectedBookId]);

  const selectedBookAiLogs = useMemo(
    () =>
      selectedBookId ? store.aiLogs.filter((l) => l.bookId === selectedBookId) : [],
    [store.aiLogs, selectedBookId]
  );

  // ---- PC 3단 패널: 목록(2열)·상세(3열) 연결 ----
  // 3열은 별도 팝업/화면 전환 없이 인라인이므로, 목록에서 작품을 누르면 선택 상태만 바꾼다.
  // (모바일의 히스토리 레이어·전체 화면 전환은 그대로 두어 회귀가 없다)
  // 탭(메뉴)별로 마지막에 보던 작품을 기억해, 탭을 옴길 때 그 탭의 목록·상세가 서로 맞도록 한다.
  const desktopSelectionByTabRef = useRef<Record<string, { id: string; mode: 'edit' | 'readonly' } | null>>({});
  const selectBookOnDesktop = useCallback((bookId: string, mode: 'edit' | 'readonly') => {
    desktopSelectionByTabRef.current[activeTabRef.current] = { id: bookId, mode };
    setSelectedBookId(bookId);
    setBookViewMode(mode);
  }, []);

  // 각 탭(2열)이 지금 목록에 보여 주는 작품 id를 알려 주면, 그 탭에 기억된 선택을 복원하거나
  // 아직 선택이 없으면 목록의 첫 작품을 자동 선택한다.
  const desktopVisibleIdsRef = useRef<string[]>([]);
  const reportDesktopVisibleIds = useCallback((ids: string[]) => {
    desktopVisibleIdsRef.current = ids;
  }, []);
  const selectedBookIdRef = useRef<string | null>(null);
  selectedBookIdRef.current = selectedBookId;
  useEffect(() => {
    if (!isDesktop) return;
    if (activeTab === 'watcha') return;
    const saved = desktopSelectionByTabRef.current[activeTab];
    if (saved && store.books.some((b) => b.id === saved.id)) {
      if (selectedBookIdRef.current !== saved.id) {
        setSelectedBookId(saved.id);
        setBookViewMode(saved.mode);
      }
      return;
    }
    // 이 탭에서 사용자가 상세를 닫아 둔 상태면 다시 자동 선택하지 않는다.
    if (saved === null) return;
    const ids = desktopVisibleIdsRef.current;
    if (ids.length === 0) return;
    const mode: 'edit' | 'readonly' = activeTab === 'archive' ? 'readonly' : 'edit';
    desktopSelectionByTabRef.current[activeTab] = { id: ids[0], mode };
    setSelectedBookId(ids[0]);
    setBookViewMode(mode);
  }, [isDesktop, activeTab, store.books]);

  const handleResumeWithToast = (bookId: string) => {
    const target = store.books.find((b) => b.id === bookId);
    store.resumeBook(bookId);
    if (target) {
      const labels = getMediaActionLabels(getMediaType(target));
      showToast(`《${target.title}》 ${labels.resumeAction}를 시작했어요!`);
    } else {
      showToast('감상중으로 복귀했어요!');
    }
  };

  // 작품 상세의 '왓챠피디아' 칩: 왓챠피디아 탭으로 그 작품(또는 제목 검색) 페이지를 바로 연다.
  const handleOpenWatchaFromDetail = useCallback(
    (url: string) => {
      if (hasNativeWatcha()) {
        // 새 APK: 최상위 네이티브 왓챠피디아 오버레이로 그 주소를 연다.
        // 오버레이를 닫으면 보던 작품 상세가 그대로 드러난다(탭·히스토리·스크롤 유지).
        if (!openNativeWatchaOverlay(url)) showToast('왓챠피디아를 열지 못했어요');
        return;
      }
      if (isDesktop) {
        // PC 3단: 왓챠피디아 탭(남은 폭 전체)으로 전환하되, 작품 선택은 그대로 둔다.
        setWatchaDeepLinkUrl(url);
        setActiveTab('watcha');
        return;
      }
      // 웹·구 APK: 하단 왓챠피디아 탭으로 전환하면서 iframe에 그 주소를 바로 띄운다.
      // 작품 상세(book 레이어)를 왓챠피디아 탭 레이어로 바꿔 두어, 뒤로가기 한 번으로
      // 보관함 목록(필터·스크롤 유지)으로 돌아온다.
      const previousTab = activeTabRef.current;
      const previousTabToken = tokensRef.current.tab;
      const bookToken = tokensRef.current.book;
      const token = nav.nextToken('tab');
      if (bookToken) {
        clearBookTokens();
        setSelectedBookId(null);
        setBookViewMode('edit');
      }
      tokensRef.current.tab = token;
      const onBack = () => {
        tokensRef.current.tab = previousTabToken;
        setWatchaDeepLinkUrl(null);
        setActiveTab(previousTab);
      };
      if (bookToken) {
        nav.replaceTop(token, onBack);
      } else {
        nav.pushLayer(token, onBack);
      }
      setWatchaDeepLinkUrl(url);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      setActiveTab('watcha');
    },
    [nav, showToast, isDesktop]
  );

  // 선택한 작품의 상세(읽기 전용 / 편집·AI 토론).
  // PC 3단에서는 3열 안에 인라인으로, 모바일에서는 기존처럼 전체 화면으로 같은 컴포넌트를 쓴다.
  const detailView = selectedBook ? (
    bookViewMode === 'readonly' ? (
      <BookReadOnlyView
        book={selectedBook}
        bookAiLogs={selectedBookAiLogs}
        onBack={closeBook}
        onEdit={enterBookEdit}
        onResumeBook={handleResumeWithToast}
        onToast={showToast}
        onOpenWatcha={handleOpenWatchaFromDetail}
        wide={isDesktop}
      />
    ) : (
      <BookWorkspace
        book={selectedBook}
        bookAiLogs={selectedBookAiLogs}
        settings={store.settings}
        onBack={closeBook}
        onUpdateBook={store.updateBook}
        onDeleteBook={store.deleteBook}
        onCompleteBook={store.completeBook}
        onDropBook={store.dropBook}
        onResumeBook={store.resumeBook}
        onSaveAiLog={store.saveAiLog}
        onDeleteAiLog={store.deleteAiLog}
        onOpenSettings={openSettings}
        onToast={showToast}
        wide={isDesktop}
      />
    )
  ) : null;

  return (
    <BackNavProvider controller={nav}>
    <div className="min-h-full bg-white dark:bg-[#0B0D10] text-zinc-900 dark:text-zinc-100">
      {isDesktop ? (
        /* ================= PC 3단 패널 (≥1024px) =================
           1열: 메뉴 사이드바 · 2열: 현재 메뉴의 목록(독립 스크롤) · 3열: 선택한 작품 상세(인라인·독립 스크롤) */
        <div
          data-testid="desktop-3pane"
          className="flex h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden bg-white dark:bg-[#0B0D10] text-zinc-900 dark:text-zinc-100"
        >
          {/* 1열: 메뉴 사이드바 */}
          <aside
            data-testid="desktop-sidebar"
            aria-label="메뉴"
            className="w-[216px] shrink-0 h-full min-h-0 flex flex-col border-r border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/80 dark:bg-[#0F1216]"
          >
            <div className="px-4 pt-5 pb-4 flex items-center gap-2.5">
              <img
                src="./icon-192.png"
                alt="미디어로그"
                className="w-9 h-9 rounded-2xl shadow-sm shrink-0 object-cover"
              />
              <h1 className="font-ridibatang text-[22px] font-normal tracking-tight leading-tight text-zinc-900 dark:text-white whitespace-nowrap">
                미디어로그
              </h1>
            </div>

            <div className="px-3 pb-3">
              <button
                type="button"
                onClick={openAddBook}
                data-testid="desktop-add-book"
                className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                기록 추가
              </button>
            </div>

            <nav aria-label="데스크톱 메뉴" className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3 py-1 space-y-1">
              {DESKTOP_NAV.map(({ tab, label, icon: Icon }) => {
                const isActive = activeTab === tab;
                const isWatcha = tab === 'watcha';
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleTabSelect(tab)}
                    aria-current={isActive ? 'page' : undefined}
                    data-testid={`desktop-nav-${tab}`}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-sm font-bold transition active:scale-[0.98] ${
                      isActive
                        ? isWatcha
                          ? 'bg-[#FF0558]/10 dark:bg-[#FF0558]/20 text-[#FF0558]'
                          : 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="px-3 py-3 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-1">
              <button
                type="button"
                onClick={openSearch}
                className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition"
              >
                <Search className="w-4 h-4 shrink-0" />
                작품 검색
              </button>
              <button
                type="button"
                onClick={() => store.updateSettings({ theme: isDark ? 'light' : 'dark' })}
                data-testid="desktop-theme-toggle"
                className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition"
              >
                {isDark ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
                {isDark ? '라이트 모드' : '다크 모드'}
              </button>
              <button
                type="button"
                onClick={openSettings}
                className="w-full px-3 py-2 rounded-xl flex items-center gap-2.5 text-[13px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition"
              >
                <Settings className="w-4 h-4 shrink-0" />
                설정
              </button>
            </div>
          </aside>

          {activeTab === 'watcha' ? (
            /* 왓챠피디아: 사이드바 옆 남은 폭 전체를 쓴다(외부 iframe 오버레이 기존 동작 유지) */
            <div
              data-testid="desktop-watcha-pane"
              className="flex-1 min-w-0 h-full min-h-0 flex flex-col overflow-hidden"
            >
              {!nativeWatcha && <WatchaTab url={watchaDeepLinkUrl} />}
            </div>
          ) : (
            <>
              {/* 2열: 현재 메뉴의 목록 (내부 독립 세로 스크롤) */}
              <section
                data-testid="desktop-list-pane"
                aria-label="목록"
                className="desktop-list-pane w-[clamp(360px,30vw,420px)] shrink-0 h-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-white dark:bg-[#0B0D10] border-r border-zinc-200/80 dark:border-zinc-800/80"
              >
                {activeTab === 'reading' && (
                  <ReadingTab
                    books={store.books}
                    aiLogs={store.aiLogs}
                    onSelectBook={(id) => selectBookOnDesktop(id, 'edit')}
                    onOpenAddBook={openAddBook}
                    selectedBookId={selectedBookId}
                    onVisibleBooksChange={reportDesktopVisibleIds}
                  />
                )}
                {activeTab === 'calendar' && (
                  <CalendarTab
                    books={store.books}
                    onSelectBook={(id) => selectBookOnDesktop(id, 'edit')}
                    jumpToTodaySignal={calendarTodaySignal}
                    selectedBookId={selectedBookId}
                    onVisibleBooksChange={reportDesktopVisibleIds}
                  />
                )}
                {activeTab === 'archive' && (
                  <ArchiveTab
                    books={store.books}
                    onSelectBook={(id) => selectBookOnDesktop(id, 'readonly')}
                    filters={archiveFilters}
                    onFiltersChange={setArchiveFilters}
                    selectedBookId={selectedBookId}
                    onVisibleBooksChange={reportDesktopVisibleIds}
                  />
                )}
              </section>

              {/* 3열: 선택한 작품의 상세(인라인 · 내부 독립 세로 스크롤) */}
              <section
                ref={desktopDetailPaneRef}
                data-testid="desktop-detail-pane"
                aria-label="상세"
                className="desktop-detail-pane flex-1 min-w-0 h-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain bg-white dark:bg-[#0B0D10]"
              >
                {detailView ?? (
                  <div
                    data-testid="desktop-detail-empty"
                    className="h-full flex flex-col items-center justify-center px-8 text-center"
                  >
                    <div className="w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 flex items-center justify-center mb-4">
                      <BookOpen className="w-7 h-7" />
                    </div>
                    <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                      작품을 선택하면 여기에 상세가 열려요
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                      왼쪽 목록에서 작품을 누르면 팝업 없이 이 영역에 바로 표시돼요.
                    </p>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      ) : selectedBook ? (
        detailView
      ) : (
        <div
          className={`max-w-lg mx-auto flex flex-col ${
            activeTab === 'watcha'
              ? 'h-screen supports-[height:100dvh]:h-[100dvh] overflow-hidden'
              : 'min-h-full'
          }`}
        >
          {/* Top App Bar */}
          <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#0B0D10]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
            <div className="px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="./icon-192.png"
                  alt="미디어로그"
                  className="w-9 h-9 rounded-2xl shadow-sm shrink-0 object-cover"
                />
                <div className="flex items-center min-w-0">
                  <h1 className="font-ridibatang text-[23px] font-normal tracking-tight leading-tight text-zinc-900 dark:text-white whitespace-nowrap">
                    미디어로그
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={openSearch}
                  aria-label="작품 검색"
                  className="p-2 rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition shrink-0"
                >
                  <Search className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={openSettings}
                  aria-label="설정"
                  className="p-2 rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition shrink-0"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Main Tab Content */}
          <main
            className={
              activeTab === 'watcha'
                ? `flex-1 min-h-0 flex flex-col ${isInputFocused || isKeyboardOpen ? 'pb-0' : 'pb-tabbar'}`
                : 'flex-1'
            }
          >
            {activeTab === 'reading' && (
              <ReadingTab
                books={store.books}
                aiLogs={store.aiLogs}
                onSelectBook={openBook}
                onOpenAddBook={openAddBook}
              />
            )}
            {activeTab === 'calendar' && (
              <CalendarTab
                books={store.books}
                onSelectBook={openBook}
                jumpToTodaySignal={calendarTodaySignal}
              />
            )}
            {activeTab === 'archive' && (
              <ArchiveTab
                books={store.books}
                onSelectBook={(id) => openBook(id, 'readonly')}
                filters={archiveFilters}
                onFiltersChange={setArchiveFilters}
              />
            )}
            {activeTab === 'watcha' && !nativeWatcha && <WatchaTab url={watchaDeepLinkUrl} />}
          </main>

          {/* Bottom 4-Tab Navigation (hidden automatically when typing / keyboard is open) */}
          {!isInputFocused && !(activeTab === 'watcha' && isKeyboardOpen) && (
            <nav
              aria-label="하단 탭"
              className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0F1216]/95 backdrop-blur-lg border-t border-zinc-200/80 dark:border-zinc-800/90 pb-safe"
            >
              <div className="max-w-lg mx-auto grid grid-cols-4 h-16 px-1.5">
                {(
                  [
                    ['reading', '감상중', BookOpen],
                    ['calendar', '캘린더', CalendarDays],
                    ['archive', '보관함', Archive],
                    ['watcha', '왓챠피디아', Clapperboard],
                  ] as Array<[MainTab, string, typeof BookOpen]>
                ).map(([tab, label, Icon]) => {
                  const isActive = activeTab === tab;
                  const isWatcha = tab === 'watcha';
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => handleTabSelect(tab)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
                        isActive
                          ? isWatcha
                            ? 'text-[#FF0558]'
                            : 'text-zinc-900 dark:text-white'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      <div
                        className={`px-3.5 py-1 rounded-full transition ${
                          isActive
                            ? isWatcha
                              ? 'bg-[#FF0558]/10 dark:bg-[#FF0558]/20'
                              : 'bg-zinc-100 dark:bg-zinc-800'
                            : ''
                        }`}
                      >
                        <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                      </div>
                      <span
                        className={`text-[11px] leading-none whitespace-nowrap ${
                          isActive ? 'font-extrabold' : 'font-medium'
                        }`}
                      >
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
        </div>
      )}

      {/* Add Book BottomSheet */}
      <AddBookSheet
        open={addBookOpen}
        onClose={closeAddBook}
        settings={store.settings}
        onAddBook={handleAddBook}
        onOpenSettings={openSettingsFromAddBook}
        onToast={showToast}
      />

      {/* Global Full-Text Search Sheet */}
      <SearchSheet
        open={searchOpen}
        books={store.books}
        aiLogs={store.aiLogs}
        onClose={closeSearch}
        onSelectBook={handleSearchSelectBook}
      />

      {/* Settings BottomSheet */}
      <SettingsSheet
        open={settingsOpen}
        onClose={closeSettings}
        user={store.user}
        syncStatus={store.syncStatus}
        syncError={store.syncError}
        settings={store.settings}
        books={store.books}
        aiLogs={store.aiLogs}
        onUpdateSettings={store.updateSettings}
        onRestoreBackup={store.restoreBackup}
        onApplyBookitImport={store.applyBookitImport}
        onApplyWatchaImport={store.applyWatchaImport}
        onApplyBookPatches={store.applyBookPatches}
        onForceSync={store.forceSyncCloud}
        onToast={showToast}
        autoBackup={autoBackup}
        onToggleAutoBackup={handleToggleAutoBackup}
        onManualOverwriteBackup={handleManualOverwriteBackup}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.2rem+var(--sab))] z-50 w-[calc(100%-2rem)] max-w-sm pointer-events-none animate-fade-in"
          data-testid="app-toast"
          role="status"
          aria-live="polite"
        >
          <div className="px-4 py-3 rounded-2xl bg-stone-900/95 dark:bg-zinc-100/95 text-white dark:text-zinc-900 text-xs font-semibold text-center shadow-xl">
            {toast}
          </div>
        </div>
      )}
    </div>
    </BackNavProvider>
  );
}

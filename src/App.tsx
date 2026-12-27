import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  CalendarDays,
  Cloud,
  CloudOff,
  Loader2,
  Search,
  Settings,
} from 'lucide-react';
import { MainTab, ReadingBook } from './types/reading';
import { useReadingStore } from './hooks/useReadingStore';
import { useTheme } from './hooks/useTheme';
import { ReadingTab } from './components/reading/ReadingTab';
import { CalendarTab } from './components/calendar/CalendarTab';
import { ArchiveTab } from './components/archive/ArchiveTab';
import { AddBookSheet } from './components/reading/AddBookSheet';
import { BookWorkspace } from './components/workspace/BookWorkspace';
import { BookReadOnlyView } from './components/workspace/BookReadOnlyView';
import { SettingsSheet } from './components/settings/SettingsSheet';
import { SearchSheet } from './components/common/SearchSheet';

export default function App() {
  const store = useReadingStore();
  useTheme(store.settings.theme, store.settings.fontSize || 'normal');

  const [activeTab, setActiveTab] = useState<MainTab>('reading');
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [bookViewMode, setBookViewMode] = useState<'edit' | 'readonly'>('edit');
  const [addBookOpen, setAddBookOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toast, setToast] = useState<string>('');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [calendarTodaySignal, setCalendarTodaySignal] = useState(0);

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
      if (isTextField(e.target)) {
        setIsInputFocused(true);
      }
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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Support Android back gesture / browser back button cleanly when inside a book workspace
  const openBook = useCallback((bookId: string, mode: 'edit' | 'readonly' = 'edit') => {
    setSelectedBookId(bookId);
    setBookViewMode(mode);
    try {
      window.history.pushState({ bookId, mode }, '');
    } catch {
      // Ignore history errors
    }
  }, []);

  const closeBook = useCallback(() => {
    setSelectedBookId(null);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      if (selectedBookId) {
        setSelectedBookId(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [selectedBookId]);

  const selectedBook = useMemo(
    () => (selectedBookId ? store.books.find((b) => b.id === selectedBookId) || null : null),
    [store.books, selectedBookId]
  );

  const selectedBookAiLogs = useMemo(
    () =>
      selectedBookId ? store.aiLogs.filter((l) => l.bookId === selectedBookId) : [],
    [store.aiLogs, selectedBookId]
  );

  const handleResumeWithToast = (bookId: string) => {
    const target = store.books.find((b) => b.id === bookId);
    store.resumeBook(bookId);
    showToast(
      target
        ? `《${target.title}》 다시 읽기를 시작했어요!`
        : '독서중으로 복귀했어요!'
    );
  };

  const handleSearchSelectBook = useCallback(
    (book: ReadingBook) => {
      setSearchOpen(false);
      openBook(book.id, book.status === 'reading' ? 'edit' : 'readonly');
    },
    [openBook]
  );

  return (
    <div className="min-h-full bg-white dark:bg-[#0B0D10] text-zinc-900 dark:text-zinc-100">
      {selectedBook ? (
        bookViewMode === 'readonly' ? (
          <BookReadOnlyView
            book={selectedBook}
            bookAiLogs={selectedBookAiLogs}
            onBack={closeBook}
            onEdit={() => setBookViewMode('edit')}
            onResumeBook={handleResumeWithToast}
            onToast={showToast}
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
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )
      ) : (
        <div className="max-w-lg mx-auto min-h-full flex flex-col">
          {/* Top App Bar */}
          <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#0B0D10]/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80">
            <div className="px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 flex items-center justify-center shadow-sm shrink-0">
                  <BookOpen className="w-[18px] h-[18px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <h1 className="font-ridibatang text-[23px] font-normal tracking-tight leading-tight text-zinc-900 dark:text-white whitespace-nowrap">
                    독서로그
                  </h1>
                  <span className="text-[9px] tracking-[0.18em] uppercase text-zinc-400 dark:text-zinc-500 font-semibold leading-none whitespace-nowrap">
                    ReadingLog
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 border transition whitespace-nowrap shrink-0 ${
                    store.user
                      ? 'bg-zinc-100 dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                      : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {store.syncStatus === 'syncing' ? (
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  ) : store.user ? (
                    <Cloud className="w-3 h-3 shrink-0" />
                  ) : (
                    <CloudOff className="w-3 h-3 shrink-0" />
                  )}
                  <span className="whitespace-nowrap">{store.user ? '동기화' : '로컬'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  aria-label="책 검색"
                  className="p-2 rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition shrink-0"
                >
                  <Search className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="설정"
                  className="p-2 rounded-full text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition shrink-0"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Main Tab Content */}
          <main className="flex-1">
            {activeTab === 'reading' && (
              <ReadingTab
                books={store.books}
                aiLogs={store.aiLogs}
                onSelectBook={openBook}
                onOpenAddBook={() => setAddBookOpen(true)}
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
              />
            )}
          </main>

          {/* Bottom 3-Tab Navigation (hidden automatically when typing / keyboard is open) */}
          {!isInputFocused && (
            <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#0F1216]/95 backdrop-blur-lg border-t border-zinc-200/80 dark:border-zinc-800/90 pb-safe">
              <div className="max-w-lg mx-auto grid grid-cols-3 h-16 px-2">
                {(
                  [
                    ['reading', '독서중', BookOpen],
                    ['calendar', '캘린더', CalendarDays],
                    ['archive', '보관함', Archive],
                  ] as Array<[MainTab, string, typeof BookOpen]>
                ).map(([tab, label, Icon]) => {
                  const isActive = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        if (tab === 'calendar' && activeTab === 'calendar') {
                          setCalendarTodaySignal((n) => n + 1);
                        } else {
                          setActiveTab(tab);
                        }
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-2xl transition active:scale-95 ${
                        isActive
                          ? 'text-zinc-900 dark:text-white'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      <div
                        className={`px-4 py-1 rounded-full transition ${
                          isActive ? 'bg-zinc-100 dark:bg-zinc-800' : ''
                        }`}
                      >
                        <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                      </div>
                      <span className={`text-[11px] ${isActive ? 'font-extrabold' : 'font-medium'}`}>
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
        onClose={() => setAddBookOpen(false)}
        settings={store.settings}
        onAddBook={(book) => {
          store.addBook(book);
          openBook(book.id);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToast={showToast}
      />

      {/* Global Full-Text Search Sheet */}
      <SearchSheet
        open={searchOpen}
        books={store.books}
        aiLogs={store.aiLogs}
        onClose={() => setSearchOpen(false)}
        onSelectBook={handleSearchSelectBook}
      />

      {/* Settings BottomSheet */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        user={store.user}
        syncStatus={store.syncStatus}
        syncError={store.syncError}
        settings={store.settings}
        books={store.books}
        aiLogs={store.aiLogs}
        onUpdateSettings={store.updateSettings}
        onRestoreBackup={store.restoreBackup}
        onForceSync={store.forceSyncCloud}
        onToast={showToast}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.2rem+var(--sab))] z-50 w-[calc(100%-2rem)] max-w-sm pointer-events-none animate-fade-in">
          <div className="px-4 py-3 rounded-2xl bg-stone-900/95 dark:bg-zinc-100/95 text-white dark:text-zinc-900 text-xs font-semibold text-center shadow-xl">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  DEFAULT_SETTINGS,
  ReadingAiLog,
  ReadingBackupPayload,
  ReadingBook,
  ReadingSettings,
} from '../types/reading';
import {
  deleteAiLogCloud,
  deleteBookCloud,
  saveReadingSettingsCloud,
  subscribeAuth,
  subscribeReadingAiLogs,
  subscribeReadingBooks,
  subscribeReadingSettings,
  syncAllReadingDataCloud,
  upsertAiLogCloud,
  upsertBookCloud,
  upsertBooksCloud,
} from '../services/firebase';
import { normalizeBook, todayDateKey } from '../utils/readingUtils';

const LS_BOOKS = 'readinglog_books_v1';
const LS_AI_LOGS = 'readinglog_ai_logs_v1';
const LS_SETTINGS = 'readinglog_settings_v1';

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export type SyncStatus = 'offline' | 'syncing' | 'synced' | 'error';

export function useReadingStore() {
  const [books, setBooks] = useState<ReadingBook[]>(() =>
    readLocal<ReadingBook[]>(LS_BOOKS, []).map((b) => normalizeBook(b))
  );
  const [aiLogs, setAiLogs] = useState<ReadingAiLog[]>(() =>
    readLocal<ReadingAiLog[]>(LS_AI_LOGS, [])
  );
  const [settings, setSettings] = useState<ReadingSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readLocal<Partial<ReadingSettings>>(LS_SETTINGS, {}),
  }));

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('offline');
  const [syncError, setSyncError] = useState<string>('');

  // 초기 데이터 로드 완료 판정(매월 1일 자동 백업 가드용)
  const [cloudInitialLoaded, setCloudInitialLoaded] = useState(false);
  const [authFallback, setAuthFallback] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setAuthFallback(true), 4000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (authReady && !user) setCloudInitialLoaded(true);
  }, [authReady, user]);

  const booksRef = useRef(books);
  booksRef.current = books;
  const aiLogsRef = useRef(aiLogs);
  aiLogsRef.current = aiLogs;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const initialUploadDoneUidRef = useRef<string | null>(null);

  // Persist locally on every change
  useEffect(() => {
    writeLocal(LS_BOOKS, books);
  }, [books]);

  useEffect(() => {
    writeLocal(LS_AI_LOGS, aiLogs);
  }, [aiLogs]);

  useEffect(() => {
    writeLocal(LS_SETTINGS, settings);
  }, [settings]);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setSyncStatus('offline');
        setSyncError('');
        initialUploadDoneUidRef.current = null;
        setCloudInitialLoaded(true);
      } else {
        setCloudInitialLoaded(false);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to Firestore collections when signed in
  useEffect(() => {
    if (!user) return undefined;
    const uid = user.uid;
    setSyncStatus('syncing');
    setSyncError('');

    let booksLoaded = false;
    let logsLoaded = false;
    let alive = true;
    // 클라우드 첫 스냅샷이 늦거나 실패해도 로컬 데이터로 자동 백업을 진행할 수 있게 하는 안전장치
    const cloudFallback = window.setTimeout(() => {
      if (alive) setCloudInitialLoaded(true);
    }, 6000);

    const handleErr = (err: Error) => {
      setSyncStatus('error');
      setSyncError(err.message || '동기화 오류');
      setCloudInitialLoaded(true);
    };

    const unsubBooks = subscribeReadingBooks(
      uid,
      (cloudBooks, pending) => {
        if (!booksLoaded) {
          booksLoaded = true;
          // On initial load: merge any local-only books up to cloud
          const cloudMap = new Map(cloudBooks.map((b) => [b.id, b]));
          const localOnly = booksRef.current.filter((lb) => !cloudMap.has(lb.id));
          if (localOnly.length > 0 && initialUploadDoneUidRef.current !== uid) {
            localOnly.forEach((b) => {
              upsertBookCloud(uid, b).catch(console.warn);
            });
          }
          const mergedMap = new Map<string, ReadingBook>();
          for (const b of booksRef.current) mergedMap.set(b.id, b);
          for (const cb of cloudBooks) {
            const existing = mergedMap.get(cb.id);
            if (!existing || (cb.updatedAt || 0) >= (existing.updatedAt || 0)) {
              mergedMap.set(cb.id, cb);
            }
          }
          // After initial merge, trust cloud deletions on subsequent snapshots
          const mergedList =
            cloudBooks.length > 0 || localOnly.length === 0
              ? Array.from(mergedMap.values())
              : booksRef.current;
          setBooks(mergedList);
          setCloudInitialLoaded(true);
        } else {
          setBooks(cloudBooks);
        }
        setSyncStatus(pending ? 'syncing' : 'synced');
      },
      handleErr
    );

    const unsubLogs = subscribeReadingAiLogs(
      uid,
      (cloudLogs, pending) => {
        if (!logsLoaded) {
          logsLoaded = true;
          const cloudMap = new Map(cloudLogs.map((l) => [l.id, l]));
          const localOnly = aiLogsRef.current.filter((ll) => !cloudMap.has(ll.id));
          if (localOnly.length > 0 && initialUploadDoneUidRef.current !== uid) {
            localOnly.forEach((l) => {
              upsertAiLogCloud(uid, l).catch(console.warn);
            });
          }
          const mergedMap = new Map<string, ReadingAiLog>();
          for (const l of aiLogsRef.current) mergedMap.set(l.id, l);
          for (const cl of cloudLogs) {
            const existing = mergedMap.get(cl.id);
            if (!existing || (cl.updatedAt || 0) >= (existing.updatedAt || 0)) {
              mergedMap.set(cl.id, cl);
            }
          }
          setAiLogs(Array.from(mergedMap.values()));
          initialUploadDoneUidRef.current = uid;
        } else {
          setAiLogs(cloudLogs);
        }
        if (!pending) setSyncStatus('synced');
      },
      handleErr
    );

    // Settings & API keys cloud sync (always synced to user's Firebase account)
    const unsubSettings = subscribeReadingSettings(
      uid,
      (cloudSettings) => {
        setSettings((prev) => {
          const cloudUpdated = Number(cloudSettings.updatedAt || 0);
          const localUpdated = Number(prev.updatedAt || 0);

          // If cloud has newer settings, adopt them; if local has API keys that cloud lacks, push up
          if (cloudUpdated >= localUpdated) {
            return {
              ...DEFAULT_SETTINGS,
              ...prev,
              ...cloudSettings,
              yes24ApiKey:
                cloudSettings.yes24ApiKey !== undefined
                  ? cloudSettings.yes24ApiKey
                  : prev.yes24ApiKey,
              geminiApiKey:
                cloudSettings.geminiApiKey !== undefined
                  ? cloudSettings.geminiApiKey
                  : prev.geminiApiKey,
              tmdbApiKey:
                cloudSettings.tmdbApiKey !== undefined
                  ? cloudSettings.tmdbApiKey
                  : prev.tmdbApiKey,
              updatedAt: cloudUpdated || prev.updatedAt,
            };
          } else {
            // Local is newer (e.g. entered keys before login) -> push to cloud
            saveReadingSettingsCloud(uid, prev).catch(console.warn);
            return prev;
          }
        });
      },
      handleErr
    );

    // If user already typed settings/API keys before logging in and cloud doc doesn't exist yet
    if (
      settingsRef.current.updatedAt > 0 &&
      (settingsRef.current.yes24ApiKey ||
        settingsRef.current.geminiApiKey ||
        settingsRef.current.tmdbApiKey)
    ) {
      saveReadingSettingsCloud(uid, settingsRef.current).catch(console.warn);
    }

    return () => {
      alive = false;
      window.clearTimeout(cloudFallback);
      unsubBooks();
      unsubLogs();
      unsubSettings();
    };
  }, [user]);

  const addBook = useCallback(
    (book: ReadingBook) => {
      const now = Date.now();
      const full: ReadingBook = { ...book, createdAt: book.createdAt || now, updatedAt: now };
      setBooks((prev) => [full, ...prev.filter((b) => b.id !== full.id)]);
      if (user) {
        setSyncStatus('syncing');
        upsertBookCloud(user.uid, full)
          .then(() => setSyncStatus('synced'))
          .catch((e) => {
            setSyncStatus('error');
            setSyncError(e.message);
          });
      }
    },
    [user]
  );

  const updateBook = useCallback(
    (bookId: string, updater: Partial<ReadingBook> | ((prev: ReadingBook) => ReadingBook)) => {
      const now = Date.now();
      let updatedBook: ReadingBook | null = null;
      setBooks((prev) =>
        prev.map((b) => {
          if (b.id !== bookId) return b;
          updatedBook =
            typeof updater === 'function'
              ? { ...updater(b), updatedAt: now }
              : { ...b, ...updater, updatedAt: now };
          return updatedBook;
        })
      );
      if (user && updatedBook) {
        setSyncStatus('syncing');
        upsertBookCloud(user.uid, updatedBook)
          .then(() => setSyncStatus('synced'))
          .catch((e) => {
            setSyncStatus('error');
            setSyncError(e.message);
          });
      }
    },
    [user]
  );

  const deleteBook = useCallback(
    (bookId: string) => {
      const relatedLogs = aiLogsRef.current.filter((l) => l.bookId === bookId);
      setBooks((prev) => prev.filter((b) => b.id !== bookId));
      setAiLogs((prev) => prev.filter((l) => l.bookId !== bookId));
      if (user) {
        deleteBookCloud(user.uid, bookId).catch(console.warn);
        relatedLogs.forEach((l) => deleteAiLogCloud(user.uid, l.id).catch(console.warn));
      }
    },
    [user]
  );

  const completeBook = useCallback(
    (bookId: string, endDate: string, rating: number) => {
      updateBook(bookId, {
        status: 'completed',
        endDate: endDate || todayDateKey(),
        rating,
        droppedDate: null,
      });
    },
    [updateBook]
  );

  const dropBook = useCallback(
    (
      bookId: string,
      payload: {
        droppedDate: string;
        droppedPoint: string;
        droppedReason: string;
        rating: number | null;
      }
    ) => {
      updateBook(bookId, {
        status: 'dropped',
        droppedDate: payload.droppedDate || todayDateKey(),
        droppedPoint: payload.droppedPoint.trim(),
        droppedReason: payload.droppedReason.trim(),
        rating: payload.rating,
        endDate: null,
      });
    },
    [updateBook]
  );

  const resumeBook = useCallback(
    (bookId: string) => {
      updateBook(bookId, (prev) => ({
        ...prev,
        status: 'in_progress',
        resumedCount: (prev.resumedCount || 0) + 1,
      }));
    },
    [updateBook]
  );

  const saveAiLog = useCallback(
    (log: ReadingAiLog) => {
      const now = Date.now();
      const full: ReadingAiLog = { ...log, createdAt: log.createdAt || now, updatedAt: now };
      setAiLogs((prev) => [full, ...prev.filter((l) => l.id !== full.id)]);
      if (user) {
        upsertAiLogCloud(user.uid, full).catch(console.warn);
      }
    },
    [user]
  );

  const deleteAiLog = useCallback(
    (logId: string) => {
      setAiLogs((prev) => prev.filter((l) => l.id !== logId));
      if (user) {
        deleteAiLogCloud(user.uid, logId).catch(console.warn);
      }
    },
    [user]
  );

  const updateSettings = useCallback(
    (patch: Partial<ReadingSettings>) => {
      const now = Date.now();
      const next: ReadingSettings = { ...settingsRef.current, ...patch, updatedAt: now };
      setSettings(next);
      if (user) {
        setSyncStatus('syncing');
        saveReadingSettingsCloud(user.uid, next)
          .then(() => setSyncStatus('synced'))
          .catch((e) => {
            setSyncStatus('error');
            setSyncError(e.message);
          });
      }
    },
    [user]
  );

  const restoreBackup = useCallback(
    async (payload: ReadingBackupPayload, mode: 'merge' | 'replace') => {
      let nextBooks: ReadingBook[];
      let nextLogs: ReadingAiLog[];
      const normalizedPayloadBooks = payload.books.map((b) => normalizeBook(b));
      if (mode === 'replace') {
        nextBooks = normalizedPayloadBooks;
        nextLogs = payload.aiLogs;
      } else {
        const bMap = new Map(booksRef.current.map((b) => [b.id, b]));
        normalizedPayloadBooks.forEach((b) => bMap.set(b.id, b));
        nextBooks = Array.from(bMap.values());

        const lMap = new Map(aiLogsRef.current.map((l) => [l.id, l]));
        payload.aiLogs.forEach((l) => lMap.set(l.id, l));
        nextLogs = Array.from(lMap.values());
      }

      const nextSettings: ReadingSettings = payload.settings
        ? { ...settingsRef.current, ...payload.settings, updatedAt: Date.now() }
        : settingsRef.current;

      setBooks(nextBooks);
      setAiLogs(nextLogs);
      if (payload.settings) {
        setSettings(nextSettings);
      }

      if (user) {
        setSyncStatus('syncing');
        await syncAllReadingDataCloud(user.uid, nextBooks, nextLogs, nextSettings);
        setSyncStatus('synced');
      }
    },
    [user]
  );

  /** 북적북적 CSV 가져오기: 새 책 추가 + 기존 책 안전 보강을 한 번에 반영하고 변경분만 클라우드에 저장 */
  const applyBookitImport = useCallback(
    async (
      newBooks: ReadingBook[],
      updates: Array<{ bookId: string; patch: Partial<ReadingBook> }>
    ): Promise<{ added: number; enhanced: number; cloudSynced: boolean; cloudError: string }> => {
      const now = Date.now();
      const additions = newBooks.map((b) =>
        normalizeBook({ ...b, createdAt: b.createdAt || now, updatedAt: now })
      );
      const patchMap = new Map<string, Partial<ReadingBook>>();
      updates.forEach((u) => {
        patchMap.set(u.bookId, { ...(patchMap.get(u.bookId) || {}), ...u.patch });
      });
      const changed: ReadingBook[] = [];
      const nextBooks: ReadingBook[] = [
        ...additions,
        ...booksRef.current.map((b) => {
          const patch = patchMap.get(b.id);
          if (!patch) return b;
          const updated = normalizeBook({ ...b, ...patch, updatedAt: now });
          changed.push(updated);
          return updated;
        }),
      ];
      booksRef.current = nextBooks;
      setBooks(nextBooks);

      let cloudSynced = true;
      let cloudError = '';
      if (user) {
        setSyncStatus('syncing');
        try {
          await upsertBooksCloud(user.uid, [...additions, ...changed]);
          setSyncStatus('synced');
        } catch (err) {
          cloudSynced = false;
          cloudError = (err as Error).message || '클라우드 동기화 오류';
          setSyncStatus('error');
          setSyncError(cloudError);
        }
      }
      return { added: additions.length, enhanced: changed.length, cloudSynced, cloudError };
    },
    [user]
  );

  /** 왓챠피디아 평점 JSON 가져오기: 새 작품 추가 + 기존 작품 안전 보강 (북적북적 가져오기와 같은 배치 저장 경로) */
  const applyWatchaImport = applyBookitImport;

  /** 표지 자동 채우기 등: 여러 책의 일부 필드만 패치하고 변경분만 클라우드에 저장 */
  const applyBookPatches = useCallback(
    async (
      patches: Array<{ bookId: string; patch: Partial<ReadingBook> }>
    ): Promise<{ updated: number; cloudSynced: boolean; cloudError: string }> => {
      if (patches.length === 0) return { updated: 0, cloudSynced: true, cloudError: '' };
      const now = Date.now();
      const patchMap = new Map<string, Partial<ReadingBook>>();
      patches.forEach((p) => {
        patchMap.set(p.bookId, { ...(patchMap.get(p.bookId) || {}), ...p.patch });
      });
      const changed: ReadingBook[] = [];
      const nextBooks = booksRef.current.map((b) => {
        const patch = patchMap.get(b.id);
        if (!patch) return b;
        const updated = normalizeBook({ ...b, ...patch, updatedAt: now });
        changed.push(updated);
        return updated;
      });
      if (changed.length > 0) {
        booksRef.current = nextBooks;
        setBooks(nextBooks);
      }

      let cloudSynced = true;
      let cloudError = '';
      if (user && changed.length > 0) {
        setSyncStatus('syncing');
        try {
          await upsertBooksCloud(user.uid, changed);
          setSyncStatus('synced');
        } catch (err) {
          cloudSynced = false;
          cloudError = (err as Error).message || '클라우드 동기화 오류';
          setSyncStatus('error');
          setSyncError(cloudError);
        }
      }
      return { updated: changed.length, cloudSynced, cloudError };
    },
    [user]
  );

  const forceSyncCloud = useCallback(async () => {
    if (!user) return;
    setSyncStatus('syncing');
    setSyncError('');
    try {
      await syncAllReadingDataCloud(
        user.uid,
        booksRef.current,
        aiLogsRef.current,
        settingsRef.current
      );
      setSyncStatus('synced');
    } catch (err) {
      setSyncStatus('error');
      setSyncError((err as Error).message || '동기화 실패');
      throw err;
    }
  }, [user]);

  return {
    books,
    aiLogs,
    settings,
    user,
    authReady,
    dataReady: (authReady || authFallback) && (!user || cloudInitialLoaded),
    syncStatus,
    syncError,
    addBook,
    updateBook,
    deleteBook,
    completeBook,
    dropBook,
    resumeBook,
    saveAiLog,
    deleteAiLog,
    updateSettings,
    restoreBackup,
    applyBookitImport,
    applyWatchaImport,
    applyBookPatches,
    forceSyncCloud,
  };
}

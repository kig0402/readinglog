import React, { useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BookMarked,
  CheckCircle2,
  Clapperboard,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  ImagePlus,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Square,
  Sun,
  Type,
  Upload,
} from 'lucide-react';
import {
  FontSizeMode,
  ReadingAiLog,
  ReadingBackupPayload,
  ReadingBook,
  ReadingSettings,
  ThemeMode,
} from '../../types/reading';
import {
  friendlyFirebaseError,
  getFirebaseProjectId,
  loginWithEmail,
  logoutFirebase,
  registerWithEmail,
} from '../../services/firebase';
import { testYes24ApiKey } from '../../services/bookSearch';
import { testGeminiApiKey } from '../../services/gemini';
import { testTmdbApiKey } from '../../services/tmdb';
import { exportReadingBackup, parseBackupJson } from '../../services/backup';
import {
  BOOKIT_COVER_FILL_DELAY_MS,
  BOOKIT_COVER_MAX_CONSECUTIVE_ERRORS,
  BookitBookUpdate,
  CoverLookupOutcome,
  BookitMergePlan,
  BookitParseResult,
  GenreLookupOutcome,
  abortableDelay,
  buildCoverPatch,
  buildGenrePatch,
  isGenreFixTarget,
  lookupCoverByIsbn,
  lookupGenreByIsbn,
  normalizeIsbn,
  parseBookitCsvBytes,
  planBookitMerge,
} from '../../services/bookitImport';
import {
  WATCHA_JSON_ACCEPT,
  WATCHA_RATING_KEYS,
  WatchaBookUpdate,
  WatchaParseResult,
  parseWatchaRatingsJsonText,
  planWatchaMerge,
} from '../../services/watchaImport';
import { getMediaType } from '../../utils/readingUtils';
import {
  AUTO_BACKUP_FILE,
  AUTO_BACKUP_FOLDER,
  AUTO_BACKUP_PATH,
  AutoBackupState,
  formatAutoBackupTime,
} from '../../services/autoBackup';
import { SyncStatus } from '../../hooks/useReadingStore';
import { useBackLayer } from '../../hooks/useBackNavigation';
import { BottomSheet } from '../layout/BottomSheet';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  syncStatus: SyncStatus;
  syncError: string;
  settings: ReadingSettings;
  books: ReadingBook[];
  aiLogs: ReadingAiLog[];
  onUpdateSettings: (patch: Partial<ReadingSettings>) => void;
  onRestoreBackup: (payload: ReadingBackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onApplyBookitImport: (
    newBooks: ReadingBook[],
    updates: BookitBookUpdate[]
  ) => Promise<{ added: number; enhanced: number; cloudSynced: boolean; cloudError: string }>;
  onApplyWatchaImport: (
    newBooks: ReadingBook[],
    updates: WatchaBookUpdate[]
  ) => Promise<{ added: number; enhanced: number; cloudSynced: boolean; cloudError: string }>;
  onApplyBookPatches: (
    patches: Array<{ bookId: string; patch: Partial<ReadingBook> }>
  ) => Promise<{ updated: number; cloudSynced: boolean; cloudError: string }>;
  onForceSync: () => Promise<void>;
  onToast: (msg: string) => void;
  autoBackup: AutoBackupState;
  onToggleAutoBackup: (enabled: boolean) => void;
  onManualOverwriteBackup: () => void;
}

function formatWatchaDay(date: string | null | undefined): string {
  return date ? date.replace(/-/g, '.') : '-';
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  user,
  syncStatus,
  syncError,
  settings,
  books,
  aiLogs,
  onUpdateSettings,
  onRestoreBackup,
  onApplyBookitImport,
  onApplyWatchaImport,
  onApplyBookPatches,
  onForceSync,
  onToast,
  autoBackup,
  onToggleAutoBackup,
  onManualOverwriteBackup,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);

  const [yes24Draft, setYes24Draft] = useState(settings.yes24ApiKey || '');
  const [geminiDraft, setGeminiDraft] = useState(settings.geminiApiKey || '');
  const [tmdbDraft, setTmdbDraft] = useState(settings.tmdbApiKey || '');
  const [proxyDraft, setProxyDraft] = useState(settings.bookSearchProxyUrl || '');
  const [showYes24, setShowYes24] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [showTmdb, setShowTmdb] = useState(false);
  const [editingYes24, setEditingYes24] = useState(false);
  const [editingGemini, setEditingGemini] = useState(false);
  const [editingTmdb, setEditingTmdb] = useState(false);
  const [testingYes24, setTestingYes24] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testingTmdb, setTestingTmdb] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<ReadingBackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ---- 북적북적 CSV 가져오기 ----
  const bookitFileInputRef = useRef<HTMLInputElement | null>(null);
  const [bookitPreview, setBookitPreview] = useState<{
    fileName: string;
    parsed: BookitParseResult;
    plan: BookitMergePlan;
  } | null>(null);
  const [bookitImporting, setBookitImporting] = useState(false);
  const [bookitAutoCover, setBookitAutoCover] = useState(false);
  const [autoCoverPending, setAutoCoverPending] = useState(false);
  const [bookitResult, setBookitResult] = useState<{
    fileName: string;
    total: number;
    added: number;
    enhanced: number;
    skipped: number;
    reviewIncluded: number;
    cloudSynced: boolean;
    cloudError: string;
  } | null>(null);
  const [coverRun, setCoverRun] = useState<{
    status: 'running' | 'done' | 'aborted';
    total: number;
    done: number;
    found: number;
    notFound: number;
    failed: number;
    remaining: number;
    cloudFailed: number;
    noTargets?: boolean;
    stoppedEarly?: boolean;
  } | null>(null);
  const coverAbortRef = useRef(false);
  const coverRunningRef = useRef(false);
  const genreAbortRef = useRef(false);
  const genreRunningRef = useRef(false);
  const [genreRun, setGenreRun] = useState<{
    status: 'running' | 'done' | 'aborted';
    total: number;
    done: number;
    changed: number;
    kept: number;
    notFound: number;
    failed: number;
    remaining: number;
    cloudFailed: number;
    noTargets?: boolean;
    stoppedEarly?: boolean;
  } | null>(null);

  // ---- 왓챠피디아 평점 JSON 가져오기 ----
  const watchaFileInputRef = useRef<HTMLInputElement | null>(null);
  const [watchaPreview, setWatchaPreview] = useState<{
    fileName: string;
    parsed: WatchaParseResult;
  } | null>(null);
  const [watchaFillExisting, setWatchaFillExisting] = useState(true);
  const [watchaImporting, setWatchaImporting] = useState(false);
  const [watchaResult, setWatchaResult] = useState<{
    fileName: string;
    total: number;
    movie: number;
    drama: number;
    added: number;
    enhanced: number;
    skipped: number;
    cloudSynced: boolean;
    cloudError: string;
  } | null>(null);

  const watchaPlan = useMemo(() => {
    if (!watchaPreview) return null;
    return planWatchaMerge(books, watchaPreview.parsed.items, {
      fillExisting: watchaFillExisting,
      now: Date.now(),
    });
  }, [watchaPreview, books, watchaFillExisting]);

  // While the backup restore confirmation is pending, back cancels it first
  // instead of closing the whole settings sheet.
  useBackLayer(open && pendingRestore !== null, () => setPendingRestore(null));
  // 북적북적 CSV 미리보기가 열려 있으면 뒤로가기는 미리보기부터 닫는다.
  useBackLayer(open && bookitPreview !== null, () => {
    if (!bookitImporting) setBookitPreview(null);
  });
  // 왓챠피디아 JSON 미리보기가 열려 있으면 뒤로가기는 미리보기부터 닫는다.
  useBackLayer(open && watchaPreview !== null, () => {
    if (!watchaImporting) setWatchaPreview(null);
  });

  // 설정 시트가 완전히 사라질 때 진행 중인 표지 검색을 중단한다(이미 찾은 표지는 저장됨).
  React.useEffect(
    () => () => {
      coverAbortRef.current = true;
      genreAbortRef.current = true;
    },
    []
  );

  const hasYes24Saved = Boolean(settings.yes24ApiKey?.trim());
  const hasGeminiSaved = Boolean(settings.geminiApiKey?.trim());
  const hasTmdbSaved = Boolean(settings.tmdbApiKey?.trim());
  const showYes24Editor = !hasYes24Saved || editingYes24;
  const showGeminiEditor = !hasGeminiSaved || editingGemini;
  const showTmdbEditor = !hasTmdbSaved || editingTmdb;

  // Sync drafts when settings change from cloud
  React.useEffect(() => {
    if (open) {
      setYes24Draft(settings.yes24ApiKey || '');
      setGeminiDraft(settings.geminiApiKey || '');
      setTmdbDraft(settings.tmdbApiKey || '');
      setProxyDraft(settings.bookSearchProxyUrl || '');
      setEditingYes24(false);
      setEditingGemini(false);
      setEditingTmdb(false);
    }
  }, [
    open,
    settings.yes24ApiKey,
    settings.geminiApiKey,
    settings.tmdbApiKey,
    settings.bookSearchProxyUrl,
  ]);

  const isNative = Boolean(window.ReadingLogNative?.httpGetWithHeaders);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await loginWithEmail(email, password);
      setPassword('');
      onToast('Firebase 계정에 로그인했어요. 실시간 동기화를 시작합니다.');
    } catch (err) {
      setAuthError(friendlyFirebaseError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignUp = async () => {
    if (!email.trim() || password.length < 6) {
      setAuthError('이메일과 6자 이상의 비밀번호를 입력해 주세요.');
      return;
    }
    setAuthBusy(true);
    setAuthError('');
    try {
      await registerWithEmail(email, password);
      setPassword('');
      onToast('새 계정을 만들고 실시간 동기화를 시작했어요.');
    } catch (err) {
      setAuthError(friendlyFirebaseError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await logoutFirebase();
    onToast('Firebase 로그아웃했습니다.');
  };

  const handleSaveKeys = () => {
    onUpdateSettings({
      yes24ApiKey: yes24Draft.trim(),
      geminiApiKey: geminiDraft.trim(),
      tmdbApiKey: tmdbDraft.trim(),
      bookSearchProxyUrl: proxyDraft.trim(),
    });
    setEditingYes24(false);
    setEditingGemini(false);
    setEditingTmdb(false);
    onToast(
      user
        ? 'API 키를 저장하고 Firebase 계정에 동기화했어요!'
        : 'API 키를 저장했어요. Firebase 로그인 시 계정에 자동 동기화됩니다.'
    );
  };

  const handleTestYes24 = async (targetKey?: string) => {
    const keyToTest = (targetKey ?? yes24Draft).trim();
    if (!keyToTest) {
      onToast('예스24 API Key를 먼저 입력해 주세요.');
      return;
    }
    setTestingYes24(true);
    try {
      await testYes24ApiKey(keyToTest, proxyDraft.trim());
      if (keyToTest !== settings.yes24ApiKey?.trim()) {
        onUpdateSettings({ yes24ApiKey: keyToTest, bookSearchProxyUrl: proxyDraft.trim() });
      }
      setEditingYes24(false);
      onToast('예스24 Open API 정상 작동 확인! 등록완료로 저장했어요.');
    } catch (err) {
      onToast((err as Error).message || '예스24 API 연결 실패');
    } finally {
      setTestingYes24(false);
    }
  };

  const handleTestGemini = async (targetKey?: string) => {
    const keyToTest = (targetKey ?? geminiDraft).trim();
    if (!keyToTest) {
      onToast('Gemini API 키를 먼저 입력해 주세요.');
      return;
    }
    setTestingGemini(true);
    try {
      await testGeminiApiKey(keyToTest);
      if (keyToTest !== settings.geminiApiKey?.trim()) {
        onUpdateSettings({ geminiApiKey: keyToTest });
      }
      setEditingGemini(false);
      onToast('Gemini AI 정상 작동 확인! 등록완료로 저장했어요.');
    } catch (err) {
      onToast((err as Error).message || 'Gemini API 연결 실패');
    } finally {
      setTestingGemini(false);
    }
  };

  const handleTestTmdb = async (targetKey?: string) => {
    const keyToTest = (targetKey ?? tmdbDraft).trim();
    if (!keyToTest) {
      onToast('TMDB API 키를 먼저 입력해 주세요.');
      return;
    }
    setTestingTmdb(true);
    try {
      await testTmdbApiKey(keyToTest);
      if (keyToTest !== settings.tmdbApiKey?.trim()) {
        onUpdateSettings({ tmdbApiKey: keyToTest });
      }
      setEditingTmdb(false);
      onToast('TMDB API 정상 작동 확인! 등록완료로 저장했어요.');
    } catch (err) {
      onToast((err as Error).message || 'TMDB API 연결 실패');
    } finally {
      setTestingTmdb(false);
    }
  };

  const handleExport = () => {
    const { filename, usedNative } = exportReadingBackup(books, aiLogs, settings);
    onToast(
      usedNative
        ? `다운로드 폴더에 백업 저장됨: ${filename}`
        : `백업 파일 다운로드됨: ${filename}`
    );
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      setPendingRestore(parsed);
    } catch (err) {
      onToast((err as Error).message || '백업 파일을 읽을 수 없습니다.');
    }
  };

  const confirmRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await onRestoreBackup(pendingRestore, mode);
      onToast(
        `${pendingRestore.books.length}권의 책과 ${pendingRestore.aiLogs.length}개의 AI 기록을 복원했어요!`
      );
      setPendingRestore(null);
    } catch (err) {
      onToast((err as Error).message || '복원 중 오류가 발생했습니다.');
    } finally {
      setRestoring(false);
    }
  };

  // ---- 북적북적 CSV 가져오기 핸들러 ----
  const coverTargets = books.filter(
    (b) => getMediaType(b) === 'book' && !(b.coverUrl || '').trim() && Boolean(normalizeIsbn(b.isbn13))
  );
  const coverRunning = coverRun?.status === 'running';
  const genreTargets = books.filter((b) => isGenreFixTarget(b));
  const genreRunning = genreRun?.status === 'running';

  const handleBookitFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseBookitCsvBytes(buffer);
      if (parsed.books.length === 0) {
        onToast('가져올 수 있는 책이 없는 CSV 파일이에요.');
        return;
      }
      const plan = planBookitMerge(books, parsed.books, Date.now());
      setBookitResult(null);
      setBookitAutoCover(false);
      setBookitPreview({ fileName: file.name, parsed, plan });
    } catch (err) {
      onToast((err as Error).message || 'CSV 파일을 읽을 수 없습니다.');
    }
  };

  const confirmBookitImport = async () => {
    if (!bookitPreview || bookitImporting) return;
    setBookitImporting(true);
    try {
      const { fileName, plan } = bookitPreview;
      const res = await onApplyBookitImport(plan.newBooks, plan.updates);
      const reviewIncluded =
        plan.newBooks.filter((b) => b.review.trim().length > 0).length +
        plan.updates.filter((u) => typeof u.patch.review === 'string' && u.patch.review.trim())
          .length;
      const wantAutoCover = bookitAutoCover;
      setBookitResult({
        fileName,
        total: plan.total,
        added: res.added,
        enhanced: res.enhanced,
        skipped: plan.skippedCount,
        reviewIncluded,
        cloudSynced: res.cloudSynced,
        cloudError: res.cloudError,
      });
      setBookitPreview(null);
      setBookitAutoCover(false);
      onToast(
        `북적북적 가져오기 완료 · 새 책 ${res.added}권 · 기존 보강 ${res.enhanced}권`
      );
      if (wantAutoCover) setAutoCoverPending(true);
    } catch (err) {
      onToast((err as Error).message || '가져오기 중 오류가 발생했습니다.');
    } finally {
      setBookitImporting(false);
    }
  };

  // ---- 왓챠피디아 평점 JSON 가져오기 핸들러 ----
  const handleWatchaFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWatchaRatingsJsonText(text);
      if (parsed.items.length === 0) {
        onToast('가져올 수 있는 평점이 없는 JSON 파일이에요.');
        return;
      }
      setWatchaResult(null);
      setWatchaFillExisting(true);
      setWatchaPreview({ fileName: file.name, parsed });
    } catch (err) {
      onToast((err as Error).message || 'JSON 파일을 읽을 수 없습니다.');
    }
  };

  const confirmWatchaImport = async () => {
    if (!watchaPreview || !watchaPlan || watchaImporting) return;
    setWatchaImporting(true);
    try {
      const { fileName, parsed } = watchaPreview;
      const plan = watchaPlan;
      const res = await onApplyWatchaImport(plan.newBooks, plan.updates);
      setWatchaResult({
        fileName,
        total: plan.total,
        movie: parsed.movieCount,
        drama: parsed.dramaCount,
        added: res.added,
        enhanced: res.enhanced,
        skipped: plan.skippedCount,
        cloudSynced: res.cloudSynced,
        cloudError: res.cloudError,
      });
      setWatchaPreview(null);
      onToast(
        `왓챠피디아 가져오기 완료 · 새 작품 ${res.added}편 · 기존 보강 ${res.enhanced}편`
      );
    } catch (err) {
      onToast((err as Error).message || '가져오기 중 오류가 발생했습니다.');
    } finally {
      setWatchaImporting(false);
    }
  };

  const runCoverFill = async (sourceBooks: ReadingBook[]) => {
    if (coverRunningRef.current) return;
    const targets = sourceBooks.filter(
      (b) =>
        getMediaType(b) === 'book' && !(b.coverUrl || '').trim() && Boolean(normalizeIsbn(b.isbn13))
    );
    if (targets.length === 0) {
      setCoverRun({
        status: 'done',
        total: 0,
        done: 0,
        found: 0,
        notFound: 0,
        failed: 0,
        remaining: 0,
        cloudFailed: 0,
        noTargets: true,
      });
      return;
    }

    coverRunningRef.current = true;
    coverAbortRef.current = false;
    const total = targets.length;
    let done = 0;
    let found = 0;
    let notFound = 0;
    let failed = 0;
    let cloudFailed = 0;
    let consecutiveErrors = 0;
    let stoppedEarly = false;
    setCoverRun({
      status: 'running',
      total,
      done: 0,
      found: 0,
      notFound: 0,
      failed: 0,
      remaining: total,
      cloudFailed: 0,
    });

    const yes24ApiKey = settings.yes24ApiKey || '';
    const bookSearchProxyUrl = settings.bookSearchProxyUrl || '';

    try {
      for (const target of targets) {
        if (coverAbortRef.current) break;
        let outcome: CoverLookupOutcome;
        try {
          outcome = await lookupCoverByIsbn(target.isbn13, { yes24ApiKey, bookSearchProxyUrl });
        } catch {
          outcome = { status: 'error' };
        }
        done += 1;
        if (outcome.status === 'found') {
          const patch = buildCoverPatch(target, outcome);
          if (patch) {
            const res = await onApplyBookPatches([{ bookId: target.id, patch }]);
            if (!res.cloudSynced) cloudFailed += 1;
            found += 1;
          } else {
            notFound += 1;
          }
          consecutiveErrors = 0;
        } else if (outcome.status === 'not_found') {
          notFound += 1;
          consecutiveErrors = 0;
        } else {
          failed += 1;
          consecutiveErrors += 1;
        }

        setCoverRun({
          status: 'running',
          total,
          done,
          found,
          notFound,
          failed,
          remaining: total - done,
          cloudFailed,
        });

        if (consecutiveErrors >= BOOKIT_COVER_MAX_CONSECUTIVE_ERRORS) {
          stoppedEarly = true;
          break;
        }
        if (done < total) {
          await abortableDelay(BOOKIT_COVER_FILL_DELAY_MS, () => coverAbortRef.current);
        }
      }
    } finally {
      coverRunningRef.current = false;
      setCoverRun({
        status: coverAbortRef.current || stoppedEarly ? 'aborted' : 'done',
        total,
        done,
        found,
        notFound,
        failed,
        remaining: total - done,
        cloudFailed,
        stoppedEarly,
      });
    }
  };

  // 가져오기 직후 "표지도 자동으로 찾기"를 체크했다면, 새 책이 반영된 목록으로 표지 채우기를 시작한다.
  React.useEffect(() => {
    if (!autoCoverPending || bookitImporting) return;
    setAutoCoverPending(false);
    void runCoverFill(books);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCoverPending, bookitImporting, books]);

  // ---- 장르 자동 보정 (빈 장르·세계문학 기본값 도서를 ISBN 분류로 재확인) ----
  const runGenreFix = async (sourceBooks: ReadingBook[]) => {
    if (genreRunningRef.current) return;
    const targets = sourceBooks.filter((b) => isGenreFixTarget(b));
    if (targets.length === 0) {
      setGenreRun({
        status: 'done',
        total: 0,
        done: 0,
        changed: 0,
        kept: 0,
        notFound: 0,
        failed: 0,
        remaining: 0,
        cloudFailed: 0,
        noTargets: true,
      });
      return;
    }

    genreRunningRef.current = true;
    genreAbortRef.current = false;
    const total = targets.length;
    let done = 0;
    let changed = 0;
    let kept = 0;
    let notFound = 0;
    let failed = 0;
    let cloudFailed = 0;
    let consecutiveErrors = 0;
    let stoppedEarly = false;
    setGenreRun({
      status: 'running',
      total,
      done: 0,
      changed: 0,
      kept: 0,
      notFound: 0,
      failed: 0,
      remaining: total,
      cloudFailed: 0,
    });

    const yes24ApiKey = settings.yes24ApiKey || '';
    const bookSearchProxyUrl = settings.bookSearchProxyUrl || '';

    try {
      for (const target of targets) {
        if (genreAbortRef.current) break;
        let outcome: GenreLookupOutcome;
        try {
          outcome = await lookupGenreByIsbn(target.isbn13, { yes24ApiKey, bookSearchProxyUrl });
        } catch {
          outcome = { status: 'error', error: '장르 조회 오류' };
        }
        done += 1;
        if (outcome.status === 'found') {
          const patch = buildGenrePatch(target, outcome);
          if (patch) {
            const res = await onApplyBookPatches([{ bookId: target.id, patch }]);
            if (!res.cloudSynced) cloudFailed += 1;
            changed += 1;
          } else {
            kept += 1;
          }
          consecutiveErrors = 0;
        } else if (outcome.status === 'not_found') {
          notFound += 1;
          consecutiveErrors = 0;
        } else {
          failed += 1;
          consecutiveErrors += 1;
        }

        setGenreRun({
          status: 'running',
          total,
          done,
          changed,
          kept,
          notFound,
          failed,
          remaining: total - done,
          cloudFailed,
        });

        if (consecutiveErrors >= BOOKIT_COVER_MAX_CONSECUTIVE_ERRORS) {
          stoppedEarly = true;
          break;
        }
        if (done < total) {
          await abortableDelay(BOOKIT_COVER_FILL_DELAY_MS, () => genreAbortRef.current);
        }
      }
    } finally {
      genreRunningRef.current = false;
      setGenreRun({
        status: genreAbortRef.current || stoppedEarly ? 'aborted' : 'done',
        total,
        done,
        changed,
        kept,
        notFound,
        failed,
        remaining: total - done,
        cloudFailed,
        stoppedEarly,
      });
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="설정"
      maxHeightClass="max-h-[92vh]"
    >
      <div className="space-y-5">
        {/* 1. Firebase Account Sync */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {user ? (
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="w-4 h-4 text-zinc-400" />
              )}
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Firebase 실시간 동기화
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {user
                ? syncStatus === 'synced'
                  ? '동기화 완료'
                  : syncStatus === 'syncing'
                    ? '동기화 중…'
                    : syncStatus === 'error'
                      ? '오류'
                      : '연결됨'
                : '로컬 모드'}
            </span>
          </div>

          {user ? (
            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                    {user.email}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    책 {books.length}권 · AI 기록 {aiLogs.length}건 · API 키 자동 동기화 중
                  </p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>

              {syncError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{syncError}</p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={async () => {
                    setSyncBusy(true);
                    try {
                      await onForceSync();
                      onToast('클라우드와 전체 동기화를 완료했어요.');
                    } catch {
                      onToast('동기화 중 오류가 발생했어요.');
                    } finally {
                      setSyncBusy(false);
                    }
                  }}
                  className="py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                  지금 전체 동기화
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  로그아웃
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleLogin} className="space-y-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="하루todo Firebase 이메일"
                autoComplete="email"
                className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호"
                autoComplete="current-password"
                className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
              {authError && <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  disabled={authBusy}
                  className="py-2.5 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {authBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  로그인
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignUp}
                  className="py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold"
                >
                  새 계정 가입
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 2. API Keys (Synced to Firebase account) */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <KeyRound className="w-4 h-4 text-zinc-900 dark:text-zinc-100 shrink-0" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">
                API 키 설정
              </h3>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shrink-0 whitespace-nowrap">
              {isNative ? '네이티브 호출' : '웹 모드'}
            </span>
          </div>

          <div className="space-y-3">
            {/* YES24 Open API Key */}
            {!showYes24Editor ? (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      예스24 API
                    </p>
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      등록완료
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={testingYes24}
                    onClick={() => handleTestYes24(settings.yes24ApiKey)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    {testingYes24 ? '확인 중…' : '테스트'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingYes24(true)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    변경
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    예스24 Open API Key (선택 · 목차/국내도서)
                  </label>
                  <button
                    type="button"
                    disabled={testingYes24}
                    onClick={() => handleTestYes24()}
                    className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 shrink-0"
                  >
                    {testingYes24 ? '테스트 중…' : '연결 테스트'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showYes24 ? 'text' : 'password'}
                    value={yes24Draft}
                    onChange={(e) => setYes24Draft(e.target.value)}
                    placeholder="yk_live_... (미입력 시 Google Books 사용)"
                    className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowYes24((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
                    aria-label="예스24 키 보기 전환"
                  >
                    {showYes24 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-zinc-400 dark:text-zinc-500">
                    키가 없어도 Google Books로 바로 검색 가능
                  </span>
                  <div className="flex items-center gap-2">
                    {hasYes24Saved && (
                      <button
                        type="button"
                        onClick={() => {
                          setYes24Draft(settings.yes24ApiKey || '');
                          setEditingYes24(false);
                        }}
                        className="text-zinc-400 underline"
                      >
                        취소
                      </button>
                    )}
                    <a
                      href="https://developers.yes24.com/docs/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-600 dark:text-sky-400 font-semibold underline"
                    >
                      무료 키 발급 ↗
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Gemini API Key */}
            {!showGeminiEditor ? (
              <div className="p-3 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      Gemini API
                    </p>
                    <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-400">
                      등록완료
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={testingGemini}
                    onClick={() => handleTestGemini(settings.geminiApiKey)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    {testingGemini ? '확인 중…' : '테스트'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingGemini(true)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    변경
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    Gemini API 키 (토론 · 목차 정제 · OCR)
                  </label>
                  <button
                    type="button"
                    disabled={testingGemini}
                    onClick={() => handleTestGemini()}
                    className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 shrink-0"
                  >
                    {testingGemini ? '테스트 중…' : '연결 테스트'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showGemini ? 'text' : 'password'}
                    value={geminiDraft}
                    onChange={(e) => setGeminiDraft(e.target.value)}
                    placeholder="AIza..."
                    className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGemini((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
                    aria-label="Gemini 키 보기 전환"
                  >
                    {showGemini ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex items-center justify-end gap-2 text-[11px]">
                  {hasGeminiSaved && (
                    <button
                      type="button"
                      onClick={() => {
                        setGeminiDraft(settings.geminiApiKey || '');
                        setEditingGemini(false);
                      }}
                      className="text-zinc-400 underline"
                    >
                      취소
                    </button>
                  )}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-violet-600 dark:text-violet-400 font-semibold underline"
                  >
                    AI Studio에서 키 확인/발급 ↗
                  </a>
                </div>
              </div>
            )}

            {/* TMDB API Key */}
            {!showTmdbEditor ? (
              <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      TMDB API (영화·드라마)
                    </p>
                    <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                      등록완료
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={testingTmdb}
                    onClick={() => handleTestTmdb(settings.tmdbApiKey)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    {testingTmdb ? '확인 중…' : '테스트'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTmdb(true)}
                    className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300"
                  >
                    변경
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    TMDB API 키 (영화·드라마 검색 · 출연진 · 회차)
                  </label>
                  <button
                    type="button"
                    disabled={testingTmdb}
                    onClick={() => handleTestTmdb()}
                    className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 shrink-0"
                  >
                    {testingTmdb ? '테스트 중…' : '연결 테스트'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showTmdb ? 'text' : 'password'}
                    value={tmdbDraft}
                    onChange={(e) => setTmdbDraft(e.target.value)}
                    placeholder="API 키 또는 읽기 액세스 토큰(eyJ...)"
                    className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTmdb((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400"
                    aria-label="TMDB 키 보기 전환"
                  >
                    {showTmdb ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-400 dark:text-zinc-500">
                    v3 API Key 또는 v4 토큰 모두 지원
                  </span>
                  <div className="flex items-center gap-2">
                    {hasTmdbSaved && (
                      <button
                        type="button"
                        onClick={() => {
                          setTmdbDraft(settings.tmdbApiKey || '');
                          setEditingTmdb(false);
                        }}
                        className="text-zinc-400 underline"
                      >
                        취소
                      </button>
                    )}
                    <a
                      href="https://www.themoviedb.org/settings/api"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-rose-600 dark:text-rose-400 font-semibold underline"
                    >
                      TMDB 무료 키 발급 ↗
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Optional Web Proxy URL */}
            {!isNative && showYes24Editor && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  (선택) 웹 브라우저용 예스24 프록시 URL
                </label>
                <input
                  type="url"
                  value={proxyDraft}
                  onChange={(e) => setProxyDraft(e.target.value)}
                  placeholder="Android 앱에서는 자동으로 네이티브 직접 호출"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                />
              </div>
            )}

            {(showYes24Editor || showGeminiEditor || showTmdbEditor) && (
              <button
                type="button"
                onClick={handleSaveKeys}
                className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-900 text-xs font-bold active:scale-[0.99] transition"
              >
                API 키 저장 및 계정 동기화
              </button>
            )}
          </div>
        </section>

        {/* 3. Theme & Font Size Settings */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">화면 테마</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['system', '시스템 연동', Monitor],
                  ['light', '라이트', Sun],
                  ['dark', '다크', Moon],
                ] as Array<[ThemeMode, string, typeof Sun]>
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: mode })}
                  className={`py-2.5 rounded-xl text-xs font-bold flex flex-col items-center gap-1 border transition whitespace-nowrap ${
                    settings.theme === mode
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                      : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center gap-1.5">
              <Type className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">글자 크기</h3>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['normal', '보통', 'text-xs'],
                  ['large', '크게', 'text-sm'],
                  ['xlarge', '더크게', 'text-base'],
                ] as Array<[FontSizeMode, string, string]>
              ).map(([sizeKey, label, previewClass]) => {
                const active = (settings.fontSize || 'normal') === sizeKey;
                return (
                  <button
                    key={sizeKey}
                    type="button"
                    onClick={() => onUpdateSettings({ fontSize: sizeKey })}
                    className={`py-2.5 rounded-xl font-bold flex flex-col items-center justify-center gap-0.5 border transition whitespace-nowrap ${
                      active
                        ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                        : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <span className={`${previewClass} leading-none`}>가</span>
                    <span className="text-xs mt-0.5">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 4. JSON Full Backup & Restore */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              전체 독서 기록 JSON 백업 / 복원
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              등록된 책 {books.length}권과 영구 저장된 AI 토론 {aiLogs.length}건을 JSON 파일로
              안전하게 백업하고 복원합니다.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="py-2.5 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Download className="w-4 h-4" />
              JSON 백업 저장
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Upload className="w-4 h-4" />
              JSON 백업 복원
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleBackupFileSelected}
              className="hidden"
            />
          </div>

          {/* 매월 1일 자동 JSON 덮어쓰기 백업 */}
          <div
            className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5"
            data-testid="auto-backup-panel"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  매월 1일 자동 백업
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed break-words">
                  매달 처음 앱을 열 때 등록된 작품 전체를{' '}
                  <span className="font-semibold">Download/{AUTO_BACKUP_FOLDER}/</span>에{' '}
                  <span className="font-semibold">{AUTO_BACKUP_FILE}</span>로 항상 최신 1벌
                  덮어쓰기 저장합니다. 같은 달에는 한 번만 실행되고, 기록이 없으면
                  건너뜁니다.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(autoBackup?.enabled)}
                aria-label="매월 1일 자동 백업"
                data-testid="auto-backup-toggle"
                onClick={() => onToggleAutoBackup(!autoBackup?.enabled)}
                className={`relative shrink-0 mt-0.5 w-11 h-6 rounded-full transition-colors ${
                  autoBackup?.enabled ? 'bg-emerald-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    autoBackup?.enabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <button
              type="button"
              data-testid="manual-overwrite-backup"
              onClick={() => onManualOverwriteBackup()}
              className="w-full py-2.5 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Download className="w-4 h-4" />
              지금 JSON 덮어쓰기 백업
            </button>
            <p
              className="text-[11px] text-zinc-500 dark:text-zinc-400 break-all leading-relaxed"
              data-testid="auto-backup-info"
            >
              최근 자동 백업:{' '}
              {autoBackup?.lastAt
                ? `${formatAutoBackupTime(autoBackup.lastAt)} · ${AUTO_BACKUP_PATH}`
                : `아직 없음 · ${AUTO_BACKUP_PATH}`}
            </p>
          </div>

          {pendingRestore && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                백업 파일 확인됨: 책 {pendingRestore.books.length}권 · AI 기록{' '}
                {pendingRestore.aiLogs.length}건
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => confirmRestore('merge')}
                  className="py-2 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-bold"
                >
                  기존 기록에 병합
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => confirmRestore('replace')}
                  className="py-2 rounded-lg bg-rose-600 text-white text-xs font-bold"
                >
                  전체 덮어쓰기
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="w-full text-[11px] text-zinc-500 pt-0.5"
              >
                취소
              </button>
            </div>
          )}
        </section>

        {/* 4-B. 북적북적 CSV 가져오기 */}
        <section
          className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3"
          data-testid="bookit-import-section"
        >
          <div className="flex items-start gap-2">
            <FileSpreadsheet className="w-4 h-4 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                북적북적 CSV 가져오기
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed break-words">
                북적북적에서 내려받은 독서 기록 CSV(엑셀)를 한 번에 가져옵니다. ISBN이 같은 책은
                기존 기록을 그대로 두고 빈 별점·감상문·완독일만 채워요.
              </p>
            </div>
          </div>

          {!bookitPreview && (
            <button
              type="button"
              data-testid="bookit-import-button"
              disabled={bookitImporting || coverRunning}
              onClick={() => bookitFileInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-60"
            >
              {bookitImporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              북적북적 CSV 가져오기
            </button>
          )}
          <input
            ref={bookitFileInputRef}
            type="file"
            accept=".csv,text/csv"
            data-testid="bookit-file-input"
            onChange={handleBookitFileSelected}
            className="hidden"
          />

          {bookitPreview && (
            <div
              className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 space-y-2.5"
              data-testid="bookit-preview"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200 break-all">
                  {bookitPreview.fileName}
                </p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                  총{' '}
                  <span className="font-extrabold" data-testid="bookit-preview-total">
                    {bookitPreview.plan.total}
                  </span>
                  권을 읽었어요.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-emerald-200/70 dark:border-emerald-900/50 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">새 책</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300"
                    data-testid="bookit-preview-new"
                  >
                    {bookitPreview.plan.addedCount}권
                  </p>
                </div>
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-emerald-200/70 dark:border-emerald-900/50 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">기존 보강</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-sky-700 dark:text-sky-300"
                    data-testid="bookit-preview-enhanced"
                  >
                    {bookitPreview.plan.enhancedCount}권
                  </p>
                </div>
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-emerald-200/70 dark:border-emerald-900/50 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">중복 건너뜀</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-zinc-600 dark:text-zinc-300"
                    data-testid="bookit-preview-skipped"
                  >
                    {bookitPreview.plan.skippedCount}권
                  </p>
                </div>
              </div>

              <div
                className="text-[11px] text-zinc-700 dark:text-zinc-300 space-y-0.5 leading-relaxed"
                data-testid="bookit-preview-stats"
              >
                <p>
                  완료 {bookitPreview.parsed.statusCounts.completed}권 · 읽는 중{' '}
                  {bookitPreview.parsed.statusCounts.in_progress}권 · 중단{' '}
                  {bookitPreview.parsed.statusCounts.dropped}권
                </p>
                <p>
                  평점 {bookitPreview.parsed.ratingCount}권
                  {bookitPreview.parsed.zeroRatingCount > 0
                    ? ` (0점 ${bookitPreview.parsed.zeroRatingCount}건은 미평가 처리)`
                    : ''}{' '}
                  · 감상문 {bookitPreview.parsed.reviewCount}권
                </p>
              </div>

              {bookitPreview.plan.previewExamples.length > 0 && (
                <div className="rounded-lg bg-white/70 dark:bg-zinc-900/60 border border-emerald-200/60 dark:border-emerald-900/40 p-2">
                  <p className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                    상위 {bookitPreview.plan.previewExamples.length}권 예시
                  </p>
                  <ul className="mt-1 space-y-1">
                    {bookitPreview.plan.previewExamples.map((ex, idx) => (
                      <li
                        key={`${ex.title}-${idx}`}
                        className="flex items-start justify-between gap-2 text-[11px] text-zinc-700 dark:text-zinc-300"
                      >
                        <span className="min-w-0 flex-1 break-words leading-snug">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {ex.title}
                          </span>
                          {ex.author ? (
                            <span className="text-zinc-500 dark:text-zinc-400"> · {ex.author}</span>
                          ) : null}
                          {ex.rating != null && (
                            <span className="ml-1 text-amber-600 dark:text-amber-400">
                              ★{ex.rating.toFixed(1)}
                            </span>
                          )}
                          {ex.hasReview && (
                            <span className="ml-1 text-emerald-600 dark:text-emerald-400">
                              감상문
                            </span>
                          )}
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            ex.classification === 'new'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
                              : ex.classification === 'enhanced'
                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300'
                                : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {ex.classification === 'new'
                            ? '새 책'
                            : ex.classification === 'enhanced'
                              ? '기존 보강'
                              : '중복'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <label className="flex items-start gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 leading-snug cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="bookit-auto-cover"
                  checked={bookitAutoCover}
                  onChange={(e) => setBookitAutoCover(e.target.checked)}
                  className="mt-0.5 w-3.5 h-3.5 accent-emerald-600 shrink-0"
                />
                <span>
                  표지도 자동으로 찾기 (선택 · 1권씩 차례로 검색해서 시간이 걸려요)
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="bookit-start-import"
                  disabled={bookitImporting}
                  onClick={confirmBookitImport}
                  className="py-2.5 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-60"
                >
                  {bookitImporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  가져오기 시작
                </button>
                <button
                  type="button"
                  data-testid="bookit-cancel-import"
                  disabled={bookitImporting}
                  onClick={() => setBookitPreview(null)}
                  className="py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold active:scale-95 transition disabled:opacity-60"
                >
                  취소
                </button>
              </div>
            </div>
          )}

          {bookitResult && (
            <div
              className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2"
              data-testid="bookit-result"
            >
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  가져오기 완료
                </p>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 break-all leading-relaxed">
                {bookitResult.fileName} · 총 {bookitResult.total}권
              </p>
              <div className="flex flex-wrap gap-1.5">
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  data-testid="bookit-result-added"
                >
                  새 책 {bookitResult.added}권 추가
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                  data-testid="bookit-result-enhanced"
                >
                  기존 {bookitResult.enhanced}권 보강
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  data-testid="bookit-result-skipped"
                >
                  중복 {bookitResult.skipped}권 건너뜀
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                  data-testid="bookit-result-review"
                >
                  감상문 포함 {bookitResult.reviewIncluded}권
                </span>
              </div>
              {!bookitResult.cloudSynced && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words leading-relaxed">
                  기기에는 저장했지만 클라우드 동기화에 실패했어요
                  {bookitResult.cloudError ? `: ${bookitResult.cloudError}` : ''}. 위의 '지금
                  전체 동기화'로 다시 시도할 수 있어요.
                </p>
              )}
            </div>
          )}

          <div
            className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5"
            data-testid="bookit-cover-panel"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                표지 자동 채우기
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed break-words">
                표지가 비어 있는 책 {coverTargets.length}권의 표지를 ISBN으로 차례로 찾아요.
                찾은 표지는 바로 저장되니 언제든 멈췄다 다시 시작할 수 있어요.
              </p>
            </div>

            {coverRun && (
              <div className="space-y-1.5" data-testid="bookit-cover-progress">
                {coverRun.status === 'running' ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                      <span
                        className="font-bold tabular-nums break-words"
                        data-testid="bookit-cover-progress-label"
                      >
                        표지 검색 중 {coverRun.done} / {coverRun.total}…
                      </span>
                      <span className="shrink-0 tabular-nums">찾음 {coverRun.found}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{
                          width: `${
                            coverRun.total > 0
                              ? Math.round((coverRun.done / coverRun.total) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <p
                    className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed break-words"
                    data-testid="bookit-cover-summary"
                  >
                    {coverRun.noTargets
                      ? '표지가 비어 있는 책이 없어요.'
                      : `${coverRun.status === 'aborted' ? '중단됨' : '완료'} · 표지 찾음 ${
                          coverRun.found
                        }권 · 표지 없음 ${coverRun.notFound}권 · 실패 ${coverRun.failed}권${
                          coverRun.remaining > 0 ? ` · 남은 ${coverRun.remaining}권` : ''
                        }`}
                    {coverRun.cloudFailed > 0
                      ? ` · 클라우드 동기화 실패 ${coverRun.cloudFailed}건`
                      : ''}
                  </p>
                )}
              </div>
            )}

            {coverRunning ? (
              <button
                type="button"
                data-testid="bookit-cover-stop"
                onClick={() => {
                  coverAbortRef.current = true;
                }}
                className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <Square className="w-3.5 h-3.5" />
                중단
              </button>
            ) : (
              <button
                type="button"
                data-testid="bookit-cover-fill"
                disabled={coverTargets.length === 0 || bookitImporting || genreRunning}
                onClick={() => void runCoverFill(books)}
                className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-50"
              >
                <ImagePlus className="w-4 h-4" />
                표지 없는 책 표지 채우기 ({coverTargets.length}권)
              </button>
            )}
          </div>

          <div
            className="rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5"
            data-testid="genre-fix-panel"
          >
            <div className="min-w-0">
              <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                장르 자동 보정
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed break-words">
                장르가 비어 있거나 예전 기본값인 '세계문학'으로 들어간 도서{' '}
                {genreTargets.length}권의 분류를 ISBN으로 다시 확인해 한국소설·세계문학·장르소설
                등으로 바로잡아요. '한국소설'·'인문'처럼 직접 고른 다른 장르는 건드리지 않아요.
              </p>
            </div>

            {genreRun && (
              <div className="space-y-1.5" data-testid="genre-fix-progress">
                {genreRun.status === 'running' ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-300">
                      <span
                        className="font-bold tabular-nums break-words"
                        data-testid="genre-fix-progress-label"
                      >
                        장르 확인 중 {genreRun.done} / {genreRun.total}…
                      </span>
                      <span className="shrink-0 tabular-nums">바뀜 {genreRun.changed}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{
                          width: `${
                            genreRun.total > 0
                              ? Math.round((genreRun.done / genreRun.total) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </>
                ) : (
                  <p
                    className="text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed break-words"
                    data-testid="genre-fix-summary"
                  >
                    {genreRun.noTargets
                      ? '장르를 보정할 도서가 없어요.'
                      : `${genreRun.status === 'aborted' ? '중단됨' : '완료'} · 장르 바뀜 ${
                          genreRun.changed
                        }권 · 그대로 ${genreRun.kept}권 · 분류 없음 ${genreRun.notFound}권 · 실패 ${
                          genreRun.failed
                        }권${genreRun.remaining > 0 ? ` · 남은 ${genreRun.remaining}권` : ''}`}
                    {genreRun.cloudFailed > 0
                      ? ` · 클라우드 동기화 실패 ${genreRun.cloudFailed}건`
                      : ''}
                  </p>
                )}
              </div>
            )}

            {genreRunning ? (
              <button
                type="button"
                data-testid="genre-fix-stop"
                onClick={() => {
                  genreAbortRef.current = true;
                }}
                className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <Square className="w-3.5 h-3.5" />
                중단
              </button>
            ) : (
              <button
                type="button"
                data-testid="genre-fix-run"
                disabled={genreTargets.length === 0 || bookitImporting || coverRunning}
                onClick={() => void runGenreFix(books)}
                className="w-full py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-50"
              >
                <BookMarked className="w-4 h-4" />
                장르 자동 보정 ({genreTargets.length}권)
              </button>
            )}
          </div>
        </section>

        {/* 4-C. 왓챠피디아 평점 JSON 가져오기 */}
        <section
          className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3"
          data-testid="watcha-import-section"
        >
          <div className="flex items-start gap-2">
            <Clapperboard className="w-4 h-4 mt-0.5 text-[#FF0558] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                왓챠피디아 평점 JSON 가져오기
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed break-words">
                왓챠피디아에서 추출한 평점 JSON을 한 번에 가져옵니다. 영화는 영화로, 시리즈는
                드라마로 — 별점은 앱 별점(0.5~5.0), 평가일은 완료일, 포스터는 왓챠 이미지 그대로
                연결해요. 이미 있는 작품은 기존 기록을 그대로 두고 빈 항목만 채워요.
              </p>
            </div>
          </div>

          {!watchaPreview && (
            <button
              type="button"
              data-testid="watcha-import-button"
              disabled={watchaImporting}
              onClick={() => watchaFileInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-[#FF0558] text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-60"
            >
              {watchaImporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              왓챠피디아 JSON 가져오기
            </button>
          )}
          <input
            ref={watchaFileInputRef}
            type="file"
            accept={WATCHA_JSON_ACCEPT}
            data-testid="watcha-file-input"
            onChange={handleWatchaFileSelected}
            className="hidden"
          />

          {watchaPreview && watchaPlan && (
            <div
              className="p-3 rounded-xl bg-[#FFF0F4] dark:bg-[#FF0558]/10 border border-[#FFCCD8] dark:border-[#FF0558]/30 space-y-2.5"
              data-testid="watcha-preview"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-900 dark:text-rose-200 break-all">
                  {watchaPreview.fileName}
                </p>
                <p className="text-[11px] text-rose-800 dark:text-rose-300 mt-0.5">
                  총{' '}
                  <span className="font-extrabold" data-testid="watcha-preview-total">
                    {watchaPlan.total}
                  </span>
                  편을 읽었어요.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-[#FFCCD8] dark:border-[#FF0558]/25 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">새 작품</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-[#E0004A] dark:text-rose-300"
                    data-testid="watcha-preview-new"
                  >
                    {watchaPlan.addedCount}편
                  </p>
                </div>
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-[#FFCCD8] dark:border-[#FF0558]/25 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">기존 보강</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-sky-700 dark:text-sky-300"
                    data-testid="watcha-preview-enhanced"
                  >
                    {watchaPlan.enhancedCount}편
                  </p>
                </div>
                <div className="rounded-lg bg-white/80 dark:bg-zinc-900/70 border border-[#FFCCD8] dark:border-[#FF0558]/25 px-1 py-1.5">
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">중복 건너뜀</p>
                  <p
                    className="text-sm font-extrabold tabular-nums text-zinc-600 dark:text-zinc-300"
                    data-testid="watcha-preview-skipped"
                  >
                    {watchaPlan.skippedCount}편
                  </p>
                </div>
              </div>

              <div
                className="text-[11px] text-zinc-700 dark:text-zinc-300 space-y-0.5 leading-relaxed break-words"
                data-testid="watcha-preview-stats"
              >
                <p data-testid="watcha-preview-media">
                  영화 {watchaPreview.parsed.movieCount}편 · 드라마{' '}
                  {watchaPreview.parsed.dramaCount}편
                </p>
                <p data-testid="watcha-preview-dates">
                  별점 {watchaPreview.parsed.ratingCount}편 · 평가일{' '}
                  {formatWatchaDay(watchaPreview.parsed.earliestRatedAt)} ~{' '}
                  {formatWatchaDay(watchaPreview.parsed.latestRatedAt)}
                </p>
                <p data-testid="watcha-preview-dist">
                  별점 분포 ·{' '}
                  {WATCHA_RATING_KEYS.filter(
                    (k) => (watchaPreview.parsed.ratingDistribution[k] || 0) > 0
                  )
                    .map((k) => `${k} ${watchaPreview.parsed.ratingDistribution[k]}`)
                    .join(' · ')}
                </p>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  별점 0.5~5.0 → 앱 별점 · 평가일 → 완료일(시청 완료) · 포스터 → 작품 표지 · 평점
                  있는 작품은 모두 완료로 들어가요.
                </p>
                {watchaPreview.parsed.countMismatch && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 leading-snug">
                    파일에 적힌 총 {watchaPreview.parsed.declaredTotal}편과 실제로 읽은{' '}
                    {watchaPreview.parsed.items.length}편이 달라요. 읽은{' '}
                    {watchaPreview.parsed.items.length}편만 가져와요.
                  </p>
                )}
              </div>

              {watchaPlan.previewExamples.length > 0 && (
                <div className="rounded-lg bg-white/70 dark:bg-zinc-900/60 border border-[#FFCCD8]/70 dark:border-[#FF0558]/20 p-2">
                  <p className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                    상위 {watchaPlan.previewExamples.length}편 예시
                  </p>
                  <ul className="mt-1 space-y-1">
                    {watchaPlan.previewExamples.map((ex, idx) => (
                      <li
                        key={`${ex.title}-${idx}`}
                        className="flex items-start justify-between gap-2 text-[11px] text-zinc-700 dark:text-zinc-300"
                      >
                        <span className="min-w-0 flex-1 break-words leading-snug">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {ex.title}
                          </span>
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {' '}
                            · {ex.mediaType === 'movie' ? '영화' : '드라마'}
                            {ex.year != null ? ` · ${ex.year}` : ''}
                          </span>
                          {ex.rating != null && (
                            <span className="ml-1 text-amber-600 dark:text-amber-400">
                              ★{ex.rating.toFixed(1)}
                            </span>
                          )}
                          <span className="ml-1 text-zinc-400 dark:text-zinc-500 tabular-nums">
                            {formatWatchaDay(ex.ratedAt)}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                            ex.classification === 'new'
                              ? 'bg-[#FFE0E8] text-[#C80042] dark:bg-[#FF0558]/25 dark:text-rose-200'
                              : ex.classification === 'enhanced'
                                ? 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300'
                                : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          {ex.classification === 'new'
                            ? '새 작품'
                            : ex.classification === 'enhanced'
                              ? '기존 보강'
                              : '중복'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <label className="flex items-start gap-2 text-[11px] text-zinc-700 dark:text-zinc-300 leading-snug cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="watcha-update-existing"
                  checked={watchaFillExisting}
                  onChange={(e) => setWatchaFillExisting(e.target.checked)}
                  className="mt-0.5 w-3.5 h-3.5 accent-[#FF0558] shrink-0"
                />
                <span>
                  이미 있는 작품의 빈 항목(별점·포스터·완료일·왓챠 링크) 채우기 (끄면 기존 작품은
                  건너뜀)
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="watcha-start-import"
                  disabled={watchaImporting}
                  onClick={confirmWatchaImport}
                  className="py-2.5 rounded-xl bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-60"
                >
                  {watchaImporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  가져오기 시작
                </button>
                <button
                  type="button"
                  data-testid="watcha-cancel-import"
                  disabled={watchaImporting}
                  onClick={() => setWatchaPreview(null)}
                  className="py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold active:scale-95 transition disabled:opacity-60"
                >
                  취소
                </button>
              </div>
            </div>
          )}

          {watchaResult && (
            <div
              className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-2"
              data-testid="watcha-result"
            >
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#FF0558] shrink-0" />
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  왓챠피디아 가져오기 완료
                </p>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 break-all leading-relaxed">
                {watchaResult.fileName} · 총 {watchaResult.total}편 (영화 {watchaResult.movie} ·
                드라마 {watchaResult.drama})
              </p>
              <div className="flex flex-wrap gap-1.5">
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-[#FFE0E8] text-[#C80042] dark:bg-[#FF0558]/25 dark:text-rose-200"
                  data-testid="watcha-result-added"
                >
                  새 작품 {watchaResult.added}편 추가
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                  data-testid="watcha-result-enhanced"
                >
                  기존 {watchaResult.enhanced}편 보강
                </span>
                <span
                  className="text-[11px] font-bold px-2 py-1 rounded-lg bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                  data-testid="watcha-result-skipped"
                >
                  중복 {watchaResult.skipped}편 건너뜀
                </span>
              </div>
              {!watchaResult.cloudSynced && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words leading-relaxed">
                  기기에는 저장했지만 클라우드 동기화에 실패했어요
                  {watchaResult.cloudError ? `: ${watchaResult.cloudError}` : ''}. 위의 '지금 전체
                  동기화'로 다시 시도할 수 있어요.
                </p>
              )}
            </div>
          )}
        </section>

        {/* 5. App Refresh (Cache-busting reload for instant updates) */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">앱 새로고침</h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              최신 화면과 기능을 즉시 다시 불러옵니다.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onToast('최신 버전으로 새로고침 중…');
              const url = new URL(window.location.href);
              url.searchParams.set('r', String(Date.now()));
              window.location.replace(url.toString());
            }}
            className="shrink-0 px-3.5 py-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5 active:scale-95 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            새로고침
          </button>
        </section>
      </div>
    </BottomSheet>
  );
};

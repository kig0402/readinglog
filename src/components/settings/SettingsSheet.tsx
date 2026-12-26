import React, { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Upload,
} from 'lucide-react';
import {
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
import { testAladinKey } from '../../services/aladin';
import { testGeminiApiKey } from '../../services/gemini';
import { exportReadingBackup, parseBackupJson } from '../../services/backup';
import { SyncStatus } from '../../hooks/useReadingStore';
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
  onForceSync: () => Promise<void>;
  onToast: (msg: string) => void;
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
  onForceSync,
  onToast,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);

  const [ttbDraft, setTtbDraft] = useState(settings.aladinTtbKey);
  const [geminiDraft, setGeminiDraft] = useState(settings.geminiApiKey);
  const [proxyDraft, setProxyDraft] = useState(settings.aladinProxyUrl || '');
  const [showTtb, setShowTtb] = useState(false);
  const [showGemini, setShowGemini] = useState(false);
  const [testingAladin, setTestingAladin] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<ReadingBackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync drafts when settings change from cloud
  React.useEffect(() => {
    if (open) {
      setTtbDraft(settings.aladinTtbKey);
      setGeminiDraft(settings.geminiApiKey);
      setProxyDraft(settings.aladinProxyUrl || '');
    }
  }, [open, settings.aladinTtbKey, settings.geminiApiKey, settings.aladinProxyUrl]);

  const isNative = Boolean(window.ReadingLogNative?.httpGet);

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
      aladinTtbKey: ttbDraft.trim(),
      geminiApiKey: geminiDraft.trim(),
      aladinProxyUrl: proxyDraft.trim(),
    });
    onToast(
      user
        ? 'API 키를 저장하고 Firebase 계정에 동기화했어요!'
        : 'API 키를 저장했어요. Firebase 로그인 시 계정에 자동 동기화됩니다.'
    );
  };

  const handleTestAladin = async () => {
    if (!ttbDraft.trim()) {
      onToast('알라딘 TTBKey를 먼저 입력해 주세요.');
      return;
    }
    setTestingAladin(true);
    try {
      await testAladinKey(ttbDraft.trim(), proxyDraft.trim());
      onToast('알라딘 Open API 연결 성공!');
    } catch (err) {
      onToast((err as Error).message || '알라딘 API 연결 실패');
    } finally {
      setTestingAladin(false);
    }
  };

  const handleTestGemini = async () => {
    if (!geminiDraft.trim()) {
      onToast('Gemini API 키를 먼저 입력해 주세요.');
      return;
    }
    setTestingGemini(true);
    try {
      await testGeminiApiKey(geminiDraft.trim());
      onToast('Gemini AI 연결 성공!');
    } catch (err) {
      onToast((err as Error).message || 'Gemini API 연결 실패');
    } finally {
      setTestingGemini(false);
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

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="설정"
      subtitle={`Firebase(${getFirebaseProjectId()}) · API 키 · 테마 · JSON 백업`}
      maxHeightClass="max-h-[92vh]"
    >
      <div className="space-y-5">
        {/* 1. Firebase Account Sync */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {user ? (
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="w-4 h-4 text-stone-400" />
              )}
              <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                Firebase 실시간 동기화
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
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

          <p className="text-[11px] text-stone-500 dark:text-zinc-400 leading-relaxed">
            기존 <b>하루todo</b>와 동일한 계정으로 로그인하세요. 독서 데이터는{' '}
            <code className="text-[10px] px-1 py-0.5 rounded bg-stone-100 dark:bg-zinc-800">
              reading_books · reading_ai_logs · reading_meta
            </code>
            에 완전히 분리되어 저장됩니다.
          </p>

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
                  className="py-2 rounded-xl bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5"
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
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-sm"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호"
                autoComplete="current-password"
                className="w-full px-3 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-sm"
              />
              {authError && <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  disabled={authBusy}
                  className="py-2.5 rounded-xl bg-brand-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  {authBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  로그인
                </button>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignUp}
                  className="py-2.5 rounded-xl bg-stone-100 dark:bg-zinc-800 text-stone-700 dark:text-zinc-200 text-xs font-bold"
                >
                  새 계정 가입
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 2. API Keys (Synced to Firebase account) */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-brand-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                API 키 설정 (계정 동기화)
              </h3>
            </div>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-50 dark:bg-emerald-950/60 text-brand-700 dark:text-emerald-300">
              {isNative ? 'Android 네이티브 호출' : '웹 JSONP 모드'}
            </span>
          </div>

          <div className="space-y-3">
            {/* Aladin TTBKey */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-600 dark:text-zinc-400">
                  알라딘 Open API (TTBKey)
                </label>
                <button
                  type="button"
                  disabled={testingAladin}
                  onClick={handleTestAladin}
                  className="text-[11px] font-semibold text-brand-600 dark:text-emerald-400"
                >
                  {testingAladin ? '테스트 중…' : '연결 테스트'}
                </button>
              </div>
              <div className="relative">
                <input
                  type={showTtb ? 'text' : 'password'}
                  value={ttbDraft}
                  onChange={(e) => setTtbDraft(e.target.value)}
                  placeholder="ttb..."
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowTtb((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400"
                  aria-label="TTBKey 보기 전환"
                >
                  {showTtb ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Gemini API Key */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-600 dark:text-zinc-400">
                  Gemini API 키 (토론 · 목차 정제 · OCR)
                </label>
                <button
                  type="button"
                  disabled={testingGemini}
                  onClick={handleTestGemini}
                  className="text-[11px] font-semibold text-violet-600 dark:text-violet-400"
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
                  className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowGemini((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400"
                  aria-label="Gemini 키 보기 전환"
                >
                  {showGemini ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Optional Web Proxy URL (only needed if web browser blocks JSONP) */}
            {!isNative && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-stone-500 dark:text-zinc-400">
                  (선택) 웹 브라우저용 알라딘 프록시 URL
                </label>
                <input
                  type="url"
                  value={proxyDraft}
                  onChange={(e) => setProxyDraft(e.target.value)}
                  placeholder="비워두면 공식 JSONP 사용 · Android 앱은 자동 네이티브 호출"
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-xs"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleSaveKeys}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold active:scale-[0.99] transition"
            >
              API 키 저장 및 계정 동기화
            </button>
          </div>
        </section>

        {/* 3. Theme Settings */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">화면 테마</h3>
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
                className={`py-2.5 rounded-xl text-xs font-bold flex flex-col items-center gap-1 border transition ${
                  settings.theme === mode
                    ? 'bg-brand-50 dark:bg-emerald-950/50 border-brand-500 text-brand-700 dark:text-emerald-300'
                    : 'bg-stone-50 dark:bg-zinc-950 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        </section>

        {/* 4. JSON Full Backup & Restore */}
        <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200/80 dark:border-zinc-800 p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
              전체 독서 기록 JSON 백업 / 복원
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400 mt-0.5">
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
              className="py-2.5 rounded-xl bg-stone-100 dark:bg-zinc-800 text-stone-800 dark:text-zinc-100 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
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
                  className="py-2 rounded-lg bg-brand-600 text-white text-xs font-bold"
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
                className="w-full text-[11px] text-stone-500 pt-0.5"
              >
                취소
              </button>
            </div>
          )}
        </section>
      </div>
    </BottomSheet>
  );
};

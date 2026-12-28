import React, { useEffect, useRef, useState } from 'react';
import { Clapperboard, ExternalLink, Loader2, LogIn } from 'lucide-react';

/** 왓챠피디아 웹(한국어) 홈 */
export const WATCHA_HOME_URL = 'https://pedia.watcha.com/ko';
/** 왓챠피디아 브랜드 컬러 (활성 탭 아이콘·라벨, 앱·웹으로 열기 버튼) */
export const WATCHA_BRAND_COLOR = '#FF0558';
/** 일부 리소스가 오래 걸려 load 이벤트가 늦어져도 로딩 표시가 계속 남지 않도록 하는 안전 시간 */
const LOAD_FALLBACK_MS = 12000;

/** 새 APK에 추가된 네이티브 최상위 WebView 브리지 사용 가능 여부 */
function hasNativeWatcha(): boolean {
  try {
    return window.ReadingLogNative?.hasNativeWatcha?.() === true;
  } catch {
    return false;
  }
}

/**
 * 새 APK(`hasNativeWatcha() === true`)에서 보여 주는 카드.
 * - 탭에 진입할 때 한 번만 네이티브 왓챠피디아 화면을 자동으로 연다.
 * - 사용자가 네이티브 화면의 `← 독서로그`로 돌아오면 이 카드가 남아 있어
 *   언제든 다시 열거나 다른 탭으로 이동할 수 있다(렌더마다 재오픈하지 않음).
 */
const WatchaNativeCard: React.FC = () => {
  const autoOpenedRef = useRef(false);

  const openNative = () => {
    window.ReadingLogNative?.openWatchaNative?.(WATCHA_HOME_URL);
  };

  useEffect(() => {
    if (autoOpenedRef.current) return;
    autoOpenedRef.current = true;
    openNative();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0B0D10]">
      <div className="flex-1 overflow-y-auto px-4 py-6 flex items-center justify-center">
        <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0F1216] shadow-sm p-5 flex flex-col items-center text-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FF0558]/10 text-[#FF0558] flex items-center justify-center">
            <Clapperboard className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-extrabold text-zinc-900 dark:text-zinc-100">왓챠피디아</h2>
            <p className="text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              앱 안 전용 화면으로 열어요. 한 번 로그인하면 로그인 상태가 유지돼 별점·리뷰·보고 싶은 작품을 그대로 볼 수 있어요.
            </p>
          </div>
          <button
            type="button"
            onClick={openNative}
            className="w-full h-11 rounded-xl bg-[#FF0558] hover:bg-[#E0044E] text-white text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] transition"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            왓챠피디아 열기 (로그인 유지)
          </button>
          <a
            href={WATCHA_HOME_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 rounded-full text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1 whitespace-nowrap transition"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            외부 앱·웹으로 열기
          </a>
        </div>
      </div>
    </div>
  );
};

/**
 * 왓챠피디아 탭.
 * - 새 APK: 네이티브 최상위 WebView(`openWatchaNative`)로 열어 로그인 쿠키를 유지한다.
 * - 구버전 APK / 웹 브라우저: 기존 iframe 폴백.
 *   상단 슬림 1줄 바: 짧은 안내 문구 + 앱·웹으로 열기 버튼.
 *   왓챠피디아 iframe 화면 하단에 이미 홈·검색·로그인 탭이 있어서 상단 검색·홈 줄은 중복이라 두지 않는다.
 *   본문: pedia.watcha.com 을 그대로 띄우는 iframe (로그인 세션은 SameSite=Lax라
 *   크로스 오리진 iframe 안에서 공유되지 않으므로 로그인·별점 기록은 외부 열기로 안내)
 * - 높이는 App 셸(h-dvh) 안에서 남는 영역을 그대로 차지하고, 하단 탭 바(pb-tabbar)를
 *   제외한 만큼만 사용해 iframe이 탭 바에 가리지 않는다. (탭 바가 숨는 키보드 열림 중에는 pb-0)
 */
export const WatchaTab: React.FC = () => {
  const [loading, setLoading] = useState(true);

  // 왓챠피디아 페이지는 추적·광고 등 일부 리소스가 느려 iframe load 이벤트가 수 초 늦게 온다.
  // 그동안에는 본문을 가리지 않는 작은 로딩 필만 띄우고, load가 끝내 오지 않아도 안전 시간 뒤 해제한다.
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setLoading(false), LOAD_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (hasNativeWatcha()) {
    return <WatchaNativeCard />;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0B0D10]">
      {/* Slim 1-line bar: 안내 문구 + 앱·웹으로 열기 */}
      <div className="shrink-0 px-3 py-0.5 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0D10]/95 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <p className="min-w-0 flex-1 text-[11px] leading-none text-zinc-500 dark:text-zinc-400 whitespace-nowrap truncate">
          로그인·별점은 앱·웹에서
        </p>
        <a
          href={WATCHA_HOME_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 h-7 px-2.5 rounded-full bg-[#FF0558] hover:bg-[#E0044E] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap active:scale-95 transition"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          앱·웹으로 열기
        </a>
      </div>

      {/* Watcha Pedia web view */}
      <div className="relative flex-1 min-h-0 bg-white dark:bg-[#0B0D10]">
        <iframe
          src={WATCHA_HOME_URL}
          title="왓챠피디아"
          onLoad={() => setLoading(false)}
          allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="no-referrer-when-downgrade"
          className="absolute inset-0 w-full h-full border-0 bg-white dark:bg-[#0B0D10]"
        />

        {loading && (
          <>
            <div className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-[#FF0558]/70 animate-pulse" />
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
              <div className="flex items-center gap-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-700/80 px-3 py-1.5 shadow-lg">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF0558]" />
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  왓챠피디아 불러오는 중…
                </span>
              </div>
            </div>
          </>
        )}

        <span role="status" aria-live="polite" className="sr-only">
          {loading ? '왓챠피디아 불러오는 중' : '왓챠피디아 불러옴'}
        </span>
      </div>
    </div>
  );
};

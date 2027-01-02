import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import { resolveWatchaWebUrl } from '../../utils/watchaLink';

export { WATCHA_BRAND_COLOR, WATCHA_HOME_URL } from '../../utils/watchaLink';
/** 일부 리소스가 오래 걸려 load 이벤트가 늦어져도 로딩 표시가 계속 남지 않도록 하는 안전 시간 */
const LOAD_FALLBACK_MS = 12000;

/** 새 APK에 추가된 네이티브 최상위 WebView 브리지 사용 가능 여부 */
export function hasNativeWatcha(): boolean {
  try {
    return window.ReadingLogNative?.hasNativeWatcha?.() === true;
  } catch {
    return false;
  }
}

/**
 * 새 APK의 최상위 네이티브 왓챠피디아 오버레이를 바로 연다.
 * - 오버레이를 닫는 순간(`← 미디어로그`·뒤로가기) 미디어로그 WebView가 그대로 드러나야 하므로
 *   여기서는 탭 상태·히스토리·스크롤을 건드리지 않는다.
 * - `url`이 있으면 그 작품/검색 페이지로 이동한다(이미 왓챠피디아를 열어 둔 상태여도 이동).
 * - `url`이 없으면(하단 왓챠피디아 탭) 보던 화면을 그대로 두고 오버레이만 다시 보여준다.
 *   빈 문자열을 넘겨야 네이티브가 '직접 지정한 주소 없음'으로 구분한다.
 * - 브리지가 없는 구버전 APK / 웹 브라우저에서는 false를 돌려주고 iframe 탭으로 폴백한다.
 */
export function openNativeWatchaOverlay(url?: string): boolean {
  if (!hasNativeWatcha()) return false;
  try {
    const target = url && url.trim() ? url.trim() : '';
    window.ReadingLogNative?.openWatchaNative?.(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * 왓챠피디아 탭.
 * - 새 APK: App이 하단 왓챠피디아 탭 클릭 시 `openNativeWatchaOverlay()`로 최상위 WebView를 바로 열고
 *   탭은 직전 탭에 그대로 둔다(중간 안내 카드 화면 없음). 그래서 이 컴포넌트는 네이티브 환경에서 렌더되지 않는다.
 * - 구버전 APK / 웹 브라우저: 기존 iframe 폴백.
 *   상단 슬림 1줄 바: 짧은 안내 문구 + 앱·웹으로 열기 버튼.
 *   왓챠피디아 iframe 화면 하단에 이미 홈·검색·로그인 탭이 있어서 상단 검색·홈 줄은 중복이라 두지 않는다.
 *   본문: pedia.watcha.com 을 그대로 띄우는 iframe (로그인 세션은 SameSite=Lax라
 *   크로스 오리진 iframe 안에서 공유되지 않으므로 로그인·별점 기록은 외부 열기로 안내)
 * - 높이는 App 셸(h-dvh) 안에서 남는 영역을 그대로 차지하고, 하단 탭 바(pb-tabbar)를
 *   제외한 만큼만 사용해 iframe이 탭 바에 가리지 않는다. (탭 바가 숨는 키보드 열림 중에는 pb-0)
 */
interface WatchaTabProps {
  /**
   * 작품 상세의 '왓챠피디아' 칩 등에서 지정한 작품/검색 URL.
   * 없으면 왓챠피디아 홈을 띄운다(하단 탭으로 그냥 들어온 경우).
   */
  url?: string | null;
}

export const WatchaTab: React.FC<WatchaTabProps> = ({ url }) => {
  const [loading, setLoading] = useState(true);
  const targetUrl = resolveWatchaWebUrl(url);

  // 작품 상세에서 특정 작품 주소로 넘어온 경우 등 화면에 띄울 주소가 바뀌면 로딩 표시를 다시 켠다.
  useEffect(() => {
    setLoading(true);
  }, [targetUrl]);

  // 왓챠피디아 페이지는 추적·광고 등 일부 리소스가 느려 iframe load 이벤트가 수 초 늦게 온다.
  // 그동안에는 본문을 가리지 않는 작은 로딩 필만 띄우고, load가 끝내 오지 않아도 안전 시간 뒤 해제한다.
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setLoading(false), LOAD_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (hasNativeWatcha()) {
    // 네이티브에서는 App이 오버레이를 직접 연다. 혹시 렌더되더라도 안내 카드 화면은 두지 않는다.
    return null;
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0B0D10]">
      {/* Slim 1-line bar: 안내 문구 + 앱·웹으로 열기 */}
      <div className="shrink-0 px-3 py-0.5 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0B0D10]/95 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <p className="min-w-0 flex-1 text-[11px] leading-none text-zinc-500 dark:text-zinc-400 whitespace-nowrap truncate">
          로그인·별점은 앱·웹에서
        </p>
        <a
          href={targetUrl}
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
          key={targetUrl}
          src={targetUrl}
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

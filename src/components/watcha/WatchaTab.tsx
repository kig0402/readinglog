import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';

/** 왓챠피디아 웹(한국어) 홈 */
export const WATCHA_HOME_URL = 'https://pedia.watcha.com/ko';
/** 왓챠피디아 브랜드 컬러 (활성 탭 아이콘·라벨, 앱·웹으로 열기 버튼) */
export const WATCHA_BRAND_COLOR = '#FF0558';
/** 일부 리소스가 오래 걸려 load 이벤트가 늦어져도 로딩 표시가 계속 남지 않도록 하는 안전 시간 */
const LOAD_FALLBACK_MS = 12000;

/**
 * 왓챠피디아 탭.
 * - 상단 슬림 1줄 바: 짧은 안내 문구 + 앱·웹으로 열기 버튼.
 *   왓챠피디아 iframe 화면 하단에 이미 홈·검색·로그인 탭이 있어서 상단 검색·홈 줄은 중복이라 두지 않는다.
 * - 본문: pedia.watcha.com 을 그대로 띄우는 iframe (로그인 세션은 SameSite=Lax라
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

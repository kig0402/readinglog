import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Home, Loader2, Search } from 'lucide-react';

/** 왓챠피디아 웹(한국어) 홈 */
export const WATCHA_HOME_URL = 'https://pedia.watcha.com/ko';
/** 왓챠피디아 검색 결과 URL prefix (검색어는 encodeURIComponent로 붙인다) */
export const WATCHA_SEARCH_URL_PREFIX = 'https://pedia.watcha.com/ko/search?query=';
/** 왓챠피디아 브랜드 컬러 (활성 탭 아이콘·라벨, 앱·웹으로 열기 버튼) */
export const WATCHA_BRAND_COLOR = '#FF0558';
/** 일부 리소스가 오래 걸려 load 이벤트가 늦어져도 로딩 표시가 계속 남지 않도록 하는 안전 시간 */
const LOAD_FALLBACK_MS = 12000;

export function buildWatchaSearchUrl(query: string): string {
  return `${WATCHA_SEARCH_URL_PREFIX}${encodeURIComponent(query.trim())}`;
}

/**
 * 왓챠피디아 탭.
 * - 상단 콤팩트 검색/컨트롤 바: 홈 · 검색 입력(책·영화·시리즈) · 검색 · 앱·웹으로 열기
 * - 본문: pedia.watcha.com 을 그대로 띄우는 iframe (로그인 세션은 SameSite=Lax라
 *   크로스 오리진 iframe 안에서 공유되지 않으므로 로그인·별점 기록은 외부 열기로 안내)
 * - 높이는 App 셸(h-dvh) 안에서 남는 영역을 그대로 차지하고, 하단 탭 바(pb-tabbar)를
 *   제외한 만큼만 사용해 iframe이 탭 바에 가리지 않는다.
 */
export const WatchaTab: React.FC = () => {
  const [query, setQuery] = useState('');
  const [iframeUrl, setIframeUrl] = useState(WATCHA_HOME_URL);
  // 같은 URL을 다시 요청해도 iframe을 새로 불러오도록 remount용 key를 함께 증가시킨다.
  const [frameKey, setFrameKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const navigateTo = useCallback((url: string) => {
    setIframeUrl(url);
    setFrameKey((k) => k + 1);
    setLoading(true);
  }, []);

  // 왓챠피디아 페이지는 추적·광고 등 일부 리소스가 느려 iframe load 이벤트가 수 초 늦게 온다.
  // 그동안에는 본문을 가리지 않는 작은 로딩 필만 띄우고, load가 끝내 오지 않아도 안전 시간 뒤 해제한다.
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setLoading(false), LOAD_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [loading, frameKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      inputRef.current?.focus();
      return;
    }
    navigateTo(buildWatchaSearchUrl(q));
    // 키보드를 닫아 하단 탭 바가 다시 보이게 한다.
    inputRef.current?.blur();
  };

  const handleHome = () => {
    setQuery('');
    navigateTo(WATCHA_HOME_URL);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-[#0B0D10]">
      {/* Compact search / control bar */}
      <div className="shrink-0 px-3 pt-1.5 pb-1.5 space-y-1.5 bg-white/95 dark:bg-[#0B0D10]/95 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <form onSubmit={handleSubmit} className="flex items-center gap-1.5" role="search">
          <button
            type="button"
            onClick={handleHome}
            aria-label="왓챠피디아 홈"
            title="왓챠피디아 홈"
            className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center bg-zinc-100 dark:bg-zinc-800/90 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 active:scale-95 transition"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-zinc-500 pointer-events-none" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="책·영화·시리즈 검색"
              aria-label="왓챠피디아 검색"
              enterKeyHint="search"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              className="w-full h-9 pl-8 pr-2 rounded-xl bg-zinc-100 dark:bg-zinc-800/90 text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none focus:ring-2 focus:ring-[#FF0558]/45 transition"
            />
          </div>

          <button
            type="submit"
            className="h-9 px-3 shrink-0 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-[12px] font-bold whitespace-nowrap hover:opacity-90 active:scale-95 transition"
          >
            검색
          </button>
        </form>

        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-[10px] leading-[1.3] text-zinc-500 dark:text-zinc-400">
            로그인·별점 기록은 ‘앱·웹으로 열기’로 이용하세요
          </p>
          <a
            href={iframeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 h-7 px-2.5 rounded-full bg-[#FF0558] hover:bg-[#E0044E] text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap active:scale-95 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            앱·웹으로 열기
          </a>
        </div>
      </div>

      {/* Watcha Pedia web view */}
      <div className="relative flex-1 min-h-0 bg-white dark:bg-[#0B0D10]">
        <iframe
          key={frameKey}
          src={iframeUrl}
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

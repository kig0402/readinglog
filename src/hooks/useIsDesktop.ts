import { useEffect, useState } from 'react';

/** PC 3단 패널 레이아웃을 적용하는 최소 폭(px). 이보다 좁으면 기존 모바일 레이아웃 그대로. */
export const DESKTOP_3PANE_QUERY = '(min-width: 1024px)';

function readMatch(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(DESKTOP_3PANE_QUERY).matches;
}

/**
 * 데스크톱(≥1024px) 여부.
 * - 창 크기 변경·회전에도 즉시 반응한다.
 * - 모바일(<1024px)에서는 항상 false라 기존 레이아웃이 한 줄도 달라지지 않는다.
 */
export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(readMatch);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_3PANE_QUERY);
    const sync = () => setIsDesktop(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', sync);
    else if (typeof mq.addListener === 'function') mq.addListener(sync);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', sync);
      else if (typeof mq.removeListener === 'function') mq.removeListener(sync);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);

  return isDesktop;
}

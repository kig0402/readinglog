import { useEffect, useState } from 'react';
import { FontSizeMode, ThemeMode } from '../types/reading';

const FONT_SIZE_PX: Record<FontSizeMode, string> = {
  normal: '16px',
  large: '17.5px',
  xlarge: '19.5px',
};

export function useTheme(mode: ThemeMode, fontSize: FontSizeMode = 'normal') {
  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = mode === 'dark' || (mode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const bgHex = isDark ? '#0B0D10' : '#FFFFFF';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', bgHex);
    }

    // Sync Android status/nav bar color if running in ReadingLog native APK
    try {
      window.ReadingLogNative?.setSystemTheme?.(isDark, bgHex);
    } catch {
      // Ignore outside native WebView
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.style.fontSize = FONT_SIZE_PX[fontSize] || '16px';
  }, [fontSize]);

  return { isDark };
}

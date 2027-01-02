import { useEffect, useState } from 'react';
import { FontSizeMode, ThemeMode } from '../types/reading';

const FONT_SIZE_PX: Record<FontSizeMode, string> = {
  normal: '16px',
  large: '17.5px',
  xlarge: '19.5px',
};

const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';
const DARK_BG = '#0B0D10';
const LIGHT_BG = '#FFFFFF';

function readSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(SYSTEM_DARK_QUERY).matches;
}

export function useTheme(mode: ThemeMode, fontSize: FontSizeMode = 'normal') {
  const [systemDark, setSystemDark] = useState<boolean>(readSystemDark);

  useEffect(() => {
    const mq = window.matchMedia(SYSTEM_DARK_QUERY);
    const sync = () => setSystemDark(mq.matches);
    sync();

    // 최신 브라우저·WebView는 addEventListener('change'), 구형 WebView만 쓰는 addListener도 폴백으로 건다.
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
    } else if (typeof mq.addListener === 'function') {
      mq.addListener(sync);
    }

    // Android WebView는 앱이 백그라운드에 있는 동안 OS 테마가 바뀌면 change 이벤트를 놓친다.
    // 앱이 다시 보이거나(focus·visibilitychange·pageshow) 네이티브가 알려 줄 때마다 OS 테마를 다시 읽는다.
    const resync = () => setSystemDark(readSystemDark());
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') resync();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', resync);
    window.addEventListener('pageshow', resync);

    // 새 APK: onConfigurationChanged / onResume 에서 OS 야간모드 여부를 직접 알려 준다.
    // WebView의 matchMedia 값이 아직 갱신되지 않았어도 네이티브가 준 값을 우선한다.
    const applyNative = (isNight?: boolean) => {
      setSystemDark(typeof isNight === 'boolean' ? isNight : readSystemDark());
    };
    window.__medialogApplySystemTheme = applyNative;

    return () => {
      if (typeof mq.removeEventListener === 'function') {
        mq.removeEventListener('change', sync);
      } else if (typeof mq.removeListener === 'function') {
        mq.removeListener(sync);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', resync);
      window.removeEventListener('pageshow', resync);
      if (window.__medialogApplySystemTheme === applyNative) {
        delete window.__medialogApplySystemTheme;
      }
    };
  }, []);

  const isDark = mode === 'dark' || (mode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    // color-scheme을 명시해야 Android WebView의 자동 다크 변환이 수동 '라이트' 고정 화면을
    // 임의로 어둡게 덮지 않고, 스크롤바·기본 폼 컨트롤도 테마 색을 따른다.
    root.style.colorScheme = isDark ? 'dark' : 'light';

    const bgHex = isDark ? DARK_BG : LIGHT_BG;
    // theme-color 메타가 media 조건별로 여러 개면 첫 번째만 바꿔도 실제 적용 값은 다른 메타가 된다.
    // 조건과 무관하게 모든 theme-color 메타를 현재 테마 색으로 맞춘다.
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', bgHex);
    });

    // Sync Android status/nav bar color if running in MediaLog native APK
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

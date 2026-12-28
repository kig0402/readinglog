import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { BackNavController } from '../utils/backNavigation';

const BackNavContext = createContext<BackNavController | null>(null);

export const BackNavProvider: React.FC<{
  controller: BackNavController;
  children: React.ReactNode;
}> = ({ controller, children }) => (
  <BackNavContext.Provider value={controller}>{children}</BackNavContext.Provider>
);

export function useBackNav(): BackNavController {
  const nav = useContext(BackNavContext);
  if (!nav) {
    throw new Error('useBackNav must be used inside BackNavProvider');
  }
  return nav;
}

/** Creates the app-wide history controller and keeps its listener attached. */
export function useBackNavController(): BackNavController {
  const [nav] = useState(() => new BackNavController());
  useEffect(() => {
    nav.start();
    return () => nav.stop();
  }, [nav]);
  return nav;
}

/**
 * Declaratively binds a boolean UI layer (sheet/modal/sub view) to the back stack.
 * When `active` turns true a history entry is pushed; when it turns false through
 * the UI (close button, backdrop, save, ...) the matching history entry is popped;
 * when the user swipes back, `onBack` is called to close the layer.
 */
export function useBackLayer(active: boolean, onBack: () => void): void {
  const nav = useBackNav();
  const token = useId();
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (active) {
      nav.cancelPop(token);
      if (!nav.has(token)) {
        nav.pushLayer(token, () => onBackRef.current());
      }
    } else if (nav.has(token)) {
      nav.requestPop(token);
    }
  }, [active, nav, token]);

  useEffect(() => {
    return () => {
      if (nav.has(token)) nav.requestPop(token);
    };
  }, [nav, token]);
}

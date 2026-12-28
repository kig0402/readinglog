export const BACK_HISTORY_KEY = '__readinglogBack';

export interface BackNavState {
  sid: string;
  depth: number;
}

type BackHistoryState = { [BACK_HISTORY_KEY]?: BackNavState } | null;

interface BackLayer {
  token: string;
  onBack: () => void;
}

/**
 * Keeps an in-app layer stack (sheets, modals, sub views, open book, tab history)
 * in sync with the browser history stack so that Android's edge swipe / back gesture
 * (WebView `goBack()`) closes exactly the top-most layer.
 *
 * Invariant: `stack.length` always equals the depth of the current history entry
 * (the initial page load is depth 0). Every pushed layer adds exactly one history
 * entry, and layers are only removed from the top via `history.go(-n)`.
 */
export class BackNavController {
  private stack: BackLayer[] = [];
  private readonly sid: string;
  private readonly win: Window;
  private tokenSeq = 0;
  private pendingTargetLength: number | null = null;
  private pendingTimer: number | null = null;
  private pendingPops = new Set<string>();
  private popTimer: number | null = null;
  private settleCallbacks: Array<() => void> = [];
  private listening = false;
  private normalized = false;
  private readonly fallbackMs: number;

  constructor(win: Window = window, options?: { fallbackMs?: number }) {
    this.win = win;
    this.sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.fallbackMs = options?.fallbackMs ?? 400;
  }

  private readonly handlePopState = (event: PopStateEvent) => {
    this.onPopState((event.state ?? null) as BackHistoryState);
  };

  nextToken(prefix = 'layer'): string {
    this.tokenSeq += 1;
    return `${prefix}:${this.tokenSeq}`;
  }

  start(): void {
    if (this.listening) return;
    this.listening = true;
    this.win.addEventListener('popstate', this.handlePopState);

    // If the page was reloaded while a pushed entry was current, go back to the
    // base entry so that a single back swipe later exits the app cleanly.
    // (Guarded so React StrictMode's mount/unmount/mount only does this once.)
    if (!this.normalized) {
      this.normalized = true;
      const current = this.win.history.state as BackHistoryState;
      const info = current && current[BACK_HISTORY_KEY];
      if (info && typeof info.depth === 'number' && info.depth > 0) {
        try {
          this.win.history.go(-info.depth);
        } catch {
          // Ignore history errors
        }
      }
    }
  }

  stop(): void {
    if (this.listening) {
      this.listening = false;
      this.win.removeEventListener('popstate', this.handlePopState);
    }
    this.clearTimers();
  }

  size(): number {
    return this.stack.length;
  }

  has(token: string): boolean {
    return this.stack.some((layer) => layer.token === token);
  }

  indexOf(token: string): number {
    return this.stack.findIndex((layer) => layer.token === token);
  }

  isTop(token: string): boolean {
    return this.stack.length > 0 && this.stack[this.stack.length - 1].token === token;
  }

  getTokens(): string[] {
    return this.stack.map((layer) => layer.token);
  }

  /** Adds a new history entry and registers its back handler. */
  pushLayer(token: string, onBack: () => void): void {
    this.stack.push({ token, onBack });
    this.writeState('push', this.stack.length);
  }

  /**
   * Replaces the current top history entry and its handler, keeping the same depth.
   * Used when one layer hands off directly to another (e.g. search -> book).
   */
  replaceTop(token: string, onBack: () => void): void {
    if (this.stack.length === 0) {
      this.pushLayer(token, onBack);
      return;
    }
    this.stack[this.stack.length - 1] = { token, onBack };
    this.writeState('replace', this.stack.length);
  }

  /**
   * UI-initiated close: removes the given layer and every layer above it
   * through a single history traversal.
   */
  closeLayer(token: string): boolean {
    const index = this.indexOf(token);
    if (index < 0) return false;
    this.goToLength(index);
    return true;
  }

  /** Closes the top layer by moving history back one entry. */
  closeTop(): boolean {
    if (this.stack.length === 0) return false;
    this.goToLength(this.stack.length - 1);
    return true;
  }

  /**
   * Closes all layers above `index` and calls `onSettled` once the history
   * traversal has finished (used before a tab switch).
   */
  closeAbove(index: number, onSettled?: () => void): void {
    const targetLength = Math.max(0, Math.min(index + 1, this.stack.length));
    if (this.stack.length <= targetLength) {
      onSettled?.();
      return;
    }
    if (onSettled) this.settleCallbacks.push(onSettled);
    this.goToLength(targetLength);
  }

  cancelPop(token: string): void {
    this.pendingPops.delete(token);
  }

  /**
   * Used by declarative hook layers: the UI state for `token` became inactive
   * (or its component unmounted), so the matching history entry should be popped.
   * Requests within the same tick are batched into one history traversal.
   */
  requestPop(token: string): void {
    if (!this.has(token)) return;
    this.pendingPops.add(token);
    if (this.popTimer !== null) return;
    this.popTimer = this.win.setTimeout(() => {
      this.popTimer = null;
      this.flushPops();
    }, 0);
  }

  private flushPops(): void {
    if (this.pendingTargetLength !== null) {
      // A history traversal is already in flight; re-check after it settles.
      this.schedulePopFlush();
      return;
    }
    if (this.pendingPops.size === 0) return;

    let minIndex = Infinity;
    for (const token of this.pendingPops) {
      const index = this.indexOf(token);
      if (index >= 0 && index < minIndex) minIndex = index;
    }
    this.pendingPops.clear();
    if (minIndex === Infinity) return;
    if (minIndex >= this.stack.length) return;
    this.goToLength(minIndex);
  }

  private schedulePopFlush(): void {
    if (this.popTimer !== null) return;
    this.popTimer = this.win.setTimeout(() => {
      this.popTimer = null;
      this.flushPops();
    }, 0);
  }

  private goToLength(targetLength: number): void {
    const delta = this.stack.length - targetLength;
    if (delta <= 0) return;
    this.pendingTargetLength = targetLength;
    this.clearPendingTimer();
    this.pendingTimer = this.win.setTimeout(() => {
      // Safety net: if history.go() did not produce a popstate (e.g. history
      // depth was insufficient), still reconcile the in-app stack.
      this.pendingTimer = null;
      if (this.pendingTargetLength === targetLength) {
        this.reconcile(targetLength);
      }
    }, this.fallbackMs);

    try {
      this.win.history.go(-delta);
    } catch {
      this.clearPendingTimer();
      this.pendingTargetLength = null;
      this.reconcile(targetLength);
    }
  }

  private onPopState(state: BackHistoryState): void {
    const info = state && state[BACK_HISTORY_KEY];
    let targetDepth = 0;
    if (info && info.sid === this.sid && typeof info.depth === 'number') {
      targetDepth = Math.max(0, Math.floor(info.depth));
    }

    this.clearPendingTimer();
    this.pendingTargetLength = null;

    if (targetDepth > this.stack.length) {
      // Forward navigation into a history entry we no longer own: snap back.
      try {
        this.win.history.go(this.stack.length - targetDepth);
      } catch {
        // Ignore history errors
      }
      return;
    }

    this.reconcile(targetDepth);
  }

  private reconcile(targetDepth: number): void {
    this.pendingTargetLength = null;
    const boundedDepth = Math.max(0, targetDepth);
    while (this.stack.length > boundedDepth) {
      const layer = this.stack.pop()!;
      try {
        layer.onBack();
      } catch (err) {
        console.error(err);
      }
    }

    if (this.settleCallbacks.length > 0) {
      const callbacks = this.settleCallbacks.splice(0);
      for (const cb of callbacks) {
        try {
          cb();
        } catch (err) {
          console.error(err);
        }
      }
    }

    if (this.pendingPops.size > 0) {
      this.schedulePopFlush();
    }
  }

  private writeState(kind: 'push' | 'replace', depth: number): void {
    const state: { [BACK_HISTORY_KEY]: BackNavState } = {
      [BACK_HISTORY_KEY]: { sid: this.sid, depth },
    };
    try {
      if (kind === 'push') {
        this.win.history.pushState(state, '');
      } else {
        this.win.history.replaceState(state, '');
      }
    } catch {
      // Ignore history errors (e.g. sandboxed contexts)
    }
  }

  private clearPendingTimer(): void {
    if (this.pendingTimer !== null) {
      this.win.clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearPendingTimer();
    if (this.popTimer !== null) {
      this.win.clearTimeout(this.popTimer);
      this.popTimer = null;
    }
  }
}

import { useCallback, useEffect, useRef, useState } from 'react';

export type OverlayScreenId = 'menu' | 'coop' | 'grimoire' | 'lab';

interface StackEntry {
  id: OverlayScreenId;
  returnFocusTo: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'a[href]:not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ');

export function getFocusableElements(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  });
}

function focusElementSafely(el: HTMLElement | null | undefined) {
  if (!el || !el.isConnected) return false;
  try {
    el.focus({ preventScroll: false });
    return document.activeElement === el;
  } catch {
    return false;
  }
}

/**
 * Spatial/linear neighbor navigation for keyboard arrows & gamepad D-pad/stick.
 * Falls back cleanly to linear order inside vertical lists/menus.
 */
function moveFocusInContainer(container: HTMLElement, dir: 'up' | 'down' | 'left' | 'right') {
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  const curIdx = active ? focusables.indexOf(active) : -1;
  if (curIdx === -1) {
    focusElementSafely(focusables[0]);
    return;
  }

  // If the current element is an <input type="range"> or text input, let Left/Right adjust value naturally
  if (
    active &&
    (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
    (dir === 'left' || dir === 'right')
  ) {
    return;
  }

  const curRect = active!.getBoundingClientRect();
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of focusables) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    let primary = 0;
    let secondary = 0;
    if (dir === 'up') {
      if (dy >= -4) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    } else if (dir === 'down') {
      if (dy <= 4) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (dir === 'left') {
      if (dx >= -4) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else {
      if (dx <= 4) continue;
      primary = dx;
      secondary = Math.abs(dy);
    }

    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    focusElementSafely(bestEl);
    return;
  }

  // Intentional wrap at list edges for vertical menus
  if (dir === 'down' || dir === 'right') {
    focusElementSafely(focusables[(curIdx + 1) % focusables.length]);
  } else {
    focusElementSafely(focusables[(curIdx - 1 + focusables.length) % focusables.length]);
  }
}

/**
 * Game UI/UX Screen Stack + Focus Trap + Focus Restore + Keyboard/Gamepad Navigation.
 * - Replaces fragile boolean modal flags with an explicit stack.
 * - Automatically focuses the first control (or [data-default-focus]) on open.
 * - Traps Tab / Shift+Tab inside the top overlay so focus never escapes behind modals.
 * - Restores focus to the triggering control when popping back to a lower screen.
 * - Supports Gamepad D-pad/stick + A (activate) + B (pop/back) for UI menus only.
 */
export function useScreenStack() {
  const [stack, setStack] = useState<StackEntry[]>([]);
  const containerRefs = useRef<Partial<Record<OverlayScreenId, HTMLElement | null>>>({});
  const pendingRestoreRef = useRef<HTMLElement | null>(null);

  const topScreen: OverlayScreenId | null = stack.length > 0 ? stack[stack.length - 1].id : null;
  const isModalTop = topScreen === 'grimoire' || topScreen === 'lab';
  const hasOverlay = topScreen !== null;

  const registerContainer = useCallback(
    (id: OverlayScreenId) => (el: HTMLElement | null) => {
      containerRefs.current[id] = el;
    },
    []
  );

  const pushScreen = useCallback((id: OverlayScreenId, triggerEl?: HTMLElement | null) => {
    const returnEl =
      triggerEl ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setStack((prev) => {
      const filtered = prev.filter((item) => item.id !== id);
      return [...filtered, { id, returnFocusTo: returnEl }];
    });
  }, []);

  const replaceTopScreen = useCallback((id: OverlayScreenId, triggerEl?: HTMLElement | null) => {
    const fallbackEl =
      triggerEl ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setStack((prev) => {
      const inheritedReturn = prev.length > 0 ? prev[prev.length - 1].returnFocusTo : fallbackEl;
      const base = prev.slice(0, Math.max(0, prev.length - 1)).filter((item) => item.id !== id);
      return [...base, { id, returnFocusTo: inheritedReturn }];
    });
  }, []);

  const popScreen = useCallback(() => {
    setStack((prev) => {
      if (prev.length === 0) return prev;
      const popped = prev[prev.length - 1];
      pendingRestoreRef.current = popped.returnFocusTo;
      return prev.slice(0, -1);
    });
  }, []);

  const clearScreens = useCallback(() => {
    setStack((prev) => {
      if (prev.length === 0) return prev;
      pendingRestoreRef.current = prev[0].returnFocusTo;
      return [];
    });
  }, []);

  const toggleScreen = useCallback((id: OverlayScreenId, triggerEl?: HTMLElement | null) => {
    const returnEl =
      triggerEl ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setStack((prev) => {
      const top = prev[prev.length - 1];
      if (top && top.id === id) {
        pendingRestoreRef.current = top.returnFocusTo;
        return prev.slice(0, -1);
      }
      // For side drawers/popovers (menu, coop), swap cleanly at root level so overlays don't collide
      if (id === 'menu' || id === 'coop') {
        const preservedReturn =
          prev.length === 1 && (prev[0].id === 'menu' || prev[0].id === 'coop')
            ? returnEl
            : returnEl;
        return [{ id, returnFocusTo: preservedReturn }];
      }
      return [...prev.filter((item) => item.id !== id), { id, returnFocusTo: returnEl }];
    });
  }, []);

  const isScreenOpen = useCallback(
    (id: OverlayScreenId) => stack.some((entry) => entry.id === id),
    [stack]
  );

  // Focus management whenever the top screen changes:
  // - If an overlay is on top: focus its [data-default-focus] or first focusable control.
  // - If stack popped down to HUD (or lower layer): restore focus to the saved return element.
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      if (topScreen) {
        const container = containerRefs.current[topScreen];
        if (container) {
          const preferred = container.querySelector<HTMLElement>('[data-default-focus]');
          const focusables = getFocusableElements(container);
          const restore = pendingRestoreRef.current;
          pendingRestoreRef.current = null;
          if (restore && container.contains(restore) && focusElementSafely(restore)) {
            return;
          }
          if (!focusElementSafely(preferred)) {
            focusElementSafely(focusables[0]);
          }
        }
      } else if (pendingRestoreRef.current) {
        const target = pendingRestoreRef.current;
        pendingRestoreRef.current = null;
        focusElementSafely(target);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [topScreen, stack.length]);

  // Keyboard Focus Trap + Escape Pop + Arrow Navigation inside active overlays
  useEffect(() => {
    if (!topScreen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const container = containerRefs.current[topScreen];

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        popScreen();
        return;
      }

      if (!container) return;

      if (e.key === 'Tab') {
        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            focusElementSafely(last);
          }
        } else {
          if (!active || active === last || !container.contains(active)) {
            e.preventDefault();
            focusElementSafely(first);
          }
        }
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        const active = document.activeElement as HTMLElement | null;
        // Let native <select> dropdowns handle arrows when focused
        if (active?.tagName === 'SELECT') return;
        const dir =
          e.key === 'ArrowUp'
            ? 'up'
            : e.key === 'ArrowDown'
              ? 'down'
              : e.key === 'ArrowLeft'
                ? 'left'
                : 'right';
        if (
          active &&
          (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') &&
          (dir === 'left' || dir === 'right')
        ) {
          return;
        }
        e.preventDefault();
        moveFocusInContainer(container, dir);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [topScreen, popScreen]);

  // Gamepad UI Menu Navigation (ONLY active when a gamepad is connected and an overlay is open!)
  useEffect(() => {
    if (!topScreen || typeof navigator === 'undefined' || !navigator.getGamepads) return;

    let rafId = 0;
    let lastNavAt = 0;
    let prevA = false;
    let prevB = false;

    const pollGamepad = (now: number) => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        const container = containerRefs.current[topScreen];
        const axX = pad.axes[0] ?? 0;
        const axY = pad.axes[1] ?? 0;
        const dUp = pad.buttons[12]?.pressed || axY < -0.55;
        const dDown = pad.buttons[13]?.pressed || axY > 0.55;
        const dLeft = pad.buttons[14]?.pressed || axX < -0.55;
        const dRight = pad.buttons[15]?.pressed || axX > 0.55;

        if (container && now - lastNavAt > 190) {
          if (dUp) {
            moveFocusInContainer(container, 'up');
            lastNavAt = now;
          } else if (dDown) {
            moveFocusInContainer(container, 'down');
            lastNavAt = now;
          } else if (dLeft) {
            moveFocusInContainer(container, 'left');
            lastNavAt = now;
          } else if (dRight) {
            moveFocusInContainer(container, 'right');
            lastNavAt = now;
          }
        }

        const btnA = Boolean(pad.buttons[0]?.pressed);
        const btnB = Boolean(pad.buttons[1]?.pressed);
        if (btnA && !prevA) {
          const active = document.activeElement as HTMLElement | null;
          if (active && container?.contains(active)) {
            active.click();
          }
        }
        if (btnB && !prevB) {
          popScreen();
        }
        prevA = btnA;
        prevB = btnB;
      }
      rafId = requestAnimationFrame(pollGamepad);
    };

    const hasConnectedPad = () =>
      Array.from(navigator.getGamepads?.() || []).some((p) => p && p.connected);

    const startIfConnected = () => {
      if (!rafId && hasConnectedPad()) {
        rafId = requestAnimationFrame(pollGamepad);
      }
    };

    startIfConnected();
    window.addEventListener('gamepadconnected', startIfConnected);
    return () => {
      window.removeEventListener('gamepadconnected', startIfConnected);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [topScreen, popScreen]);

  return {
    stack,
    topScreen,
    isModalTop,
    hasOverlay,
    isScreenOpen,
    pushScreen,
    replaceTopScreen,
    popScreen,
    clearScreens,
    toggleScreen,
    registerContainer,
  };
}

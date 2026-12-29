import type React from 'react';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { clearWindowSelection, useGhostClickGuard } from '../../hooks/useGhostClickGuard';
import {
  PUSH_LONG_PRESS_DELAY_MS,
  PUSH_LONG_PRESS_GHOST_CLICK_MS,
  PUSH_LONG_PRESS_MOVE_THRESHOLD_PX,
} from './usePushRowLongPress';

/** Upper bound for keeping the pressed image in place while images around it load. */
export const EXPAND_ALL_HOLD_MAX_MS = 8000;
/** Click guard while the press is still held; shortened as soon as the release is seen. */
const HELD_CLICK_GUARD_MS = 10_000;

export interface ArticleImageExpandContextValue {
  /** Every image in the current article is expanded, regardless of the auto-load setting. */
  expandAll: boolean;
  /** Advertise the long press on collapsed buttons (article has 2+ images). */
  showHint: boolean;
  onExpandAll: (getAnchorEl: () => HTMLElement | null) => void;
  onPressRelease: () => void;
}

export const ArticleImageExpandContext = createContext<ArticleImageExpandContextValue | null>(null);

export interface ImageExpandLongPress {
  /** True from the moment the long press fires until the finger/button is released. */
  holding: boolean;
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLElement>) => void;
}

/**
 * Touch/pen/mouse long press for a collapsed image button.
 *
 * Firing replaces the pressed button with the expanded image while it is still held, so:
 * - the release may only reach the detached button (never `window`), hence listeners on both;
 * - the trailing click would hit the new image and open the lightbox, hence the click guard;
 * - the browser's own long-press menu would hit-test the new image, hence the contextmenu block.
 */
export function useImageExpandLongPress({
  enabled,
  onLongPress,
  onRelease,
}: {
  enabled: boolean;
  onLongPress: () => void;
  onRelease: () => void;
}): ImageExpandLongPress {
  const [holding, setHolding] = useState(false);
  const { arm: armClickGuard, disarm: disarmClickGuard } = useGhostClickGuard();
  const pressRef = useRef<{ isTouch: boolean; fire: () => void; dispose: () => void } | null>(null);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;
  const onReleaseRef = useRef(onRelease);
  onReleaseRef.current = onRelease;

  useEffect(() => () => pressRef.current?.dispose(), []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      pressRef.current?.dispose();
      if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;

      const button = e.currentTarget;
      const { pointerId, clientX, clientY } = e;
      let fired = false;

      const dispose = () => {
        clearTimeout(timer);
        window.removeEventListener('pointerdown', onNextPointerDown, true);
        window.removeEventListener('pointermove', onPointerMove, true);
        window.removeEventListener('contextmenu', onHeldContextMenu, true);
        for (const target of [window, button]) {
          target.removeEventListener('pointerup', onPointerEnd, true);
          target.removeEventListener('pointercancel', onPointerEnd, true);
        }
        if (pressRef.current === press) pressRef.current = null;
      };

      const finish = (released: boolean) => {
        dispose();
        if (!fired) return;
        if (released) {
          clearWindowSelection();
          armClickGuard(PUSH_LONG_PRESS_GHOST_CLICK_MS);
        } else {
          disarmClickGuard();
        }
        setHolding(false);
        onReleaseRef.current();
      };

      const fire = () => {
        if (fired) return;
        fired = true;
        clearTimeout(timer);
        clearWindowSelection();
        try {
          navigator.vibrate?.(12);
        } catch {
          // ignore unsupported haptics
        }
        armClickGuard(HELD_CLICK_GUARD_MS);
        setHolding(true);
        onLongPressRef.current();
      };

      // A second finger cancels a pending press. After firing it means the release was missed.
      const onNextPointerDown = () => finish(false);
      const onPointerMove = (ev: PointerEvent) => {
        if (fired || ev.pointerId !== pointerId) return;
        if (
          Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > PUSH_LONG_PRESS_MOVE_THRESHOLD_PX
        ) {
          finish(false);
        }
      };
      const onPointerEnd = (ev: Event) => {
        if ((ev as PointerEvent).pointerId === pointerId) finish(true);
      };
      const onHeldContextMenu = (ev: Event) => {
        if (!fired) return;
        ev.preventDefault();
        ev.stopPropagation();
      };

      const press = { isTouch: e.pointerType !== 'mouse', fire, dispose };
      const timer = setTimeout(fire, PUSH_LONG_PRESS_DELAY_MS);
      pressRef.current = press;
      window.addEventListener('pointerdown', onNextPointerDown, true);
      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('contextmenu', onHeldContextMenu, true);
      for (const target of [window, button]) {
        target.addEventListener('pointerup', onPointerEnd, true);
        target.addEventListener('pointercancel', onPointerEnd, true);
      }
    },
    [enabled, armClickGuard, disarmClickGuard],
  );

  // Android can report its own long press before our timer does.
  const onContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const press = pressRef.current;
    if (!press?.isTouch) return;
    e.preventDefault();
    e.stopPropagation();
    press.fire();
  }, []);

  return { holding, onPointerDown, onContextMenu };
}

const GESTURE_EVENTS = ['touchstart', 'pointerdown', 'wheel', 'keydown'] as const;

export interface HeldAnchor {
  realign: () => void;
  release: () => void;
}

/**
 * Keeps an element at its current offset inside `scroller` while content above it grows.
 * Ends on the next deliberate gesture, on any scroll this function did not cause, on
 * `release()`, or after `EXPAND_ALL_HOLD_MAX_MS`.
 *
 * `getEl` may return null while React is swapping the element; that realign is skipped.
 */
export function holdElementInPlace({
  scroller,
  content,
  getEl,
  onEnd,
}: {
  scroller: HTMLElement;
  content: HTMLElement | null;
  getEl: () => HTMLElement | null;
  onEnd: () => void;
}): HeldAnchor | null {
  const offsetInScroller = (el: HTMLElement) =>
    el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const startEl = getEl();
  if (!startEl) return null;
  const heldOffset = offsetInScroller(startEl);
  let expectedScrollTop = scroller.scrollTop;
  let ended = false;

  const realign = () => {
    const el = getEl();
    if (ended || !el?.isConnected) return;
    const drift = offsetInScroller(el) - heldOffset;
    if (Math.abs(drift) < 1) return;
    scroller.scrollTop = Math.max(0, scroller.scrollTop + drift);
    expectedScrollTop = scroller.scrollTop;
  };

  const release = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    observer?.disconnect();
    scroller.removeEventListener('scroll', onScroll);
    for (const type of GESTURE_EVENTS) window.removeEventListener(type, release, true);
    onEnd();
  };
  const onScroll = () => {
    if (Math.abs(scroller.scrollTop - expectedScrollTop) > 2) release();
  };

  const timer = setTimeout(release, EXPAND_ALL_HOLD_MAX_MS);
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(realign);
  if (content) observer?.observe(content);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  for (const type of GESTURE_EVENTS) {
    window.addEventListener(type, release, { capture: true, passive: true });
  }

  return { realign, release };
}

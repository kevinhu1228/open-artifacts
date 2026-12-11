/**
 * A tray above the tool bar (the pen's, the arrow's, the shapes'). Escape in
 * it puts the focus back on the tool bar button that opened it; a tool
 * picked from the keyboard in a menu can ask the next tray to take the focus.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { Card } from './chrome.tsx';

/** The tool bar button a tray belongs to (its `data-wb-opener`). */
export type TrayOpener = 'draw' | 'shapes';

/** Until when (ms, `performance.now()`) a tray that opens takes the focus. */
let focusTrayUntil = 0;
const FOCUS_TRAY_WITHIN_MS = 1000;

/** The tray that opens next, right after this, takes the focus (a tool picked from the keyboard). */
export function focusTrayOnOpen(): void {
  focusTrayUntil = performance.now() + FOCUS_TRAY_WITHIN_MS;
}

/** A tray above the bar. */
export function Tray({ label, opener, children }: { label: string; opener: TrayOpener; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (performance.now() > focusTrayUntil) return;
    focusTrayUntil = 0;
    ref.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
  }, []);
  return (
    <Card
      ref={ref}
      role="toolbar"
      aria-label={label}
      className="wb-tray"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        const button = document.querySelector<HTMLElement>(`.wb-fbar button[data-wb-opener="${opener}"], .wb-fbar [data-wb-opener="${opener}"] button`);
        if (button === null) return;
        event.preventDefault();
        button.focus();
      }}
    >
      {children}
    </Card>
  );
}

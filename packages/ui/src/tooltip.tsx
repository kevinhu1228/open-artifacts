import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactElement, type ReactNode, type RefObject } from 'react';
import { onApplePlatform, spokenShortcut } from './key-chord.ts';
import { isComposingKey } from './keys.ts';

/** Props of {@link Tooltip}. */
export interface TooltipProps {
  /** Tooltip text. */
  label: ReactNode;
  /** Optional keyboard shortcut, shown dimmed after the label. */
  shortcut?: string;
  /** Where the tooltip opens relative to its trigger. */
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** The trigger element; it must accept a ref and DOM props. */
  children: ReactElement<Record<string, unknown>>;
}

/**
 * A press on a tooltip leaves focus where it was: the tip floats over a
 * field or text being edited, and a stray click on it must not end that.
 */
export function keepFocusOnTipPress(event: MouseEvent<HTMLElement>): void {
  event.preventDefault();
}

/** What {@link useTipClosesOnDialogEscape} hands the tooltip's root and trigger. */
export interface TipDialogEscape {
  actionsRef: RefObject<BaseTooltip.Root.Actions | null>;
  /** The trigger's ref. */
  triggerRef: (node: HTMLElement | null) => void;
  onOpenChange: (open: boolean) => void;
}

/**
 * An open tooltip goes away at once when Escape is pressed inside a dialog
 * anywhere but on its own trigger: the dialog is closing, or uses the key.
 */
export function useTipClosesOnDialogEscape(): TipDialogEscape {
  const actionsRef = useRef<BaseTooltip.Root.Actions | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const doc = trigger.current?.ownerDocument;
    if (!open || doc === undefined) return;
    const onKey = (event: KeyboardEvent): void => {
      const from = event.target;
      if (event.key !== 'Escape' || isComposingKey(event) || !(from instanceof Element)) return;
      if (trigger.current?.contains(from) || from.closest('[role="dialog"], [role="alertdialog"]') === null) return;
      actionsRef.current?.close();
      actionsRef.current?.unmount();
    };
    doc.addEventListener('keydown', onKey, true);
    return () => doc.removeEventListener('keydown', onKey, true);
  }, [open]);
  const triggerRef = useCallback((node: HTMLElement | null) => {
    trigger.current = node;
  }, []);
  return { actionsRef, triggerRef, onOpenChange: setOpen };
}

/** Wraps any element with a hover tooltip. Put one {@link TooltipProvider} near the app root. */
export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  const escape = useTipClosesOnDialogEscape();
  return (
    <BaseTooltip.Root actionsRef={escape.actionsRef} onOpenChange={escape.onOpenChange}>
      <BaseTooltip.Trigger ref={escape.triggerRef} render={children} />
      <BaseTooltip.Portal>
        <BaseTooltip.Positioner side={side} sideOffset={6} className="z-[1000]">
          <BaseTooltip.Popup onMouseDown={keepFocusOnTipPress} className="rounded-md bg-fg px-2 py-1 text-xs text-surface shadow-popup data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 transition-opacity">
            {label}
            {shortcut ? (
              <>
                <span aria-hidden="true" className="ml-2 opacity-60">
                  {shortcut}
                </span>
                <span className="sr-only">{spokenShortcut(shortcut, onApplePlatform())}</span>
              </>
            ) : null}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

/** Shares hover delays between neighbouring tooltips. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <BaseTooltip.Provider delay={500} closeDelay={0}>
      {children}
    </BaseTooltip.Provider>
  );
}

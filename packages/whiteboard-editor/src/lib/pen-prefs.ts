/**
 * The viewer's own pen, kept in this browser between visits: its ink, the
 * pen's width, the arrow's color and weight, and the last colors of one's
 * own. Only what differs from the defaults is written; anything unreadable
 * reads as the default.
 */

import { DEFAULT_STROKE_WIDTH, HEX_COLOR_PATTERN, INK_COLOR_NAMES, MAX_ARROW_WEIGHT, MAX_PEN_WIDTH, type HexColor, type InkColor } from '@openartifactsai/whiteboard-core';

/** The browser storage key. */
export const PEN_PREFS_KEY = 'open-artifacts-whiteboard-pens';

/** How many colors of one's own are kept. */
export const OWN_INKS_KEPT = 3;

/** Pen widths offered as presets, px. */
export const PEN_WIDTH_PRESETS: readonly number[] = [1, 2, 4, 8];

/** The viewer's pen. */
export interface PenPrefs {
  /** Ink of new strokes: a named ink or a `#rrggbb`. */
  ink: InkColor;
  /** Width of new strokes, px. */
  penWidth: number;
  /** Weight of new arrows, px (`undefined`: the arrows' own default). */
  arrowWeight: number | undefined;
  /** Color of new arrows: a named ink or a `#rrggbb`. */
  arrowInk: InkColor;
  /** Colors of one's own, oldest first (at most {@link OWN_INKS_KEPT}). */
  ownInks: readonly HexColor[];
}

export const DEFAULT_PEN_PREFS: PenPrefs = { ink: 'ink', penWidth: DEFAULT_STROKE_WIDTH, arrowWeight: undefined, arrowInk: 'ink', ownInks: [] };

/** A stored size within 1…`max`, else `undefined`. */
function sizeWithin(value: unknown, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= max ? value : undefined;
}

/** A stored ink: a named ink or a `#rrggbb` (lower-cased), else `undefined`. */
function storedInk(value: unknown): InkColor | undefined {
  if (typeof value !== 'string') return undefined;
  const named = INK_COLOR_NAMES.find((name) => name === value);
  if (named !== undefined) return named;
  return HEX_COLOR_PATTERN.test(value) ? (value.toLowerCase() as HexColor) : undefined;
}

/** Stored colors of one's own: the `#rrggbb` among them (lower-cased, once each), the last {@link OWN_INKS_KEPT}. */
function storedOwnInks(value: unknown): HexColor[] {
  if (!Array.isArray(value)) return [];
  const inks: HexColor[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !HEX_COLOR_PATTERN.test(entry)) continue;
    const hex = entry.toLowerCase() as HexColor;
    if (!inks.includes(hex)) inks.push(hex);
  }
  return inks.slice(-OWN_INKS_KEPT);
}

/** `inks` with `hex` last (moved there when it was already in), the last {@link OWN_INKS_KEPT}. */
export function withOwnInk(inks: readonly HexColor[], hex: HexColor): HexColor[] {
  return [...inks.filter((entry) => entry !== hex), hex].slice(-OWN_INKS_KEPT);
}

/** The pen stored as `text` (what {@link penPrefsText} wrote); the defaults for what is missing or unreadable. */
export function readPenPrefs(text: string | null): PenPrefs {
  let stored: unknown;
  try {
    stored = text === null ? undefined : JSON.parse(text);
  } catch {
    return DEFAULT_PEN_PREFS;
  }
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return DEFAULT_PEN_PREFS;
  const fields = new Map<string, unknown>(Object.entries(stored));
  return {
    ink: storedInk(fields.get('ink')) ?? DEFAULT_PEN_PREFS.ink,
    penWidth: sizeWithin(fields.get('penPx'), MAX_PEN_WIDTH) ?? DEFAULT_PEN_PREFS.penWidth,
    arrowWeight: sizeWithin(fields.get('arrowPx'), MAX_ARROW_WEIGHT),
    arrowInk: storedInk(fields.get('arrowInk')) ?? DEFAULT_PEN_PREFS.arrowInk,
    ownInks: storedOwnInks(fields.get('ownInks')),
  };
}

/** What to store for `prefs`: only the fields that differ from the defaults; `null` when none do (nothing to keep). */
export function penPrefsText(prefs: PenPrefs): string | null {
  const kept: Record<string, string | number | readonly string[]> = {};
  if (prefs.ink !== DEFAULT_PEN_PREFS.ink) kept.ink = prefs.ink;
  if (prefs.penWidth !== DEFAULT_PEN_PREFS.penWidth) kept.penPx = prefs.penWidth;
  if (prefs.arrowWeight !== undefined) kept.arrowPx = prefs.arrowWeight;
  if (prefs.arrowInk !== DEFAULT_PEN_PREFS.arrowInk) kept.arrowInk = prefs.arrowInk;
  if (prefs.ownInks.length > 0) kept.ownInks = prefs.ownInks;
  return Object.keys(kept).length === 0 ? null : JSON.stringify(kept);
}

/** The pen kept in this browser (the defaults where storage is unavailable). */
export function loadPenPrefs(): PenPrefs {
  try {
    return readPenPrefs(globalThis.localStorage?.getItem(PEN_PREFS_KEY) ?? null);
  } catch {
    return DEFAULT_PEN_PREFS;
  }
}

/** Keeps `prefs` in this browser (drops the key when all are defaults). */
export function savePenPrefs(prefs: PenPrefs): void {
  try {
    const text = penPrefsText(prefs);
    if (text === null) globalThis.localStorage?.removeItem(PEN_PREFS_KEY);
    else globalThis.localStorage?.setItem(PEN_PREFS_KEY, text);
  } catch {
    /* storage may be unavailable */
  }
}

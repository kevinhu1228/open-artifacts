/** What the zoom readout tells a screen reader about the zoom keys. */

/** Which zoom keys the board has. */
export interface ZoomKeysOptions {
  /** Apple keyboards say Command; others write Ctrl. */
  apple: boolean;
  /** Single-key tool shortcuts are on, so Shift+1 and Shift+2 fit. */
  singleKeys: boolean;
  /** The browser's own zoom has the zoom keys. */
  browserZooms: boolean;
}

/**
 * The zoom keys in words, read as the zoom readout's description; `undefined` when the board has none of them (the
 * browser zooms and single keys are off).
 */
export function zoomKeysDescription({ apple, singleKeys, browserZooms }: ZoomKeysOptions): string | undefined {
  const fit = apple ? 'Shift 1 fit, Shift 2 zoom to selection' : 'Shift+1 fit, Shift+2 zoom to selection';
  if (browserZooms) return singleKeys ? `Zoom: ${fit}` : undefined;
  const parts = [apple ? 'Command 0 to 100%' : 'Ctrl+0 to 100%', ...(singleKeys ? [fit] : []), apple ? 'Command + / Command \u2212 step' : 'Ctrl and + / \u2212 step'];
  return `Zoom: ${parts.join(', ')}`;
}

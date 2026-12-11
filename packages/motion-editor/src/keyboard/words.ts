export const PLAY_PAUSE = 'Play or pause';
export const PAUSE = 'Pause';
export const PLAY_FASTER = 'Play, then faster';
export const FULL_SCREEN = 'Full screen';
export const MUTE = 'Mute or unmute';
export const backSeconds = (seconds: number): string => `Back ${seconds} s`;
export const forwardSeconds = (seconds: number): string => `Forward ${seconds} s`;
export const FRAME_BACK = 'Back one frame';
export const FRAME_FORWARD = 'Forward one frame';
export const TO_START = 'Back to the start';
export const TO_END = 'To the end';
export const NEXT_CHAPTER = 'Next chapter';
export const PREVIOUS_CHAPTER = 'Previous chapter';
export const TOGGLE_PANEL = 'Show or hide the panel';
export const SINGLE_KEY_SHORTCUTS = 'Single-key shortcuts';
/** What the single keys do, for the More menu's row: with the editing tools, T adds text; otherwise J, K and L play. */
export function letterKeysDescription(comments: boolean, text = false, shuttles = false): string {
  if (text) return 'F for full screen, T for text, and more';
  if (shuttles) return comments ? 'F for full screen, C for comments, J, K, and L to play' : 'F for full screen, J, K, and L to play';
  return comments ? 'F for full screen, C for comments' : 'F for full screen';
}

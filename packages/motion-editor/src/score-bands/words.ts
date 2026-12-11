import type { LaidBandName } from '@openartifactsai/motion-core';

export const MUSIC = 'Music';
export const musicTake = (take: number): string => `Music ${take}`;
export const EFFECTS = 'Sound effects';
export const MUSIC_REMOVED = 'Music removed';
export const EFFECTS_REMOVED = 'Sound effects removed';
export const MUSIC_MUTED = 'Music muted';
export const EFFECTS_MUTED = 'Sound effects muted';
export const MUSIC_RESTORED = 'Music restored';
export const EFFECTS_RESTORED = 'Sound effects restored';
export const bandSpan = (name: string, from: string, to: string): string => `${name}, ${from} to ${to}`;

export const VARIATION = 'Variation';
export const VOLUME = 'Volume';
export const NEW_VARIATIONS = 'New variations';
export const REMOVE = 'Remove';
export const RESTORE = 'Restore';
export const CLOSE = 'Close';
export const REMOVE_MUSIC = 'Remove music';
export const REMOVE_EFFECTS = 'Remove sound effects';
export const deleteVariation = (take: number): string => `Delete variation ${take}`;
export const variationDeleted = (take: number): string => `Variation ${take} deleted`;
export const variationSelected = (take: number): string => `Variation ${take} selected`;
export const variationBroken = (take: number, agent: string): string => `Variation ${take} can’t play, so variation 1 is playing. Ask ${agent} to fix it.`;
export const volumeSaid = (percent: number): string => `Volume ${percent}%`;
export const VARIATIONS_READY = 'New variations are ready';
export const NOTHING_SELECTED = 'Nothing selected';

/** The names of the steps on the undo list. */
export const UNDO_LABELS = {
  remove: 'Remove sound',
  restore: 'Restore sound',
  take: 'Music variation',
  volume: 'Sound volume',
  drop: 'Delete variation',
} as const;

export const bandName = (band: LaidBandName): string => (band === 'music' ? MUSIC : EFFECTS);
export const bandRemoved = (band: LaidBandName): string => (band === 'music' ? MUSIC_REMOVED : EFFECTS_REMOVED);
export const bandRestored = (band: LaidBandName): string => (band === 'music' ? MUSIC_RESTORED : EFFECTS_RESTORED);
export const bandMuted = (band: LaidBandName): string => (band === 'music' ? MUSIC_MUTED : EFFECTS_MUTED);
export const removeBand = (band: LaidBandName): string => (band === 'music' ? REMOVE_MUSIC : REMOVE_EFFECTS);

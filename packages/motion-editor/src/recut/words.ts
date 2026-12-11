const seconds = (value: number): string => String(Math.round(value * 10) / 10);

export const sceneLasts = (number: number, length: number): string => `Scene ${number} now lasts ${seconds(length)} seconds`;
export const sceneLastsWhy = (number: number, length: number, why: string): string => `${sceneLasts(number, length)}. ${why}`;
export const FLASH_SHORTER = 'Any shorter could flash too fast.';
export const VOICE_SHORTER = 'Any shorter would cut into the voiceover.';
export const VOICE_AT_SPEED = 'At this speed, the scene would be too short for its voiceover.';
export const FLASH_AT_DOUBLE = 'At double speed, this scene could flash too fast.';
export const UNCHECKED_AT_DOUBLE = 'This scene couldn’t be checked for flashing, so it can’t play at double speed.';
export const CHECKING_FLASH = 'Checking for flashing…';
export const STILL_CHECKING = 'Still checking this scene for flashing. Try again in a moment.';
export const voiceNeedsAt = (scene: string, minimum: number): string =>
  `${scene} can’t be shorter than ${seconds(minimum)} ${seconds(minimum) === '1' ? 'second' : 'seconds'}. Its voiceover needs the time.`;
/** A scene's length, with the speed it plays at when that is one of the offered speeds. */
export const lengthAtSpeed = (length: string, speed: number | null): string => (speed === null ? length : `${length}, ${new Intl.NumberFormat().format(speed)}× speed`);
export const VOICE_NO_LONGER_FITS = 'The voiceover no longer fits. You can undo or move a line.';
export const sceneRenamed = (number: number): string => `Scene ${number} renamed`;
export const LENGTH_CHANGE = 'Length change';
export const NAME_CHANGE = 'Name change';
export const tooShortAt = (scene: string, minimum: number): string =>
  `${scene} can’t be shorter than ${seconds(minimum)} seconds. Any shorter could flash too fast.`;
export const tooShortNow = (scene: string): string => `${scene} can’t be shorter. At this length, it could already flash too fast. Make it longer.`;
export const uncheckedAt = (scene: string, minimum: number): string =>
  `${scene} can’t be shorter than ${seconds(minimum)} seconds, because it couldn’t be checked for flashing.`;
export const UNCHECKED_NOW = 'This scene couldn’t be checked for flashing, so it can’t be any shorter.';
export const PAUSE_TO_SHORTEN = 'Pause the animation to make this scene shorter.';
export const lengthLapsed = (agent: string, scene: string): string =>
  `${agent} changed the length of ${scene === '' ? 'a scene' : scene}, so the one set by hand no longer applies.`;
export const overLimit = (agent: string): string =>
  `The lengths set by hand would take the animation past 5 minutes, so it plays at ${agent}’s lengths.`;
export const DRAG_LENGTH = 'Drag, or press the arrow keys, to change its length';
export const sceneLength = (number: number): string => `Length of scene ${number}`;
export const sceneLengthHint = (length: number): string => `${seconds(length)} s`;

export const TRANSITION = 'Transition';
export const TRANSITION_CHANGE = 'Transition change';
export const TRANSITION_UNDONE = 'Transition change undone';
export const TRANSITION_REDONE = 'Transition change redone';
export const agentsPick = (agent: string): string => `${agent}’s pick`;
export const ENTER_NAMES = { cut: 'Cut', fade: 'Fade', push: 'Push', wipe: 'Wipe', iris: 'Iris' } as const;
const over = (dur: number): string => `over ${seconds(dur)} ${seconds(dur) === '1' ? 'second' : 'seconds'}`;
const ENTER_SAYS = {
  fade: (scene: string, dur: number) => `${scene} fades in ${over(dur)}`,
  push: (scene: string, dur: number) => `${scene} pushes in ${over(dur)}`,
  wipe: (scene: string, dur: number) => `${scene} wipes in ${over(dur)}`,
  iris: (scene: string, dur: number) => `${scene} opens from a circle ${over(dur)}`,
} as const;
/** What a scene's entrance does, said: "Noon fades in over 0.6 seconds". */
export const enterSays = (scene: string, kind: keyof typeof ENTER_SAYS, dur: number): string => ENTER_SAYS[kind](scene, dur);
export const lostTransitions = (agent: string): string => `Transitions for scenes ${agent} changed or removed didn’t come back.`;

export const HIDE_SCENE = 'Hide scene';
export const SHOW_SCENE = 'Show scene';
export const sceneHidden = (name: string): string => `${name} hidden`;
export const sceneShown = (name: string): string => `${name} shown`;
export const UNDO = 'Undo';
export const HIDDEN_SCENES = 'Hidden scenes';
export const SHOW = 'Show';
export const showNamed = (name: string): string => `Show ${name}`;
export const showsAgain = (agent: string, name: string): string => `${agent} changed the edit, so ${name} shows again.`;
export const CANT_HIDE = 'This scene can’t be hidden.';
export const STILL_UPDATING = 'Still updating the edit. Try again in a moment.';

export const SPLIT_REJOINED = (agent: string): string => `${agent} changed the length of a scene you split, so it plays as one scene again.`;
export const TRIM_START = 'Start';
export const TRIM_END = 'End';
export const TRIM_RESET_START = 'Reset Start';
export const TRIM_RESET_END = 'Reset End';
export const TRIM_NOTE = 'Trimmed parts stay in the animation’s files.';
export const CANT_TRIM = 'This scene can’t be trimmed that far.';
export const TRIM = 'Trim';
export const TRIM_UNDONE = 'Trim undone';
export const TRIM_REDONE = 'Trim redone';
export const SPLIT_AT_PLAYHEAD = 'Split at playhead';
export const SPLIT_TIP = 'Cuts this scene in two at the playhead.';
export const SPLIT = 'Split';
export const SPLIT_WHY = {
  place: 'Put the playhead in this scene, at least half a second from either end.',
  wait: 'Still updating the edit. Try again in a moment.',
  other: 'This scene can’t be split.',
  near: 'Move the playhead further from this scene’s start or end.',
  short: 'This scene is too short to split.',
} as const;
export type SplitWhy = keyof typeof SPLIT_WHY;
export const SCENE_SPLIT = 'Scene split in two';
export const SPLIT_UNDONE = 'Split undone';
export const SPLIT_REDONE = 'Split redone';
export const SPLIT_STALE = 'This scene was edited after that split, so nothing changed.';
export const JOIN_PREVIOUS = 'Join with previous part';
export const JOIN_NEXT = 'Join with next part';
export const CANT_JOIN = 'These parts can’t be joined.';
export const JOIN_LATER = 'You can join parts once the agent has finished.';
export const JOIN = 'Join';
export const PARTS_JOINED = 'Parts joined';
export const JOIN_UNDONE = 'Join undone';
export const JOIN_REDONE = 'Join redone';
export const TRIM_START_HERE = 'Trim start to playhead';
export const TRIM_END_HERE = 'Trim end to playhead';
export const TRIM_HERE_WHY = 'Move the playhead inside this scene, away from its start and end.';
export const secondsIn = (value: number): string => `${seconds(value)} seconds into the scene`;
export const trimmedTo = (length: number): string => `Trimmed to ${seconds(length)} seconds`;
export const TRIM_STALE = 'This scene was edited after that trim, so nothing changed.';
export const JOIN_STALE = 'These parts were edited after that join, so nothing changed.';

export const foldStart = (length: string, scene: string): string => `${length} cut from the start of ${scene}`;
export const foldEnd = (length: string, scene: string): string => `${length} cut from the end of ${scene}`;
export const foldCut = (length: string): string => `${length} cut`;
export const foldFromStart = (scene: string): string => `From the start of ${scene}`;
export const foldFromEnd = (scene: string): string => `From the end of ${scene}`;
export const PUT_BACK = 'Put back';
export const FOLD_TOO_LONG = 'An animation can be 5 minutes at most, so this can’t go back in.';
export const foldAgentBusy = (agent: string): string => `You can put it back once ${agent} has finished.`;
export const CLOSE = 'Close';

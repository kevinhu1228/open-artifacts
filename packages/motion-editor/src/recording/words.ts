export const RECORD = 'Record';
export const RECORD_SCREEN_OR_CAMERA = 'Record your screen or camera, with your voice';
export const RECORD_SCREEN = 'Record your screen and voice';
export const RECORD_CAMERA = 'Record your camera and voice';
export const RECORD_AFTER_SCENE = 'Record after this scene';
export const ADD_RECORDING = 'Add recording';
export const PREPARING = 'Preparing the recording…';
export const SAVING = 'Saving…';
export const WAITING_FOR_AGENT = 'Waiting for the agent to finish…';
export const recordAfterAgent = (agent: string): string => `You can record once ${agent} has finished.`;
export const UNAVAILABLE = 'Recording isn’t available here.';
export const DIDNT_START = 'Recording didn’t start. Try again.';
export const WAIT_A_MOMENT = 'Wait a moment, then try recording again.';
export const CANT_PREPARE = 'This browser can’t prepare recordings, so this one wasn’t added. Record in Chrome, Edge, or Safari.';
export const TOO_LONG_TO_STORE = 'This recording is too long to store, so it wasn’t added. Record a shorter one.';
export const PREPARE_FAILED = 'The recording couldn’t be prepared. Try again, or discard it.';
export const UNREADABLE = 'The recording couldn’t be read, so it wasn’t added. Record it again.';
export const TOO_SHORT = 'The recording is too short to add. Record for at least a second.';
export const makeRoom = (why: string): string => `${why} Make room, then try again.`;
export const LONGER_THAN_ROOM = 'This recording is longer than the time left in this edit. Make room, then try again.';
export const NO_LONGER_FITS = 'The recording doesn’t fit in this edit any more. Make room, then try again.';
export const SAVE_FAILED = 'The recording couldn’t be saved. Try again, or discard it.';
export const NO_ROOM_TO_RESTORE = 'There’s no room in this edit to put the recording back.';
export const restoreBusy = (agent: string): string => `${agent} started working, so the recording wasn’t put back. Try again once ${agent} has finished.`;
export const CHANGED_SINCE = 'This recording has been changed since, so it stays in the edit.';
export const RESTORE_REDO = 'The recording couldn’t be put back. Press Redo, then Undo, to try again.';
export const RESTORE_UNDO = 'The recording couldn’t be put back. Press Undo, then Redo, to try again.';
export const BLOCKED: Record<'form' | 'scenes' | 'files' | 'length', string> = {
  form: 'This edit isn’t made of scenes now, so the recording can’t be added.',
  scenes: 'This edit has as many scenes as it can hold.',
  files: 'This edit has too many files to add a recording.',
  length: 'This edit is already 5 minutes long, the most it can be.',
};
export const STOP_RECORDING = 'Stop recording';
export const RECORDING_NOW = 'Recording';
export const CANCEL = 'Cancel';
export const DISCARD = 'Discard';
export const TRY_AGAIN = 'Try again';
export const DONE = 'Done';
export const CLOSE = 'Close';
export const FIRST_SCENE = 'Your recording is the first scene.';
export const addedAsScene = (number: number): string => `Added as scene ${number}.`;
export const recordingAdded = (number: number): string => `Recording added as scene ${number}`;
export const SILENT = 'Sound is off for videos here, so it was added without sound.';
export const VOICE_LOST = 'It was added without sound, because this browser or app can’t prepare it.';
export const askMakeAround = (agent: string): string => `Ask ${agent} to make an animation`;
export const askFitIn = (agent: string): string => `Ask ${agent} to fit it in`;
export const MOVE_FACE = 'Move face';
export const HIDE_FACE = 'Hide face';
export const SHOW_FACE = 'Show face';
export const FACE_HIDDEN = 'Face hidden';
export const FACE_SHOWN = 'Face shown';
export const REMOVE_RECORDING = 'Remove recording';
export const removeBusy = (agent: string): string => `You can remove it once ${agent} has finished.`;
export const RECORDING_REMOVED = 'Recording removed';
export const FACE = 'Face';
export const MOVE_THE_FACE = 'Move the face';
export const RESIZE_THE_FACE = 'Resize the face';
export const TOP_LEFT = 'Top left';
export const TOP_RIGHT = 'Top right';
export const BOTTOM_LEFT = 'Bottom left';
export const BOTTOM_RIGHT = 'Bottom right';
export const LARGER = 'Larger';
export const SMALLER = 'Smaller';
export const HIDE_IN_THIS_SCENE = 'Hide in this scene';
export const HIDE_IN_ALL_SCENES = 'Hide in all scenes';

export const ADDED_ON_ROW = 'Added on its own row at the playhead.';

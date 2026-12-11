import { formatPlaybackTime } from '../transport/time-format.ts';

export const READ_AS_TEXT = 'Read as text';
export const DESCRIBE_SCENES_ALOUD = 'Describe scenes aloud';
export const WHAT_IT_SHOWS = 'What this animation shows';
export const ON_SCREEN = 'On screen';
export const SPOKEN = 'Spoken';
export const SOUND = 'Sound';
const MUSIC_LINES = { begins: 'Music begins', ends: 'Music ends', 'begins-ends': 'Music begins and ends', plays: 'Music' } as const;
export const musicLine = (how: keyof typeof MUSIC_LINES): string => MUSIC_LINES[how];
/** Effects whose name is their key, capitalized; a sound bed's is its key after `bed`. */
const SAID_AS_KEY = new Set('tick click pop ding chime whoosh boing thud sparkle swell rain bell thump ping squeak buzz whistle foghorn thunder puff creak twang slurp shimmer boom impact coins'.split(' '));
const BEDS_SAID_AS_KEY = new Set('rain wind sea stream crowd cicadas hum'.split(' '));
const NAMED_OTHERWISE: ReadonlyMap<string, string> = new Map([
  ['doubleclick', 'Double click'],
  ['revswell', 'Rising swell'],
  ['roll', 'Drum roll'],
  ['portal', 'Whoosh'],
  ['surf', 'Waves'],
  ['glass', 'Glass clink'],
  ['drop', 'Drip'],
  ['bubble', 'Bubbles'],
  ['drain', 'Draining water'],
  ['wind', 'Ratchet'],
  ['snore', 'Snoring'],
  ['bird', 'Bird call'],
  ['metal', 'Metal clang'],
  ['china', 'Cymbal crash'],
  ['cloth', 'Rustle'],
  ['gull', 'Seagull'],
  ['step', 'Footsteps'],
  ['riser', 'Rising sound'],
  ['fall', 'Falling sound'],
  ['reverse', 'Reversed sound'],
  ['bedroom', 'Quiet room sound'],
  ['bedcity', 'City noise'],
  ['bedbirds', 'Birdsong'],
  ['bednight', 'Night sounds'],
  ['bedfire', 'Crackling fire'],
]);
const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
/** What a sound effect is called in the text: its own name, or "Sound effect" for one this list does not know. */
export function effectName(name: string): string {
  if (SAID_AS_KEY.has(name)) return capitalized(name);
  if (name.startsWith('bed') && BEDS_SAID_AS_KEY.has(name.slice(3))) return capitalized(name.slice(3));
  return NAMED_OTHERWISE.get(name) ?? 'Sound effect';
}
export const CURRENT = 'current';
export const sceneName = (name: string, index: number): string => (name.trim() === '' ? `Scene ${index + 1}` : name);
export const startsAt = (seconds: number): string => `from ${formatPlaybackTime(seconds)}`;
export const goToScene = (name: string, at: string): string => `Go to ${name}, ${at}`;
export const TRIMMED_NOTE = 'Described before the scene was trimmed.';
/** The text file's words. */
export const TEXT_FILE_WORDS = {
  scene: (index: number): string => `Scene ${index + 1}`,
  length: 'Length',
  shows: 'Shows',
  trimmed: '(described before the scene was trimmed)',
  alsoShows: 'Also shows',
  onScreen: 'On screen',
  unread: '(could not be read)',
  spoken: 'Spoken',
  sound: 'Sound',
} as const;
export const WORDS_UNREAD = 'The words in this scene couldn’t be read.';
export const WORDS_READING = 'Reading the words on screen…';
export const PAUSE_TO_READ = 'Pause to read the rest of the words.';
export const PICTURE_WORDS = 'Words inside pictures aren’t listed.';
export const notesBy = (agent: string): string => `${agent} wrote the scene descriptions.`;
export const SAVE_TEXT = 'Save text';
export const SAVE_SUBTITLES = 'Save subtitles';
export const UNTITLED = 'Untitled';
export const savedFile = (name: string): string => `Saved ${name}`;
export const SAVE_FAILED = 'The file wasn’t saved. Try again.';
export const SAVE_WHEN_DONE = 'The text can be saved once every scene is read.';
export const NOTHING_TO_READ = 'No animation to read yet.';
export const TEXT_NOT_SAVED_BUSY = 'The text wasn’t saved, because the animation was still loading or a video of it was still being made. Try again.';

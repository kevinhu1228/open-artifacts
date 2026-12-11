import type { CommandForAgent } from './commands-from-words.ts';
/** Asks the agent which of the commands do what the words say; answers with their ids. */
export type AskForCommands = (words: string, commands: readonly CommandForAgent[], signal: AbortSignal) => Promise<string[]>;

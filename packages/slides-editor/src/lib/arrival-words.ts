/** What the editor says when an outline lists slides that have not arrived. */

/** "3 of 8 slides have been added." and who can ask for the rest. */
export function slidesAddedWords(here: number, total: number, canEdit: boolean): string {
  const added = `${here} of ${total} slides ${here === 1 ? 'has' : 'have'} been added.`;
  return `${added} ${canEdit ? 'Ask the agent to add the rest.' : 'Someone who can edit this presentation can ask the agent to add the rest.'}`;
}

/** The question before a download that would leave slides out. `adding`: the agent is still writing them. */
export function partialDownloadWords(count: number, total: number, adding: boolean): { title: string; message: string; confirm: string } {
  const title = adding ? 'The agent is still adding slides' : 'Some slides haven’t been added';
  const message = !adding
    ? `The download would include only ${count} of ${total} slides.`
    : `Downloading now would include only ${count} of ${total} slides. ${count === 1 ? 'Download that one now' : 'Download those now'}, or wait for the rest, then download again.`;
  return { title, message, confirm: 'Download anyway' };
}

/** Said in that question once the missing slides arrive. */
export const ALL_SLIDES_ARRIVED = 'All the slides have arrived now, so the download will include every one.';

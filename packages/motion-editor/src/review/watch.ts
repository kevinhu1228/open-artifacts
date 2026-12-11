/**
 * Watch: the film as a viewer sees it, with the editing tools hidden, until Edit (or opening a panel) brings them
 * back. The choice holds for the tab, and while it is on the Shell's address ends in `#watch`, so a reload or a link
 * opens the film the same way. A film that can't be edited here, or has nothing to play yet, has no Watch.
 */

import { announce } from '@openartifactsai/editor-kit';
import { readMoment } from '@openartifactsai/motion-core';
import { isInlineDisplay } from '../host/display-mode.ts';
import { maybeSession } from '../host/session.ts';
import { onShellCommand } from '../host/shell.ts';
import { useFilm } from '../stores/film.ts';
import { useUi } from '../stores/ui.ts';
import { useWorking } from '../stores/working.ts';
import { readWatchPlace, rememberWatchPlace, WATCH_FRAGMENT } from './watch-place.ts';
import * as words from './words.ts';

const emptyFilm = (): boolean => {
  const { film, hasScript } = useFilm.getState();
  return film !== null && !hasScript;
};

/** Watch can be chosen here: a page that edits the film, not an inline view, with something to play. */
export function watchOffered(): boolean {
  return !isInlineDisplay() && useWorking.getState().readOnlyReason === null && !emptyFilm();
}

/** Turns Watch on or off, and remembers it for the tab; says so unless `quietly` (the page opening that way). */
export function setWatching(on: boolean, quietly = false): void {
  if (on && !watchOffered()) return;
  rememberWatchPlace(on);
  if (useWorking.getState().watching === on) return;
  useWorking.setState({ watching: on });
  if (!quietly) announce(on ? words.EDITING_TOOLS_HIDDEN : words.EDITING_TOOLS_SHOWN);
}

export const toggleWatching = (): void => setWatching(!useWorking.getState().watching);

function reportPlace(): void {
  const shell = maybeSession()?.shell;
  if (shell == null || isInlineDisplay() || useFilm.getState().stage !== 'ready') return;
  shell.currentFilmPlace(useWorking.getState().watching ? WATCH_FRAGMENT : '');
}

/** Starts Watch: as the address or the tab last had it, as the Shell asks, and off once a panel opens or the film is empty. */
export function startWatch(): () => void {
  if (isInlineDisplay()) return () => undefined;
  const hash = typeof location === 'undefined' ? '' : location.hash;
  const wanted = hash === WATCH_FRAGMENT || readMoment(hash)?.watch === true || (hash === '' && readWatchPlace());
  let arrived = false;
  const settle = (): void => {
    if (arrived || useFilm.getState().film === null || useWorking.getState().sync === 'connecting') return;
    arrived = true;
    if (wanted) setWatching(true, true);
    else rememberWatchPlace(false);
  };
  const stops = [
    useFilm.subscribe(() => {
      settle();
      if (useWorking.getState().watching && emptyFilm()) setWatching(false);
    }),
    useWorking.subscribe((state, previous) => {
      settle();
      if (state.watching !== previous.watching) reportPlace();
      if (state.watching && state.readOnlyReason !== null) setWatching(false);
    }),
    useFilm.subscribe((state, previous) => {
      if (state.stage === 'ready' && previous.stage !== 'ready') reportPlace();
    }),
    useUi.subscribe((state, previous) => {
      if (state.panel !== null && state.panel !== previous.panel && useWorking.getState().watching) setWatching(false);
    }),
    onShellCommand((command) => {
      if (command.cmd === 'goto_moment' && command.hash === WATCH_FRAGMENT) setWatching(true);
    }),
  ];
  settle();
  return () => {
    for (const stop of stops) stop();
  };
}

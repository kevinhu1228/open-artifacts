/**
 * Find in the film (⌘F, or Find in the More menu): a bar over the player that searches the words the film shows and
 * says (titles, the words its scenes put on screen, captions and voiceover lines), steps through the matches by
 * moving the playhead to them, and rings the words found on the picture.
 */

import { createElement, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { create } from 'zustand';
import { ToolButton } from '@openartifactsai/editor-kit/react';
import { MenuItem, isComposingKey } from '@openartifactsai/ui';
import { pause, seekTo } from '../engine/actions.ts';
import { shortcuts, type KeyRegistry } from '../keyboard/registry.ts';
import type { StageOverlayContext } from '../player/overlays.ts';
import { registerStageOverlay } from '../player/overlays.ts';
import { textParts, partKey, shownLines, type TextPart } from '../reading/film-text.ts';
import { useFilmText } from '../reading/reader.ts';
import { useSpokenLines } from '../reading/use-scene-texts.ts';
import { selectDuration, selectParts, selectSceneReports, useFilm } from '../stores/film.ts';
import { usePlayback } from '../stores/playback.ts';
import { useAllTitles } from '../titles/store.ts';
import { MORE_GROUP, registerMoreItem } from '../transport/more.ts';
import { MAX_QUERY_CHARS, countSaid, countShown, filmMatches, firstMatchFrom, matchTime, oneLine, type FilmMatch, type FilmWords } from './film-find.ts';

export const FIND = 'Find';
export const FIND_IN_PAGE = 'Find in page';
const PREVIOUS_MATCH = 'Previous match';
const NEXT_MATCH = 'Next match';
const CLOSE_FIND_BAR = 'Close find bar';
const TYPE_TO_SEARCH = 'Type to search';
const NO_MATCHES = 'No matches';

interface FindState {
  open: boolean;
  /** Bumped by ⌘F while open: the field takes the focus again. */
  asked: number;
  /** The selection the bar opened with, put in the field. */
  seed: string | null;
  query: string;
  matches: readonly FilmMatch[];
  index: number;
}

export const useFilmFind = create<FindState>()(() => ({ open: false, asked: 0, seed: null, query: '', matches: [], index: -1 }));

/** Words selected on the page outside a field, which the bar starts with. */
function selectedWords(): string | null {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return null;
  const text = document.getSelection()?.toString().trim() ?? '';
  return text === '' ? null : oneLine(text).slice(0, MAX_QUERY_CHARS);
}

export function openFilmFind(): void {
  const seed = selectedWords();
  useFilmFind.setState((state) => ({ open: true, asked: state.asked + 1, seed }));
}

export function closeFilmFind(): void {
  useFilmFind.setState({ open: false, seed: null, query: '', matches: [], index: -1 });
  requestAnimationFrame(() => document.querySelector<HTMLElement>('button[data-video-play]')?.focus());
}

/** The film's words as find reads them: titles, what the scenes were read to show, and what is said. */
function useFilmWords(): FilmWords[] {
  const parts = useFilm(selectParts);
  const duration = useFilm(selectDuration);
  const reports = useFilm(selectSceneReports);
  const meta = useFilm((s) => s.meta);
  const load = useFilmText((s) => s.load);
  const read = useFilmText((s) => s.read);
  const titles = useAllTitles();
  const spoken = useSpokenLines();
  return useMemo(() => {
    const stretches = textParts(parts, duration);
    const drawn = (part: TextPart): boolean => {
      const state = part.key === null ? null : (reports?.find((report) => report.id === part.key)?.state ?? null);
      return state !== 'todo' && state !== 'failed';
    };
    const shown = stretches.flatMap((part, index) => {
      if (!drawn(part)) return [];
      const placed: FilmWords[] = titles
        .filter((title) => title.scene === part.titleKey)
        .map((title) => {
          const rate = part.span > 0 ? (part.to - part.from) / part.span : 1;
          return { text: oneLine(title.text), from: part.from + (title.from ?? 0) * rate, to: Math.min(part.to, part.from + (title.to ?? part.span) * rate) };
        });
      const mine = load === meta ? read.get(partKey(part, index)) : undefined;
      if (mine === undefined || mine === null) return placed;
      const before = index === 0 ? null : (read.get(partKey(stretches[index - 1]!, index - 1)) ?? null);
      const kept = new Set(shownLines(mine, before));
      for (const line of mine) {
        if (!kept.has(line.text)) continue;
        placed.push({ text: line.text, from: Math.max(part.from, line.from ?? part.from), to: Math.min(part.to, line.to ?? part.to), box: line.box ?? null });
      }
      return placed;
    });
    const said = spoken.map((line) => ({ text: oneLine(line.text), from: line.at, to: Math.min(duration, line.at + line.dur), heard: true }));
    return [...shown, ...said].filter((words) => words.text.trim() !== '');
  }, [parts, duration, reports, meta, load, read, titles, spoken]);
}

/** Where a time falls, for the count read out: the scene's name, when the film has more than one. */
function placeOf(time: number): string | undefined {
  const parts = selectParts(useFilm.getState());
  if (parts.length < 2) return undefined;
  const index = parts.findIndex((part) => time < part.playStart + part.playDur);
  const part = parts[index < 0 ? parts.length - 1 : index]!;
  return part.label !== '' ? part.label : `Scene ${(index < 0 ? parts.length - 1 : index) + 1}`;
}

function show(match: FilmMatch | undefined): void {
  if (match === undefined) return;
  pause();
  const time = matchTime(match, usePlayback.getState().time);
  if (time !== null) seekTo(time);
}

function FindBar({ words }: { words: readonly FilmWords[] }): ReactElement {
  const { asked, seed, query, matches, index } = useFilmFind();
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState(seed ?? '');
  const wordsNow = useRef(words);
  wordsNow.current = words;

  const search = (text: string): void => {
    const found = filmMatches(wordsNow.current, text);
    const at = found.length === 0 ? -1 : firstMatchFrom(found, usePlayback.getState().time);
    useFilmFind.setState({ query: text, matches: found, index: at });
    show(found[at]);
  };
  const step = (delta: 1 | -1): void => {
    const found = filmMatches(wordsNow.current, useFilmFind.getState().query);
    if (found.length === 0) return useFilmFind.setState({ matches: found, index: -1 });
    const was = Math.min(useFilmFind.getState().index, found.length - 1);
    const next = was < 0 ? (delta > 0 ? 0 : found.length - 1) : (was + delta + found.length) % found.length;
    useFilmFind.setState({ matches: found, index: next });
    show(found[next]);
  };

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, [asked]);
  useEffect(() => {
    if (seed !== null) {
      setTyped(seed);
      search(seed);
    }
    // A new opening with a selection searches it; typing does the rest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  // Words read later (scenes read in the background) join the matches without moving the one shown.
  useEffect(() => {
    if (query.trim() === '') return;
    const found = filmMatches(words, query);
    const current = matches[index];
    const keep = current === undefined ? -1 : found.findIndex((match) => match.key === current.key);
    useFilmFind.setState({ matches: found, index: keep >= 0 ? keep : found.length === 0 ? -1 : Math.min(Math.max(index, 0), found.length - 1) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  const total = matches.length;
  const blank = query.trim() === '';
  const offTip = blank ? TYPE_TO_SEARCH : total === 0 ? NO_MATCHES : null;
  const current = matches[index];
  const keyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (isComposingKey(event.nativeEvent)) return;
    const mod = event.metaKey || event.ctrlKey;
    const delta = event.key === 'Enter' || event.key === 'F3' || (mod && event.key.toLowerCase() === 'g') ? (event.shiftKey ? -1 : 1) : 0;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeFilmFind();
    } else if (delta !== 0) {
      event.preventDefault();
      step(delta);
    }
  };
  return (
    <div
      role="search"
      aria-label={FIND_IN_PAGE}
      className="absolute top-3 right-4 z-40 flex w-80 max-w-[calc(100%-2rem)] items-center gap-1 rounded-xl bg-chrome p-1 shadow-chrome"
      data-film-find=""
    >
      <input
        ref={field}
        value={typed}
        maxLength={MAX_QUERY_CHARS}
        placeholder={FIND_IN_PAGE}
        aria-label={FIND_IN_PAGE}
        autoComplete="off"
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent px-2 py-1 text-[13px] text-chrome-fg outline-none placeholder:text-chrome-muted"
        onChange={(event) => {
          setTyped(event.target.value);
          if (!(event.nativeEvent as InputEvent).isComposing) search(event.target.value);
        }}
        onCompositionEnd={(event) => search(event.currentTarget.value)}
        onKeyDown={keyDown}
      />
      <span role="status" aria-atomic="true" className="min-w-[3.5em] text-right text-[12px] whitespace-nowrap text-chrome-muted tabular-nums">
        <span aria-hidden="true">{blank ? '' : countShown(total === 0 ? 0 : index + 1, total)}</span>
        <span className="sr-only">{blank ? '' : countSaid(index + 1, total, current === undefined ? undefined : placeOf(current.words.from))}</span>
      </span>
      <ToolButton label={PREVIOUS_MATCH} tip={offTip ?? PREVIOUS_MATCH} size="md" aria-disabled={offTip !== null || undefined} className="aria-disabled:opacity-40" icon={<ArrowUp />} onClick={() => offTip === null && step(-1)} />
      <ToolButton label={NEXT_MATCH} tip={offTip ?? NEXT_MATCH} size="md" aria-disabled={offTip !== null || undefined} className="aria-disabled:opacity-40" icon={<ArrowDown />} onClick={() => offTip === null && step(1)} />
      <ToolButton label={CLOSE_FIND_BAR} size="md" icon={<X />} onClick={closeFilmFind} />
    </div>
  );
}

/** The bar, while find is open. */
export function FilmFind(): ReactElement | null {
  const open = useFilmFind((s) => s.open);
  const words = useFilmWords();
  if (!open) return null;
  return <FindBar words={words} />;
}

/** The ring round the words of the match shown, when the words have a known place on the picture. */
function FindRing({ scale }: StageOverlayContext): ReactElement | null {
  const open = useFilmFind((s) => s.open);
  const match = useFilmFind((s) => s.matches[s.index]);
  const time = usePlayback((s) => s.time);
  const box = match?.words.box;
  if (!open || match === undefined || box == null || match.words.heard === true) return null;
  if (time < match.words.from - 0.05 || time > match.words.to + 0.05) return null;
  return (
    <div
      aria-hidden="true"
      data-find-ring=""
      className="pointer-events-none absolute rounded-[2px] outline-2 outline-offset-4 outline-orange-400"
      style={{ pointerEvents: 'none', left: box[0] * scale, top: box[1] * scale, width: box[2] * scale, height: box[3] * scale }}
    />
  );
}

function FindRow(): ReactElement {
  return (
    <MenuItem keys={{ mod: true, key: 'F' }} hintOnly onSelect={() => setTimeout(openFilmFind, 0)}>
      {FIND}
    </MenuItem>
  );
}

/** ⌘F opens find (or brings the focus back to its field); the More menu offers it before Keyboard shortcuts. */
export function installFilmFind(registry: KeyRegistry = shortcuts): () => void {
  const stops = [
    registry.register({ id: 'find', keys: [{ key: 'f', mod: true }], label: FIND, everywhere: true, when: () => useFilm.getState().meta !== null, run: () => openFilmFind() }),
    registerMoreItem({ id: 'find', group: MORE_GROUP.help, order: 0, shown: () => useFilm.getState().meta !== null, render: () => createElement(FindRow) }),
    registerStageOverlay({ id: 'find-ring', order: 90, render: (context) => createElement(FindRing, context) }),
  ];
  return () => {
    for (const stop of stops) stop();
    useFilmFind.setState({ open: false, query: '', matches: [], index: -1 });
  };
}

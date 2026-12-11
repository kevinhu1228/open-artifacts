/** The mode menu in the page's top right card: Editing or Suggesting, and every open suggestion accepted or rejected at once. */
import { ChromeButton, ChromeMenu, ChromeMenuItem, ChromeMenuSeparator, ChromeSubmenu } from '@openartifactsai/editor-kit/react';
import { Check, ChevronDown, Eye, Pencil, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDocs } from '../app/store.ts';
import { useEditor } from '../editor/format.ts';
import { decide, decideAll } from './decide.ts';
import { allLabel, type DecideChoice, decideChoices, WHOSE_WORDS } from './decide-choices.ts';
import { suggestionsIn } from './positions.ts';
import type { Verdict } from './store.ts';
import { MODE_WORDS, setSuggesting, setViewing, useSuggestMode } from './mode.ts';
import { useOpenSuggestions } from './model.ts';
import { useSuggest } from './store.ts';
import { SuggestGlyph } from './SuggestGlyph.tsx';

const icon = 'size-4';

export function SuggestModeControl(): ReactNode {
  const writable = useDocs(state => state.writable);
  const ready = useDocs(state => state.phase.kind === 'ready');
  const suggesting = useSuggestMode(state => state.suggesting);
  const viewing = useSuggestMode(state => state.viewing);
  const cards = useOpenSuggestions(state => state.cards);
  const tab = useOpenSuggestions(state => state.tab);
  const count = cards.length;
  const selected = useEditor(state => (state.view && !state.view.state.selection.empty ? suggestionsIn(state.view.state.doc, state.view.state.selection.from, state.view.state.selection.to).join(' ') : ''));
  const choices = decideChoices(cards, selected ? selected.split(' ') : []);
  const busy = useSuggest(state => state.busy);
  // Someone who can't edit has nothing to switch: a commenter's page writes no suggestions.
  if (!writable || !ready) return null;
  const label = viewing ? MODE_WORDS.viewing : suggesting ? MODE_WORDS.suggesting : MODE_WORDS.editing;
  const trigger = (
    <ChromeButton aria-label={`${label}, ${MODE_WORDS.what}`} pressed={suggesting || viewing} className="gap-1 px-2 data-[popup-open]:bg-chrome-hover">
      {viewing ? <Eye className={icon} strokeWidth={1.75} /> : suggesting ? <SuggestGlyph className={icon} /> : <Pencil className={icon} strokeWidth={1.75} />}
      <span>{label}</span>
      <ChevronDown className="size-3.5 opacity-60" strokeWidth={1.75} />
    </ChromeButton>
  );
  return (
    <ChromeMenu trigger={trigger} tip={{ label: `${MODE_WORDS.tip}: ${label}` }} align="end">
      <div role="group" aria-label={MODE_WORDS.tip}>
        <ChromeMenuItem
          checked={!suggesting && !viewing}
          icon={<Pencil className={icon} strokeWidth={1.75} />}
          description={MODE_WORDS.editingHint}
          onSelect={() => setSuggesting(false)}
        >
          {MODE_WORDS.editing}
        </ChromeMenuItem>
        <ChromeMenuItem
          checked={suggesting && !viewing}
          icon={<SuggestGlyph className={icon} />}
          description={MODE_WORDS.suggestingHint}
          onSelect={() => setSuggesting(true)}
        >
          {MODE_WORDS.suggesting}
        </ChromeMenuItem>
        <ChromeMenuItem checked={viewing} icon={<Eye className={icon} strokeWidth={1.75} />} description={MODE_WORDS.viewingHint} onSelect={() => setViewing(true)}>
          {MODE_WORDS.viewing}
        </ChromeMenuItem>
      </div>
      {count > 1 && !viewing ? (
        <>
          <ChromeMenuSeparator />
          {(['accept', 'reject'] as const).map(verdict => (
            <DecideMany key={verdict} verdict={verdict} count={count} choices={choices} busy={busy} onPick={ids => tab && void decide(tab, ids, verdict)} />
          ))}
        </>
      ) : null}
    </ChromeMenu>
  );
}

function DecideMany({ verdict, count, choices, busy, onPick }: { verdict: Verdict; count: number; choices: DecideChoice[]; busy: boolean; onPick(ids: string[]): void }): ReactNode {
  const glyph = verdict === 'accept' ? <Check className={icon} strokeWidth={1.75} /> : <X className={icon} strokeWidth={1.75} />;
  if (!choices.length)
    return (
      <ChromeMenuItem icon={glyph} disabled={busy} onSelect={() => void decideAll(verdict)}>
        {allLabel(verdict, count)}
      </ChromeMenuItem>
    );
  return (
    <ChromeSubmenu label={allLabel(verdict, null)} icon={glyph} disabled={busy}>
      {choices.map((choice, index) => [
        choice.whose === 'everyone' && index > 0 ? <ChromeMenuSeparator key={`${choice.whose}-line`} /> : null,
        <ChromeMenuItem key={choice.whose} onSelect={() => onPick(choice.ids)}>
          <span className="flex w-full items-center gap-4">
            <span className="flex-1">{WHOSE_WORDS[choice.whose]}</span>
            <span className="text-chrome-muted tabular-nums">{choice.ids.length}</span>
          </span>
        </ChromeMenuItem>,
      ])}
    </ChromeSubmenu>
  );
}

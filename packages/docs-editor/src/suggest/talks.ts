/**
 * A talk on a suggestion (a thread started with Reply on its card) outlives it: once the suggestion is accepted,
 * rejected or withdrawn, the thread says so, and by whom; taking the decision back takes that away again.
 */
import { proposalParts } from '@openartifactsai/docs-core';
import type { DocAnchor, TalkGone } from '../comments/anchor.ts';
import { PLAIN, closedTalkLine, withTalkClosed } from './talk-line.ts';
import { docComments } from '../comments/store.ts';
import { usePeopleNames } from '../app/people.ts';
import { getDocs, useDocs } from '../app/store.ts';
import { useOpenSuggestions } from './model.ts';
import type { Verdict } from './store.ts';

const GONE_OF: Record<Verdict, TalkGone> = { accept: 'accepted', reject: 'rejected', withdraw: 'withdrawn' };

/**
 * What a talk on a suggestion says about it, or null while it is pending: how it went and by whom, as the page that
 * decided it wrote; "No longer pending" for one gone from the shown tab without that.
 */
export function useClosedTalkLine(anchor: DocAnchor): string | null {
  const talk = anchor.talk;
  // Read from the tab's text itself, and only once it is read: no shadow yet says nothing.
  const pending = useOpenSuggestions(state => (talk && state.tab === anchor.tab && state.shadow ? proposalParts(state.shadow.blocks, talk.suggestion).length > 0 : null));
  const me = useDocs(state => state.me);
  const named = usePeopleNames(state => (talk?.closed?.by ? (state.names[talk.closed.by] ?? null) : null));
  if (!talk) return null;
  // Open again (a version restored, the agent took the decision back): pending wins over what was kept.
  if (pending === true) return null;
  if (talk.closed) return closedTalkLine(talk.closed, talk.closed.by && talk.closed.by === me?.id ? me.name : named);
  return pending === false ? PLAIN.closed : null;
}

async function markTalks(ids: readonly string[], gone: TalkGone | null): Promise<void> {
  const wanted = new Set(ids);
  const by = getDocs().me?.id;
  for (const thread of docComments.store.getState().threads) {
    const anchor = docComments.anchorOf(thread);
    if (!anchor.talk || !wanted.has(anchor.talk.suggestion)) continue;
    if ((anchor.talk.closed?.gone ?? null) === gone) continue;
    await docComments.move(thread.id, withTalkClosed(anchor, gone, by), { failed: () => {} });
  }
}

/** The talks on suggestions this page just decided say how they went. */
export const closeTalks = (ids: readonly string[], verdict: Verdict): Promise<void> => markTalks(ids, GONE_OF[verdict]);

/** The talks on suggestions open again (their decision taken back) are open talks again. */
export const reopenTalks = (ids: readonly string[]): Promise<void> => markTalks(ids, null);

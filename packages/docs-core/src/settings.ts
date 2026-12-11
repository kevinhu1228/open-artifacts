/**
 * A setting suggestion: a picture whose crop, size or alignment the person proposes to change in Suggesting mode. The
 * picture keeps its attrs while it is open and carries the new values as its proposal's op, `set:` and the changed
 * attrs as JSON (`set:{"align":"center"}`; `null` takes a value off). Accepting it gives the picture those values;
 * rejecting it leaves it as it is.
 */
import type { Proposal } from './model.ts';

/** The picture attrs a setting suggestion may change, in the order the op spells them. */
export const SETTING_KEYS = ['align', 'crop', 'dims', 'width'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

const PREFIX = 'set:';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isSettingKey = (key: string): key is SettingKey => (SETTING_KEYS as readonly string[]).includes(key);

/** The op of a setting suggestion with these new values; null when there are none. */
export function settingOp(changes: Partial<Record<SettingKey, unknown>>): `set:${string}` | null {
  const ordered: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) if (key in changes) ordered[key] = changes[key] ?? null;
  return Object.keys(ordered).length ? `${PREFIX}${JSON.stringify(ordered)}` : null;
}

/** The new values a setting suggestion's op names, or null when it is not one (or is not spelled as settingOp spells it). */
export function readSettingChanges(op: unknown): Partial<Record<SettingKey, unknown>> | null {
  if (typeof op !== 'string' || !op.startsWith(PREFIX)) return null;
  let value: unknown;
  try {
    value = JSON.parse(op.slice(PREFIX.length));
  } catch {
    return null;
  }
  if (!isRecord(value) || !Object.keys(value).length || !Object.keys(value).every(isSettingKey)) return null;
  return settingOp(value) === op ? value : null;
}

export function isSettingProposal(proposal?: Proposal): boolean {
  return proposal?.op.startsWith(PREFIX) === true;
}

/** Whether a value stands for no value: a setting taken off. */
const unset = (value: unknown) => value === null || value === undefined;

/**
 * The changes between a picture's attrs and the ones it would have, over the keys a setting suggestion may change:
 * only those that differ. Answers null when one of `next`'s keys is not such a setting.
 */
export function settingChanges(current: Record<string, unknown> | undefined, next: Record<string, unknown>): Partial<Record<SettingKey, unknown>> | null {
  const changes: Partial<Record<SettingKey, unknown>> = {};
  for (const [key, value] of Object.entries(next)) {
    if (!isSettingKey(key)) return null;
    const was = current?.[key];
    if (unset(was) && unset(value)) continue;
    if (JSON.stringify(was) !== JSON.stringify(value)) changes[key] = unset(value) ? null : value;
  }
  return changes;
}

/** A picture's attrs with a setting suggestion's values put on. */
export function attrsWithSettings(attrs: Record<string, unknown> | undefined, changes: Partial<Record<SettingKey, unknown>>): Record<string, unknown> {
  const out = { ...(attrs ?? {}) };
  for (const [key, value] of Object.entries(changes)) {
    if (unset(value)) delete out[key];
    else out[key] = value;
  }
  return out;
}

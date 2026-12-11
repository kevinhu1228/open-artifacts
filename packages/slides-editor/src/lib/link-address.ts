/** What a typed link address becomes: a full http(s) address, or null when it is not one. */

const SCHEMES = ['https://', 'http://'];

/** `text` up to the first of the `stops` characters. */
function upTo(text: string, stops: string): string {
  let end = text.length;
  for (const stop of stops) {
    const at = text.indexOf(stop);
    if (at >= 0 && at < end) end = at;
  }
  return text.slice(0, end);
}

const allDigits = (text: string): boolean => text !== '' && [...text].every((char) => char >= '0' && char <= '9');

/** Starts like an address with no scheme: localhost, a dotted host, or a host followed by a path (a port between). */
function startsLikeAddress(typed: string): boolean {
  const lower = typed.toLowerCase();
  if (lower.startsWith('localhost') && (lower.length === 9 || ':/?#'.includes(lower[9]!))) return true;
  const host = upTo(typed, '/?#:');
  if (host === '' || host.startsWith('.')) return false;
  if (host.slice(1, -1).includes('.')) return true;
  const after = typed.slice(host.length);
  if (after.startsWith('/')) return true;
  const slash = after.indexOf('/');
  return after.startsWith(':') && slash > 1 && allDigits(after.slice(1, slash));
}

/** The longest address a link keeps. */
export const MAX_LINK_ADDRESS = 2048;

/** `example.com` → `https://example.com`; null for what is not a web address. */
export function normalizeLinkAddress(text: string): string | null {
  const typed = text.trim();
  const scheme = SCHEMES.find((start) => typed.slice(0, start.length).toLowerCase() === start);
  // No scheme and an @ before any path: an email address, not a page.
  if (!scheme && (upTo(typed, '/?#').includes('@') || !startsLikeAddress(typed))) return null;
  const full = scheme ? scheme + typed.slice(scheme.length) : `https://${typed}`;
  const rest = full.slice(full.indexOf('//') + 2);
  return rest !== '' && !/\s/.test(rest) && full.length <= MAX_LINK_ADDRESS ? full : null;
}

/** The words of the link field. */
export const linkWords = {
  field: 'Link URL',
  placeholder: 'Paste a link',
  invalid: 'Enter a web address like https://example.com',
  open: 'Open link',
  openOff: 'Type an address to open it',
  remove: 'Remove link',
  removeTip: 'Remove the link',
  save: 'Save link',
  changed: 'This text changed in the meantime, so its link wasn’t changed. The address is still here to copy.',
  unsaved: 'The link field closed. The address you typed wasn’t saved.',
  /** The strip's link button: while typing it edits or sets the link; on a selected element it removes the link or links all of the text. */
  button: (typing: boolean, href: string | undefined): string =>
    typing ? (href !== undefined ? `Edit the link (${href})` : 'Set the link') : href !== undefined ? `Remove the link (${href})` : 'Link the whole text',
};

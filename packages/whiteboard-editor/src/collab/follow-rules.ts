/**
 * The rules of following, without side effects (unit-tested): the board
 * area a peer sees, and how often another page's "Follow me" is followed
 * on its own.
 */

import { followViewArea, type Box } from '@openartifactsai/whiteboard-core';
import type { CollabPeer } from './peers.ts';

/** How often a leader publishes its serial again (ms), for late joiners. */
export const LEADING_REBROADCAST_MS = 3000;

/** Most automatic follows of new "Follow me" requests in {@link AUTO_FOLLOW_WINDOW_MS}. */
export const MAX_AUTO_FOLLOWS = 3;

/** The window {@link MAX_AUTO_FOLLOWS} counts over (ms). */
export const AUTO_FOLLOW_WINDOW_MS = 60_000;

/** The board area a peer sees: their published view, else their camera and viewport. */
export function peerViewArea(peer: CollabPeer): Box | undefined {
  if (peer.view) return peer.view;
  if (peer.camera && peer.viewport) return followViewArea(peer.camera, { w: peer.viewport.w, h: peer.viewport.h, top: 0, bottom: 0 });
  return undefined;
}

/** The person followed can follow back this long after following began before it ends the follow (ms). */
export const FOLLOW_LOOP_GRACE_MS = 1500;

/** The followed peer now follows this page back, past the grace after following began. */
export function followsBack(peer: CollabPeer | undefined, selfId: string, since: number, now: number): boolean {
  return peer !== undefined && peer.follows === selfId && now - since > FOLLOW_LOOP_GRACE_MS;
}

/** How many people follow this page. */
export function followerCount(peers: Iterable<CollabPeer>, selfId: string): number {
  let count = 0;
  for (const peer of peers) if (peer.kind === 'person' && peer.follows === selfId) count += 1;
  return count;
}

/** Who asks everyone to follow now: of the others with a place on the board, the latest to ask. */
export function askingPeer(peers: Iterable<CollabPeer>, selfId: string): CollabPeer | undefined {
  let latest: CollabPeer | undefined;
  for (const peer of peers) {
    if (peer.id === selfId || peer.kind !== 'person' || peer.leading === undefined || peerViewArea(peer) === undefined) continue;
    if (latest === undefined || peer.leading > (latest.leading ?? 0)) latest = peer;
  }
  return latest;
}

/** What a screen reader hears when following begins and ends. */
export const FOLLOW_STOP_WORDS = {
  began: (name: string): string => `Following ${name}. Press Escape to stop.`,
  stopped: (name: string | undefined): string => (name === undefined ? 'Stopped following them.' : `Stopped following ${name}.`),
  left: 'The person you were following left.',
  unasked: (name: string): string => `${name} is no longer asking everyone to follow.`,
} as const;

/**
 * Decides whether a new "Follow me" serial is followed automatically:
 * at most {@link MAX_AUTO_FOLLOWS} in the window. Returns the kept times.
 */
export function allowAutoFollow(times: readonly number[], now: number): { allowed: boolean; times: number[] } {
  const recent = times.filter((time) => now - time < AUTO_FOLLOW_WINDOW_MS);
  if (recent.length >= MAX_AUTO_FOLLOWS) return { allowed: false, times: recent };
  return { allowed: true, times: [...recent, now] };
}

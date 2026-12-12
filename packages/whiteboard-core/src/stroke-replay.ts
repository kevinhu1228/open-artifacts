/**
 * A brush stroke's replay recipe (`wet`): the samples its paint is laid
 * down from, packed as text, with the brush size, seed and zoom and the box
 * the samples fill. The board keeps a recipe exactly as written and checks
 * only that it is well formed; it does not lay paint down from it, so a
 * stroke with a recipe is drawn like any other brush stroke.
 *
 * Samples are separated by spaces. Each is 4–6 comma-separated base-36
 * integers, every one a step from the running total of its slot; the
 * totals divided by {@link SAMPLE_SCALES} give x, y, pressure and the rest.
 */

import type { StrokeReplay } from './schema.ts';

/** Longest sample text. */
export const MAX_REPLAY_TEXT = 40_000;
/** Most samples. */
export const MAX_REPLAY_SAMPLES = 2000;
/** Farthest a sample sits from the origin, either way. */
const MAX_SAMPLE_REACH = 100_000;
/** What each slot's running total is divided by. */
const SAMPLE_SCALES: readonly number[] = [20, 20, 100, 1, 1, 1];
const SAMPLE_PATTERN = /^-?[a-z\d]{1,6}(,-?[a-z\d]{1,6}){3,5}$/;
const JOINS_PATTERN = /^[0-9]{1,10},[0-9]{1,2}$/;
/** Range of each of a cut's two factors. */
const CUT_RANGE: readonly [number, number] = [0.02, 12];
/** Slack around the samples' extent a box may take: a fixed part and a share of the larger side. */
const BOX_SLACK = { fixed: 4, share: 0.05 };
/** Extra room a cut piece's box has on its inner sides. */
const CUT_INNER_ROOM = 200_000;

/** A number within `[low, high]`. */
function within(value: unknown, low: number, high: number): value is number {
  return typeof value === 'number' && value >= low && value <= high;
}

/** The decoded samples (each `[x, y, pressure, …]`), or `undefined` when the text is not well formed. */
export function decodeReplaySamples(text: string): number[][] | undefined {
  const pieces = text.split(' ', MAX_REPLAY_SAMPLES + 1);
  if (pieces.length > MAX_REPLAY_SAMPLES) return undefined;
  const totals = SAMPLE_SCALES.map(() => 0);
  const samples: number[][] = [];
  for (const piece of pieces) {
    if (!SAMPLE_PATTERN.test(piece)) return undefined;
    piece.split(',').forEach((step, slot) => {
      totals[slot] = (totals[slot] ?? 0) + parseInt(step, 36);
    });
    const sample = totals.map((total, slot) => total / (SAMPLE_SCALES[slot] ?? 1));
    const [x = 0, y = 0, pressure = 0] = sample;
    if (Math.abs(x) > MAX_SAMPLE_REACH || Math.abs(y) > MAX_SAMPLE_REACH || pressure < 0 || pressure > 1) return undefined;
    samples.push(sample);
  }
  return samples;
}

/** The extent `[minX, minY, maxX, maxY]` of a recipe's samples, or `undefined` when they do not decode. */
export function replaySampleExtent(text: string): [number, number, number, number] | undefined {
  const samples = decodeReplaySamples(text);
  if (samples === undefined) return undefined;
  const xs = samples.map((sample) => sample[0] ?? 0);
  const ys = samples.map((sample) => sample[1] ?? 0);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Whether a box fits the samples' extent, with the slack a cut piece allows. */
function boxFits(box: readonly unknown[], extent: readonly [number, number, number, number], size: number, cut: boolean): box is [number, number, number, number] {
  const [minX, minY, maxX, maxY] = extent;
  const slack = BOX_SLACK.fixed + BOX_SLACK.share * Math.max(maxX - minX, maxY - minY);
  const outer = cut ? size : 0;
  const inner = cut ? CUT_INNER_ROOM : 0;
  const [left, top, right, bottom] = box;
  if (!within(left, minX - slack - outer, minX + slack + inner) || !within(top, minY - slack - outer, minY + slack + inner)) return false;
  return within(right, Math.max(left, maxX - slack - inner), maxX + slack + outer) && within(bottom, Math.max(top, maxY - slack - inner), maxY + slack + outer);
}

/**
 * A stored replay recipe as the board keeps it, or `undefined` when a part
 * it needs is missing or out of range. Optional parts that are not well
 * formed are left out.
 */
export function normalizeStrokeReplay(input: unknown): StrokeReplay | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const fields = input as Record<string, unknown>;
  const { points, size, seed, zoom, count } = fields;
  if (typeof points !== 'string' || points.length > MAX_REPLAY_TEXT) return undefined;
  const extent = replaySampleExtent(points);
  if (extent === undefined || !within(count, 1, 10_000) || !within(size, 1, 40) || !within(seed, 0, 2_147_483_648) || !Number.isInteger(seed) || !within(zoom, 0.02, 64)) return undefined;
  const cutIn = Array.isArray(fields.cut) ? fields.cut : [];
  const cut: [number, number] | undefined = within(cutIn[0], ...CUT_RANGE) && within(cutIn[1], ...CUT_RANGE) ? [cutIn[0], cutIn[1]] : undefined;
  const box = Array.isArray(fields.box) ? fields.box.slice(0, 4) : [];
  if (!boxFits(box, extent, size, cut !== undefined)) return undefined;
  const partIn = Array.isArray(fields.part) ? fields.part : [];
  const pieceMark = partIn[1];
  const part: [number, 0 | 1] | undefined = cut !== undefined && within(partIn[0], 0, 10_000_000) && (pieceMark === 0 || pieceMark === 1) ? [partIn[0], pieceMark] : undefined;
  return {
    points,
    size,
    seed,
    zoom,
    ...(fields.pen === true ? { pen: true as const } : {}),
    box: [box[0], box[1], box[2], box[3]],
    count,
    ...(typeof fields.joins === 'string' && JOINS_PATTERN.test(fields.joins) ? { joins: fields.joins } : {}),
    ...(cut !== undefined ? { cut } : {}),
    ...(part !== undefined ? { part } : {}),
  };
}

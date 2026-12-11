/**
 * Felt-tip marker. A filled shape is laid in broad overlapping strokes that
 * follow the shape's main direction: where strokes cross the ink builds up,
 * the body of a big shape swells in light and shade, and the ink bleeds a
 * little past the edge in streaks. Outlines are drawn with a fine tip that
 * swells and thins as a hand presses.
 */

import { type Brush, brushOf, brushRun, strokeRuns } from './brush.ts';
import { lumaOf, saturate } from './colour.ts';
import type { Line, Medium, PaintContext, Wash } from './context.ts';
import { hashPair, noiseTile, PaintDice, sampleNoise, textureAt } from './noise.ts';
import { clamp, insideDistance, noiseField, smoothstep } from './raster.ts';
import { absorbanceOf, coverAt, layOver, layPale, liftTo, type Rgb, soak } from './surface.ts';

/** The marker's own ink: a warm near-black. */
const MARKER_INK: Rgb = [0.15, 0.12, 0.13];
/** Below this alpha a fill is a thin wash rather than solid ink. */
const THIN_ALPHA = 0.5;

/** The broad tip that lays a fill. */
const BROAD_TIP = brushOf({ adds: true, colour: 1, across: 11, hairs: 0.045, along: 0.012 });
/** The fine tip that draws a line. */
const FINE_TIP = brushOf({ across: 3, hairs: 0.1, along: 0.08 });

/** Lays pen ink on a pixel; on a dark board, where nothing lies under it, as pale ink. */
function layInk(context: PaintContext, at: number, alpha: number): void {
  const bare = context.chalk === undefined ? 0 : 1 - coverAt(context, at);
  layOver(context, at, MARKER_INK, alpha * (1 - bare));
  if (bare > 0 && context.chalk !== undefined) layPale(context, at, context.chalk, alpha * bare);
}

/**
 * Broad strokes across a shape along `way`, side by side over its whole
 * box: each runs through the points inside the shape (or near it) and
 * pushes a little past where it leaves. `push` is how far the ends reach;
 * `inky` strokes end short or long by chance, as a pen lifts.
 */
function layStrokes(context: PaintContext, wash: Wash, way: readonly [number, number], push: number, inky: boolean, strength: Float32Array, cover: Float32Array): void {
  const { unit } = context;
  const { patch, deep, thick, box, seed, dice } = wash;
  const half = clamp(thick * 0.42, 2 * unit, (10 + 4 * clamp((thick - 50 * unit) / (60 * unit), 0, 1)) * unit);
  const gap = half * 1.62;
  const middle = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] as const;
  const reach = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 4 * unit;
  const [dx, dy] = way;
  const near = half * 0.75;
  const holds = (x: number, y: number): boolean => {
    const [column, row] = [Math.floor(x - patch.x), Math.floor(y - patch.y)];
    return column >= 0 && row >= 0 && column < patch.wide && row < patch.tall && deep[row * patch.wide + column]! > 0;
  };
  const span = Math.abs(dy) * Math.max(middle[0] - patch.x, patch.x + patch.wide - middle[0]) + Math.abs(dx) * Math.max(middle[1] - patch.y, patch.y + patch.tall - middle[1]) + near + 2;
  const target = { patch, strength, cover, tooth: context.tooth, grain: [context.x, context.y] as const };
  let pass = 0;
  const nextGap = (): number => gap * (0.55 + 0.62 * dice.roll());
  for (let offset = dice.roll() * gap - reach; offset < reach; offset += nextGap()) {
    const own = new PaintDice(hashPair(pass++, seed));
    const bend = 0.14 * (own.roll() - 0.5);
    const tilt = 0.06 * (own.roll() - 0.5);
    const sway = reach * (Math.abs(tilt) + Math.abs(bend) / 2);
    if (Math.abs(offset) - sway > span) continue;
    let run: [number, number][] = [];
    const lay = (): void => {
      if (run.length > 1) {
        const end = (): number => (inky ? (own.roll() - 0.72) * Math.min(16 * unit, thick * 1.2) : push * (0.2 + own.roll()));
        const [back, ahead] = [end(), end()];
        const [first, last] = [run[0]!, run[run.length - 1]!];
        run[0] = [first[0] - dx * back, first[1] - dy * back];
        run[run.length - 1] = [last[0] + dx * ahead, last[1] + dy * ahead];
        const tip: Brush = { ...BROAD_TIP, half: half * (0.9 + 0.22 * own.roll()), strength: 0.92 + 0.16 * own.roll(), dry: own.roll() < 0.08 ? 0.15 : 0, along: BROAD_TIP.along / unit };
        brushRun(run, tip, Math.floor(own.roll() * 65536), target);
      }
      run = [];
    };
    for (let along = -reach; along <= reach; along += 2.5 * unit) {
      const side = offset + ((bend * along * along) / reach) * 0.5 + tilt * along;
      const [x, y] = [middle[0] + dx * along - dy * side, middle[1] + dy * along + dx * side];
      if (holds(x, y) || holds(x - dy * near, y + dx * near) || holds(x + dy * near, y - dx * near)) run.push([x, y]);
      else if (run.length > 0) lay();
    }
    lay();
  }
}

/** How far each pixel lies outside a shape, at half size, up to four paint units. */
function outsideDistance(context: PaintContext, wash: Wash): { distance: Float32Array; wide: number } {
  const { patch, covered } = wash;
  const [wide, tall] = [(patch.wide + 1) >> 1, (patch.tall + 1) >> 1];
  const outside = context.scratch.take(wide * tall);
  const distance = context.scratch.take(wide * tall);
  for (let row = 0; row < tall; row++)
    for (let column = 0; column < wide; column++) outside[row * wide + column] = 1 - covered[clamp(row * 2, 0, patch.tall - 1) * patch.wide + clamp(column * 2, 0, patch.wide - 1)]!;
  insideDistance(outside, wide, tall, 4 * context.unit, distance);
  return { distance, wide };
}

function markerArea(context: PaintContext, wash: Wash): void {
  const { unit, tooth, paper } = context;
  const { patch, covered, deep, thick, alpha, seed, dice } = wash;
  if (wash.ink && context.chalk !== undefined) {
    for (let row = 0; row < patch.tall; row++)
      for (let column = 0; column < patch.wide; column++) layInk(context, (patch.y + row) * context.wide + patch.x + column, covered[row * patch.wide + column]! * alpha);
    return;
  }
  const colour = saturate(wash.colour, 1.14);
  const size = patch.wide * patch.tall;
  const pale = lumaOf(colour) > 0.95;
  const thin = alpha < THIN_ALPHA;
  const faint = thin && lumaOf(colour) > 0.74;
  const bleed = thin && !faint ? 3 * unit : pale || thin ? 0 : clamp((thick - 5 * unit) * 0.25, 0, 3.4 * unit);
  const way = wash.level ? { x: 1, y: 0, long: 1 } : wash.way();
  const turn = (dice.roll() - 0.5) * (wash.level ? 0.12 : 0.12 + 0.5 * (1 - way.long));
  const [dx, dy] = [way.x * Math.cos(turn) - way.y * Math.sin(turn), way.x * Math.sin(turn) + way.y * Math.cos(turn)];
  const strength = context.scratch.takeClear(size);
  const cover = context.scratch.takeClear(size);
  if (thick > 3 * unit || thin) layStrokes(context, wash, [dx, dy], bleed, thin && !faint, strength, cover);
  const outside = bleed > 0 ? outsideDistance(context, wash) : undefined;
  const light = wash.light();
  const drift = context.scratch.take(size);
  noiseField(noiseTile('drift'), { ...patch, x: patch.x + context.x, y: patch.y + context.y }, 0.7 / unit, [seed, 0], drift);
  const ink = absorbanceOf(colour, 0.03, 0.997);
  const pigment: Rgb = [ink[0] + 0.012, ink[1] * 1.03 + 0.014, ink[2] + 0.008];
  const shaded = !thin && thick > 5 * unit;
  const [weak, reach] = alpha < 0.95 ? [0.3 + 0.7 * alpha, alpha] : [1, 1];
  const cloud = noiseTile('cloud');
  const bleedAt = (x: number, y: number, at: number, base: number, swing: number): number => {
    if (outside === undefined) return 0;
    const width = unit * (base + swing * sampleNoise(cloud, ((y * dx - x * dy) / unit) * 0.7 + seed, seed * 3.1));
    const [row, column] = [Math.floor(at / patch.wide) >> 1, (at % patch.wide) >> 1];
    return clamp(width - 2 * outside.distance[row * outside.wide + column]! + 0.5, 0, 1);
  };
  for (let row = 0; row < patch.tall; row++) {
    const y = patch.y + row + context.y;
    for (let column = 0; column < patch.wide; column++) {
      const at = row * patch.wide + column;
      const inside = covered[at]!;
      const laid = strength[at]!;
      if (inside <= 0 && laid <= 0.02) continue;
      const pixel = (patch.y + row) * context.wide + patch.x + column;
      const x = patch.x + column + context.x;
      if (faint) {
        layOver(context, pixel, colour, clamp(inside * smoothstep(0, Math.min(0.45 * thick, 13 * unit), deep[at]! + 0.5) * alpha * 1.05, 0, 1));
        continue;
      }
      if (thin) {
        const spread = inside < 1 ? inside + (1 - inside) * bleedAt(x, y, at, 1, 1.6) : inside;
        layOver(context, pixel, colour, clamp(Math.min(1, cover[at]!) * spread * alpha * (0.78 + 0.2 * Math.min(laid, 2.6)), 0, 1));
        continue;
      }
      const spill = inside < 1 && laid > 0 ? Math.min(1, cover[at]!) * (1 - inside) * bleedAt(x, y, at, 0.6, 1.3) : 0;
      if (inside > 0) layOver(context, pixel, paper, inside * alpha);
      let depth = 0.95;
      if (thick > 3 * unit) {
        const build = 1.45 + (clamp(laid, 0.92, 2.6) - 1.45) * clamp((thick - 20 * unit) / (40 * unit), 0.15, 1);
        depth = 0.715 + 0.155 * build - 0.05 * light[at]!;
        if (shaded) {
          let shade = 0.14 * drift[at]! - 1.1 * light[at]! - 0.3;
          if (shade > -0.24) shade += 0.13 * sampleNoise(cloud, ((x * dx + y * dy) / unit) * 0.35 + seed, ((y * dx - x * dy) / unit) * 4.2 + seed);
          depth += 0.25 * clamp(shade * 14 + 0.5, 0, 1) + 0.2 * clamp((shade - 0.34) * 14 + 0.5, 0, 1);
        }
      }
      depth += 0.018 * textureAt(tooth, x, y) + 0.03 * drift[at]!;
      if (inside > 0 && deep[at]! < 1.1 * unit && thick > 4 * unit) depth += 0.05;
      const body = (inside + spill * 0.75) * reach;
      if (body <= 0) continue;
      liftTo(context, pixel, paper, body);
      soak(context, pixel, pigment, pigment, 0, depth * (pale ? 0.6 : 1) * weak * (inside + spill * 0.55));
    }
  }
}

function markerLine(context: PaintContext, line: Line): void {
  const { unit } = context;
  const { patch, rings, width, dashes, colour, alpha } = line;
  const size = patch.wide * patch.tall;
  const [strength, cover] = [context.scratch.takeClear(size), context.scratch.takeClear(size)];
  const ink = colour === undefined;
  const wall = width >= context.wall;
  const tip: Brush = { ...FINE_TIP, half: Math.max(0.45, width * (ink ? 0.58 : 0.5)), along: FINE_TIP.along / unit, taper: ink ? 5 : 2.2, vary: ink && !wall ? 0.26 : 0, pace: 0.009 / unit, shaded: ink && !wall ? 0.36 : 0 };
  const target = { patch, strength, cover, tooth: context.tooth, grain: [context.x, context.y] as const };
  rings.forEach((ring, index) => {
    strokeRuns(ring, tip, { width, dashes, unit, ...(line.round[index] === true && { lifts: line.lifts }) }, line.dice, (points, brush, seed) => brushRun(points, brush, seed, target));
  });
  line.shown(cover);
  const strong = alpha * (wall ? 1 : ink ? 0.94 : 0.9);
  for (let row = 0; row < patch.tall; row++)
    for (let column = 0; column < patch.wide; column++) {
      const share = cover[row * patch.wide + column]! * strong;
      if (share <= 0.004) continue;
      const pixel = (patch.y + row) * context.wide + patch.x + column;
      if (colour === undefined) layInk(context, pixel, share);
      else layOver(context, pixel, colour, share);
    }
}

export const MARKER: Medium = { wander: [0.4, 0.35], pad: 7, ink: MARKER_INK, tooth: 2, rough: 1, sheet: false, stacked: false, area: markerArea, line: markerLine };

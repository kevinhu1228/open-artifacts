/**
 * Watercolor. A filled shape is a wash on paper: pigment pools darker at
 * its ragged edge, granulates with the paper's grain, blooms where the wash
 * dried unevenly, settles darker towards the bottom of a big shape, leaves
 * a few sparkles of bare paper, and dries back from the frame where it runs
 * off. Thin washes stay light and soft-edged. Lines are a loaded brush that
 * swells and runs dry.
 */

import { type Brush, brushOf, brushRun, strokeRuns } from './brush.ts';
import { channelSpread, lumaOf, nearWhite, saturate } from './colour.ts';
import type { Line, Medium, PaintContext, Wash } from './context.ts';
import { noiseTile, sampleNoise, textureAt, textureTile } from './noise.ts';
import { clamp, noiseField, seedShift, smoothstep } from './raster.ts';
import { absorbanceOf, layOver, liftTo, passThrough, type Rgb, soak } from './surface.ts';

/** The tone a wash's edge and pen lines take in watercolor. */
const EDGE_TONE: Rgb = [0.24, 0.19, 0.18];
/** Absorbance of white paint laid thick: a dark pooled edge. */
const WHITE_EDGE: Rgb = [0.15, 0.125, 0.09];
/** Below this alpha a wash is faint: a tint over the paper, not pigment soaked in. */
const FAINT_ALPHA = 0.5;

/** A round brush loaded with paint: it swells, wobbles and runs dry. */
const LOADED_BRUSH = brushOf({ taper: 5, vary: 0.5, pace: 0.012, soft: 1.6, strength: 0.95, hairs: 0.4, across: 2, along: 0.35, tooth: 0.08, dry: 0.06 });

/**
 * How far a pixel lies inside the frame sides a wash runs to, with the
 * corner where two such sides meet rounded off (radius `round`); sides the
 * wash does not reach do not count.
 */
function sideDistance(wash: Wash, sides: readonly [number, number, number, number], round: number): (x: number, y: number) => number {
  const { runsTo, box } = wash;
  const cut = [runsTo[0] ? Math.max(sides[0], box[0]) : -1e5, runsTo[1] ? Math.max(sides[1], box[1]) : -1e5, runsTo[2] ? Math.min(sides[2], box[2]) : 1e5, runsTo[3] ? Math.min(sides[3], box[3]) : 1e5] as const;
  return (x, y) => {
    const straight = Math.min(x - cut[0], cut[2] - x, y - cut[1], cut[3] - y);
    const [across, down] = [Math.min(x - box[0], box[2] - x), Math.min(y - box[1], box[3] - y)];
    if (!(across < round && down < round && straight < round)) return straight;
    const sideways = x - box[0] < box[2] - x ? runsTo[0] : runsTo[2];
    const vertical = y - box[1] < box[3] - y ? runsTo[1] : runsTo[3];
    if (!sideways && !vertical) return straight;
    let [u, v] = [round - across, round - down];
    if (!vertical) v *= u / round;
    else if (!sideways) u *= v / round;
    return Math.min(straight, round - Math.hypot(u, v));
  };
}

/** What a wash reads at one pixel. */
interface WashSample {
  /** Bloom noise (about −1 to 1): where the wash swelled as it dried. */
  swell: number;
  /** Speckle in the pigment. */
  grain: number;
  /** The paper's tooth. */
  tooth: number;
  /** Slow drift of pigment. */
  wander: number;
  /** How far inside the shape, px. */
  depth: number;
  /** Light on the wash's relief (negative in shade). */
  lit: number;
  /** Height in the shape, from −0.5 at the top to 0.5 at the bottom. */
  lower: number;
}

/** What a wash knows about itself before it is laid pixel by pixel. */
interface WashTone {
  unit: number;
  thick: number;
  /** 0 for a small shape, 1 for a big one. */
  big: number;
  white: boolean;
  faint: boolean;
  lightness: number;
  /** Width over which pigment pools at the edge, px. */
  edgeSoft: number;
  /** How much pigment pools at the edge. */
  pool: number;
  /** How far granulation breaks the edge up, px. */
  granule: number;
  /** How readily the wash blooms. */
  blooming: number;
}

/** How far a wash has dried back from a frame side it runs to: the margin it keeps from the side, px. */
function dryingReach({ unit, thick }: WashTone, sample: WashSample, back: number): number {
  const reach = 42 * unit;
  const retreat = Math.min(thick * 0.75, reach * (0.34 * sample.wander + Math.max(0.6, 0.9 * back + 1.1)));
  return retreat + reach * (0.03 * sample.tooth + 0.035 * sample.grain + 0.12 * sample.swell);
}

/** How far the edge is eaten into by granulation at a pixel, px (a little outwards where negative). */
function raggedEdge({ unit, granule, pool }: WashTone, sample: WashSample): number {
  const spread = granule * (0.75 * sample.swell + 0.25 * sample.grain - 0.35) + pool * unit * 0.22 * (0.8 * sample.tooth + sample.grain);
  const ragged = Math.min(granule, spread);
  return ragged < 0 ? 0.4 * ragged : ragged;
}

/** How much of a pixel the wash covers at `inside` px from its edge, softened over `fade` px. */
function edgeRise(inside: number, fade: number): number {
  return fade > 1 ? smoothstep(0, 1, (inside + 0.5) / fade) : clamp(inside + 0.5, 0, 1);
}

/** The pigment's density in the body of the wash. */
function washDensity({ white, big }: WashTone, sample: WashSample): number {
  if (white) return 0.1 + Math.max(0, -1.5 * sample.lit) + 0.1 * Math.max(0, sample.lower);
  return 0.74 - 0.24 * sample.lit + 0.02 * sample.grain + sample.wander * (0.05 + 0.07 * big) + 0.16 * big * sample.lower;
}

/** Extra pigment pooled at the edge, `fromEdge` px in. */
function pooledEdge({ unit, edgeSoft, pool }: WashTone, sample: WashSample, fromEdge: number, fade: number): number {
  const steps = fromEdge / edgeSoft;
  if (steps >= 7) return 0;
  const softened = fade > 1 ? Math.max(0, 1 - fade / (3 * unit)) : 1;
  return Math.max(0, passThrough(steps) * pool * (0.16 + 0.17 * sample.swell) * softened);
}

/** Pigment a thick wash gains or loses where it bloomed and ran back as it dried. */
function bloomDensity({ big, blooming }: WashTone, sample: WashSample, back: number): number {
  const settled = clamp(0.55 * sample.swell + 0.35, 0, 1);
  const flower = blooming * (sample.wander + 0.55 * sample.swell) - 1.3 * sample.lit + 0.03 * sample.grain + 0.16 * sample.lower * big - 0.27;
  const ring = flower < 0.12 ? settled * Math.max(0, 1 - flower / 0.12) : 0;
  const opened = clamp(0.5 + flower * (4 + 30 * settled ** 2), 0, 1);
  const calm = 1 - 0.55 * (1 - 0.3 * big) * smoothstep(0.1, 1.1, flower);
  let added = opened * calm * (0.2 + 0.1 * big + 0.16 * ring);
  if (big > 0.3) {
    const run = back + 0.08 * sample.swell + 0.03 * sample.grain - 1.25;
    if (run > -0.05) added += big * ((run < 0.05 ? 0.13 * (1 - 20 * Math.abs(run)) : 0) - 0.2 * smoothstep(0, 0.5, run));
  }
  return added;
}

function watercolorArea(context: PaintContext, wash: Wash): void {
  const { unit, paper, rough } = context;
  const { patch, covered, deep, thick, colour, alpha, seed } = wash;
  const size = patch.wide * patch.tall;
  const lightness = lumaOf(colour);
  const white = nearWhite(colour);
  const faint = alpha < FAINT_ALPHA;
  const glazed = alpha < 0.95;
  const big = smoothstep(5 * unit, 40 * unit, thick);
  const base = white && !faint ? WHITE_EDGE : absorbanceOf(saturate(colour, 1.3), 0.02, 0.995);
  const edgeInk: Rgb = [base[0] * 0.93, base[1] + 0.004, base[2] * 1.12];
  const bodyInk: Rgb = [base[0] * 1.1 + 0.02, base[1] * 0.98, base[2] * 0.9];
  const [shiftA, shiftB] = seedShift(seed, 0.731, 0.377);
  const runsOff = wash.runsTo.some(Boolean);
  const light = wash.light();
  const onPaper = { ...patch, x: patch.x + context.x, y: patch.y + context.y };
  const bloom = context.scratch.take(size);
  const drift = context.scratch.take(size);
  noiseField(noiseTile('cloud'), onPaper, 0.42 / unit, [shiftA, shiftB], bloom);
  noiseField(noiseTile('drift'), onPaper, 0.5 / unit, [shiftA, shiftB], drift);
  const backrun = big > 0.3 ? context.scratch.take(size) : drift;
  if (big > 0.3) noiseField(noiseTile('drift'), onPaper, 0.43 / unit, [shiftB, shiftA], backrun);
  const dryBack = runsOff ? context.scratch.take(size) : drift;
  if (runsOff) noiseField(noiseTile('drift'), onPaper, 0.21 / unit, [shiftA + 37, shiftB + 91], dryBack);
  const speckle = textureTile('cloud2', 1.6 / unit);
  const speckleAt = [Math.floor(shiftA * 3.7 * unit) + context.x, Math.floor(shiftB * 3.7 * unit) + context.y] as const;
  const edgeSoft = clamp(thick * 0.1, 0.7 * unit, 1.5 * unit);
  const pool = clamp(thick / (6 * unit), 0.35, 1);
  const granule = white ? 0 : clamp(thick / (9 * unit) - 0.35, 0, 1) * unit;
  const blooming = thick > 40 * unit ? 0.09 + (3.6 * unit) / thick : 0.19;
  const fadeIn = clamp((thick - (glazed ? 30 : 20) * unit) * 0.4, 0, 13 * unit);
  const paleFade = alpha < 0.8 && lightness > 0.78 ? Math.min(0.5 * thick, 15 * unit) * clamp((thick - 15 * unit) / (30 * unit), 0, 1) : 0;
  const tintDepth = channelSpread(colour) > 0.22 && lightness > 0.4 ? Math.min(0.95 * thick, 58 * unit) : Math.min(0.45 * thick, 8 * unit);
  const { sides } = context;
  const round = Math.min(0.42 * Math.min(sides[2] - sides[0], sides[3] - sides[1]), 0.9 * Math.min(wash.box[2] - wash.box[0], wash.box[3] - wash.box[1]));
  const fromSides = sideDistance(wash, sides, round);
  const cloud = noiseTile('cloud');
  const tone: WashTone = { unit, thick, big, white, faint, lightness, edgeSoft, pool, granule, blooming };
  for (let row = 0; row < patch.tall; row++) {
    const y = patch.y + row;
    for (let column = 0; column < patch.wide; column++) {
      const at = row * patch.wide + column;
      const inside = covered[at]!;
      if (inside <= 0) continue;
      const x = patch.x + column;
      const pixel = y * context.wide + x;
      const sample: WashSample = {
        swell: bloom[at]!,
        grain: textureAt(speckle, x + speckleAt[0], y + speckleAt[1]),
        tooth: textureAt(rough, x + context.x, y + context.y),
        wander: drift[at]!,
        depth: deep[at]!,
        lit: light[at]!,
        lower: row / patch.tall - 0.5,
      };
      let dried = 1;
      let edgeDepth = sample.depth;
      if (runsOff) {
        const margin = fromSides(x, y) - dryingReach(tone, sample, dryBack[at]!);
        if (margin <= 0) continue;
        const softness = unit * (1.5 + 30 * smoothstep(-0.7, 0.9, 0.7 * sample.wander - 0.5 * sample.swell));
        dried = smoothstep(0, 1, margin / softness);
        if (softness < 7 * unit) edgeDepth = Math.min(edgeDepth, margin);
      }
      const fade = Math.max(paleFade, fadeIn * smoothstep(0.35, 1.25, sample.wander + 0.25 * sample.swell));
      const onSheet = inside * dried * (fade > 1 ? smoothstep(0, 1, (sample.depth + 0.5) / fade) : 1);
      if (!faint && onSheet > 0) {
        layOver(context, pixel, paper, alpha * onSheet);
        liftTo(context, pixel, paper, onSheet * (glazed ? 0.86 : 1));
      }
      const ragged = raggedEdge(tone, sample);
      let cover = edgeRise(sample.depth - ragged, fade);
      if (cover <= 0) continue;
      if (sample.depth < 1) cover = Math.min(cover, inside);
      cover *= dried;
      let density = washDensity(tone, sample) + pooledEdge(tone, sample, edgeDepth - ragged, fade);
      if (!white && thick > 6 * unit) density += bloomDensity(tone, sample, backrun[at]!);
      density -= sample.tooth * (0.5 + 0.5 * big) * (0.032 + 0.036 * lightness);
      const glint = 2 * sample.lit + 0.42 * sample.tooth;
      if (glint > 0.9 && sample.lit > 0.02 && big > 0.2 && !faint && lightness < 0.8) {
        const scatter = 0.62 * sampleNoise(cloud, shiftB + (0.5 * (x + context.x)) / unit, shiftA + (3.1 * (y + context.y)) / unit);
        cover *= 1 - 0.8 * smoothstep(3.05, 3.3, glint + scatter);
      }
      if (!white) density = Math.max(0.2, density);
      if (faint) {
        const tint = clamp(cover * smoothstep(0, tintDepth, sample.depth + 0.5), 0, 1);
        liftTo(context, pixel, paper, tint * 0.8);
        layOver(context, pixel, colour, clamp(tint * alpha * (0.55 + 0.55 * density), 0, 1));
        continue;
      }
      soak(context, pixel, edgeInk, bodyInk, clamp(0.5 + 0.34 * sample.swell, 0, 1), density * cover * (glazed ? 0.5 + 0.5 * alpha : 1));
    }
  }
}

function watercolorLine(context: PaintContext, line: Line): void {
  const { unit, paper, rough } = context;
  const { patch, width, dashes, colour, alpha } = line;
  const ink = colour === undefined;
  const wide = width > context.wall;
  const penLine = ink && !wide;
  const rings = line.rings.map((ring, index) => ({ ring, round: line.round[index] === true })).filter(({ round }) => !(penLine && line.shows && round));
  if (rings.length === 0) return;
  const allRound = penLine && rings.every(({ round }) => round);
  const size = patch.wide * patch.tall;
  const [strength, cover] = [context.scratch.takeClear(size), context.scratch.takeClear(size)];
  const half = Math.max(0.45, unit, (allRound ? 0.75 : 1) * width * (wide ? 0.48 : !ink ? 0.5 : width < 1.6 * unit ? 0.44 : 0.42));
  const brush: Brush = {
    ...LOADED_BRUSH,
    half,
    along: LOADED_BRUSH.along / unit,
    pace: LOADED_BRUSH.pace / unit,
    ...(!wide && width < 3 * unit && { soft: 1, vary: 0.2, tooth: 0.04 }),
    ...(wide && { soft: 1, hairs: 0.1, dry: 0, tooth: 0, vary: 0.06 }),
  };
  const target = { patch, strength, cover, tooth: context.tooth, grain: [context.x, context.y] as const };
  for (const { ring, round } of rings) strokeRuns(ring, brush, { width, dashes, unit, ...(round && { lifts: line.lifts }) }, line.dice, (points, runBrush, seed) => brushRun(points, runBrush, seed, target));
  line.shown(cover);
  const pigment = absorbanceOf(colour ?? EDGE_TONE, 0.02, 0.995);
  for (let row = 0; row < patch.tall; row++)
    for (let column = 0; column < patch.wide; column++) {
      const at = row * patch.wide + column;
      const share = cover[at]! * (allRound ? 0.75 : 1);
      if (share <= 0.004) continue;
      const [x, y] = [patch.x + column, patch.y + row];
      const pixel = y * context.wide + x;
      liftTo(context, pixel, paper, share * alpha * 0.9);
      if (!ink || wide) layOver(context, pixel, paper, share * alpha);
      soak(context, pixel, pigment, pigment, 0, share * alpha * ((wide ? 0.82 : 1) + 0.3 * strength[at]! - 0.1 * textureAt(rough, x + context.x, y + context.y)));
    }
}

export const WATERCOLOR: Medium = { wander: [0.9, 1.1], pad: 3, ink: EDGE_TONE, tooth: 1, rough: 1.7, sheet: true, stacked: false, area: watercolorArea, line: watercolorLine };

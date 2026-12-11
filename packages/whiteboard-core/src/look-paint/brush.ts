/**
 * Brushes for the painted looks. A stroke is laid as a run of overlapping
 * quads along its line, each pixel taking a share of the brush by how far
 * it lies from the middle of the line, roughened by the brush's hairs and
 * the paper's tooth. The driver breaks an outline into the runs a hand
 * would draw: at sharp corners, between dashes and where it runs along the
 * frame.
 */

import { noiseTile, textureAt, type PaintDice } from './noise.ts';
import { clamp, pathLength, type Patch } from './raster.ts';

/** How a brush lays paint. Lengths are in pixels unless said otherwise. */
export interface Brush {
  /** Half the brush's width, in pixels (each line sets its own). */
  half: number;
  /** Paint builds up where the brush passes again (a felt tip), instead of settling at its own strength. */
  adds: boolean;
  /** Base strength of the paint the brush leaves. */
  colour: number;
  /** How much of each pass lands. */
  strength: number;
  /** Width of the brush's soft edge. */
  soft: number;
  /** How much the hairs vary the paint. */
  hairs: number;
  /** Hair grain across the line (cells per half width) and along it (cells per pixel). */
  across: number;
  along: number;
  /** How much the brush runs dry towards the end of a run. */
  dry: number;
  /** How much the paper's tooth breaks the paint up. */
  tooth: number;
  /** Length over which a run swells in and thins out. */
  taper: number;
  /** How much the width wobbles along the line, and how fast (cycles per pixel). */
  vary: number;
  pace: number;
  /** How much the width follows the light (wider on the shaded side of a shape). */
  shaded: number;
}

/** A brush that lays plain full-strength paint with a hard edge; each preset changes what it needs. */
const PLAIN_BRUSH: Brush = {
  half: 1,
  soft: 1,
  strength: 1,
  colour: 0,
  adds: false,
  taper: 0,
  vary: 0,
  pace: 0,
  shaded: 0,
  hairs: 0,
  across: 1,
  along: 0,
  tooth: 0,
  dry: 0,
};

/** A brush: the plain round brush with `changes` made to it. */
export function brushOf(changes: Partial<Brush>): Brush {
  return { ...PLAIN_BRUSH, ...changes };
}

/** Where a brush leaves its paint: the strength of the paint and how much of each pixel it covers. */
export interface BrushTarget {
  patch: Patch;
  strength: Float32Array;
  cover: Float32Array;
  /** The paper's tooth texture and where the surface sits on it. */
  tooth: Float32Array;
  grain: readonly [number, number];
}

/** Most dabs one run lays before it gives up. */
const MOST_DABS = 200000;

/** A triangle wave eased at its turns, between −1 and 1. */
function easedWave(value: number): number {
  const phase = value - Math.floor(value);
  const tri = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
  return tri * tri * (3 - 2 * tri) * 2 - 1;
}

/** Where a row crosses a convex quad (corners as x, y pairs in order): its leftmost and rightmost x. */
function rowSpan(corners: Float64Array, y: number): [number, number] {
  let [left, right] = [Infinity, -Infinity];
  for (let corner = 0; corner < 4; corner++) {
    const [ax, ay] = [corners[corner * 2]!, corners[corner * 2 + 1]!];
    const next = ((corner + 1) % 4) * 2;
    const [bx, by] = [corners[next]!, corners[next + 1]!];
    if (ay <= y === by <= y) continue;
    const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return [left, right];
}

/** One stretch of a run: from `from` to `to`, its half width growing from `startHalf` to `endHalf`. */
interface Stretch {
  from: readonly [number, number];
  to: readonly [number, number];
  startHalf: number;
  endHalf: number;
  /** Distance along the run where the stretch starts, and the run's whole length. */
  travelled: number;
  total: number;
}

/** Lays one stretch of a run; gives how much work it was. */
function layStretch(stretch: Stretch, corners: Float64Array, brush: Brush, target: BrushTarget, salt: readonly [number, number]): number {
  const { patch } = target;
  const xs = [corners[0]!, corners[2]!, corners[4]!, corners[6]!];
  const ys = [corners[1]!, corners[3]!, corners[5]!, corners[7]!];
  if (Math.max(...xs) < patch.x || Math.min(...xs) > patch.x + patch.wide) return 8;
  const length = Math.hypot(stretch.to[0] - stretch.from[0], stretch.to[1] - stretch.from[1]);
  const [dx, dy] = [(stretch.to[0] - stretch.from[0]) / length, (stretch.to[1] - stretch.from[1]) / length];
  const edge = 1 / Math.max(1, brush.soft);
  const hairs = noiseTile('tooth');
  let work = 0;
  const firstRow = Math.max(patch.y, Math.ceil(Math.min(...ys) - 0.5));
  const lastRow = Math.min(patch.y + patch.tall - 1, Math.floor(Math.max(...ys) - 0.5));
  for (let y = firstRow; y <= lastRow; y++) {
    const [left, right] = rowSpan(corners, y + 0.5);
    const start = Math.max(patch.x, Math.ceil(left - 0.5));
    const end = Math.min(patch.x + patch.wide, Math.ceil(right - 0.5));
    work += 8 + Math.max(0, end - start);
    for (let x = start; x < end; x++) {
      const [px, py] = [x + 0.5 - stretch.from[0], y + 0.5 - stretch.from[1]];
      const along = px * dx + py * dy;
      const across = py * dx - px * dy;
      const half = stretch.startHalf + (stretch.endHalf - stretch.startHalf) * clamp(along / length, 0, 1);
      let share = (half - Math.abs(across)) * edge + 0.5;
      if (share <= 0) continue;
      share = Math.min(1, share);
      const gone = stretch.travelled + along;
      const hair = hairs[((((gone * brush.along + salt[1]) | 0) & 255) << 8) + ((((across / brush.half) * brush.across + salt[0]) | 0) & 255)]!;
      let held = 1;
      if (brush.dry > 0) held = 1 - brush.dry * (gone / stretch.total) + hair * 0.5 * brush.dry;
      if (brush.tooth > 0) held += brush.tooth * textureAt(target.tooth, x + target.grain[0], y + target.grain[1]);
      if (held <= 0) continue;
      share *= Math.min(1, held) * brush.strength;
      const paint = brush.colour + brush.hairs * hair;
      const at = (y - patch.y) * patch.wide + x - patch.x;
      target.strength[at]! += brush.adds ? share * paint : share * (paint - target.strength[at]!);
      target.cover[at]! += share * (1 - target.cover[at]!);
    }
  }
  return work;
}

/**
 * Lays a brush along `points` (a run, at least two points), its half width
 * `brush.half` pixels, swelling in and out over `brush.taper`. `seed` (16
 * bits) picks where the hair grain starts.
 */
export function brushRun(points: readonly (readonly [number, number])[], brush: Brush, seed: number, target: BrushTarget): void {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += Math.hypot(points[index]![0] - points[index - 1]![0], points[index]![1] - points[index - 1]![1]);
  if (points.length < 2 || total < 0.05) return;
  const salt: [number, number] = [seed & 255, (seed >> 8) & 255];
  const corners = new Float64Array(8);
  const reach = 0.5 + brush.soft / 2;
  let [travelled, normalX, normalY, half, work] = [0, 0, 0, 0, 0];
  for (let index = 0; index < points.length && work < MOST_DABS; index++) {
    const point = points[index]!;
    const before = points[Math.max(0, index - 1)]!;
    const after = points[Math.min(points.length - 1, index + 1)]!;
    const span = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    const [nx, ny] = [-(after[1] - before[1]) / span, (after[0] - before[0]) / span];
    const step = Math.hypot(point[0] - before[0], point[1] - before[1]);
    const reached = travelled + step;
    let width = 1;
    if (brush.taper > 0 && reached < brush.taper) width = Math.sqrt(reached / brush.taper) * 0.85 + 0.15;
    if (brush.taper > 0 && total - reached < brush.taper) width *= Math.sqrt(Math.max(0, total - reached) / brush.taper) * 0.9 + 0.1;
    if (brush.vary > 0) width *= 1 + brush.vary * (0.6 * easedWave(reached * brush.pace + salt[0] * 0.37) + 0.4 * easedWave(reached * brush.pace * 2.3 + salt[1] * 0.61));
    width = Math.max(0.12, width * (1 + brush.shaded * (nx * 0.55 + ny * 0.83)));
    const pointHalf = brush.half * width;
    if (index > 0 && step > 0.001) {
      const [near, far] = [half + reach, pointHalf + reach];
      corners.set([before[0] + normalX * near, before[1] + normalY * near, point[0] + nx * far, point[1] + ny * far, point[0] - nx * far, point[1] - ny * far, before[0] - normalX * near, before[1] - normalY * near]);
      work += layStretch({ from: before, to: point, startHalf: half, endHalf: pointHalf, travelled, total }, corners, brush, target, salt);
    }
    [travelled, normalX, normalY, half] = [reached, nx, ny, pointHalf];
  }
}

/** True when a polyline winds clockwise on screen (y down). */
function clockwise(points: readonly (readonly [number, number])[]): boolean {
  let twice = 0;
  for (let index = 0; index < points.length; index++) {
    const [a, b] = [points[index]!, points[(index + 1) % points.length]!];
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return twice > 0;
}

/** How a stroke is broken into runs. */
export interface StrokePlan {
  /** The line's width in pixels. */
  width: number;
  /** Dash lengths in pixels (none: solid). */
  dashes: readonly number[];
  /** Pixels per paint unit. */
  unit: number;
  /** Segments the brush lifts over (they lie along the frame). */
  lifts?: (from: readonly [number, number], to: readonly [number, number]) => boolean;
}

/** How much shorter the taper of a broad line is (its ends stay full). */
const BROAD_TAPER = 0.12;

/**
 * Walks an outline the way a hand draws it and lays each run with `lay`:
 * runs break at sharp corners, between dashes and where the line runs along
 * the frame; each run's taper scales with its length and the line's width.
 */
export function strokeRuns(
  outline: { points: readonly (readonly [number, number])[]; closed: boolean },
  brush: Brush,
  plan: StrokePlan,
  dice: PaintDice,
  lay: (points: readonly (readonly [number, number])[], brush: Brush, seed: number) => void,
): void {
  const path = outline.closed ? [...outline.points, outline.points[0]!] : outline.points;
  const shaded = outline.closed ? (clockwise(outline.points) ? -brush.shaded : brush.shaded) : 0;
  const { width, dashes, unit } = plan;
  const stride = Math.max(1.5, 2.5 * unit);
  let run: (readonly [number, number])[] = path.length > 0 ? [path[0]!] : [];
  let [drawing, dash, left] = [true, 0, dashes[0] ?? Infinity];
  const finish = (): void => {
    if (run.length > 1) {
      const unbroken = outline.closed && dashes.length === 0;
      const broad = width > 4.5 * unit ? BROAD_TAPER : 1;
      const taper = unbroken ? 0 : broad * Math.min(brush.taper * width, 0.3 * pathLength(run));
      let last = run[0]!;
      const spaced = run.filter((point, index) => {
        if (index !== 0 && index !== run.length - 1 && Math.hypot(point[0] - last[0], point[1] - last[1]) < width / 8) return false;
        last = point;
        return true;
      });
      lay(spaced, { ...brush, taper, shaded }, Math.floor(dice.roll() * 65536));
    }
    run = [];
  };
  for (let index = 1; index < path.length; index++) {
    const [from, to] = [path[index - 1]!, path[index]!];
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (length < 1e-4) continue;
    if (plan.lifts?.(from, to) === true) {
      finish();
      run.push(to);
      continue;
    }
    const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    if (drawing && run.length > 1) {
      const [a, b] = [run[run.length - 2]!, run[run.length - 1]!];
      const turn = ((b[0] - a[0]) * dx + (b[1] - a[1]) * dy) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
      if (turn < 0.55) {
        finish();
        run.push(b);
      }
    }
    for (let gone = 0; gone < length; ) {
      const move = Math.min(stride, length - gone, left);
      gone += move;
      left -= move;
      const point: [number, number] = [from[0] + dx * gone, from[1] + dy * gone];
      if (drawing) run.push(point);
      if (left > 1e-6 || dashes.length === 0) continue;
      if (drawing) finish();
      drawing = !drawing;
      dash = (dash + 1) % dashes.length;
      left = Math.max(0.3 * unit, dashes[dash]!);
      run = drawing ? [point] : [];
    }
  }
  if (drawing) finish();
}

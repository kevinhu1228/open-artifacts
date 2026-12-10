/**
 * The draft and comic looks: a drawing read as marks and drawn again by
 * hand. Each look is a {@link HandLook}: how opaque and translucent fills
 * are laid (flat color, paper, pencil strokes, halftone dots) and how
 * outlines and loose lines are inked. {@link drawHandLook} rewrites a
 * parsed drawing in place.
 *
 * A grid over the drawing remembers, cell by cell, which opaque fill is on
 * top, so strokes and dots only land where their area shows; lines over a
 * fill on a dark board keep the dark ink, lines on the bare board take the
 * board's ink; and on a dark board the comic look rims dark parts in the
 * board's ink so they do not sink into it.
 */

import { BOARD_THEME_COLORS, type ColorScheme } from '../theme.ts';
import { hexLuminance, hexToLch, tuneLookColor } from './look-color.ts';
import { lookNumberFormat, LookBudget, outlinesBox, pointsPathData, polylineSpan, ringArea, seededLookRandom, ShapeCoverage, stepPoints, boxesOverlap, type LookBox, type LookPoint } from './look-geometry.ts';
import { isOpaqueMark, LOOK_INK, LOOK_OPAQUE_ALPHA, readLookMarks, type LookMark, type LookPaint } from './look-marks.ts';
import { dotScreen, LOOK_LIGHT, pencilFill, penRibbons, type DotFillStyle, type PaintArea, type PencilFillStyle, type PenStyle } from './look-pencil.ts';
import { createSvgElement, type XmlElement } from './xml.ts';

/** A flat layer of color: the fill's own, or the paper under it. */
export interface FlatFillStyle {
  kind: 'flat';
  /** Lay the paper (white, or the board on a dark one) instead of the fill's color. */
  paper?: boolean;
  /** Nearly white fills fade out. */
  fadeWhite?: boolean;
  /** Only when the layers before it drew nothing (an area too small for strokes). */
  fallback?: boolean;
}

/** One layer of a fill. */
export type AreaFillStyle = FlatFillStyle | PencilFillStyle | DotFillStyle;

/** A look that redraws a drawing by hand. */
export interface HandLook {
  /** Ink for the pen's own color on a light board. */
  ink: string;
  /** Ink for the pen's own color on a dark board, everywhere (without it, dark ink stays on fills). */
  darkInk?: string;
  /** Lightness and chroma change of every color. */
  tune: readonly [number, number];
  /** Keep every fill layer after the first inside its shape. */
  clip?: boolean;
  opaque: readonly AreaFillStyle[];
  translucent: readonly AreaFillStyle[];
  /** How the outline of a filled shape is inked. */
  outline: PenStyle;
  /** How a line without a fill is inked. */
  line: PenStyle;
}

const DRAFT_PENCIL: Omit<PencilFillStyle, 'strength' | 'onDark'> = {
  kind: 'pencil',
  bow: 0.075,
  chain: 0.75,
  fan: 0.16,
  fit: 0.5,
  offset: [4, 3],
  overshoot: 11,
  pressure: 0.14,
  shortfall: 16,
  spacing: 0.8,
  turn: -6,
  width: 21,
};

/** Pencil: soft graphite lines, fills laid in broad strokes over paper. */
export const DRAFT_LOOK: HandLook = {
  ink: '#1d1a18',
  darkInk: '#efe9df',
  tune: [0.02, 1.12],
  opaque: [
    { kind: 'flat', paper: true },
    { ...DRAFT_PENCIL, fadeWhite: true, minSize: 26, onDark: [1.35, 0.02, 0.85], smallBoost: 0.28, strength: 0.66 },
    {
      ...DRAFT_PENCIL,
      bow: 0.1,
      chain: 0.6,
      fadeWhite: true,
      fan: 0.2,
      fit: 0.36,
      litOver: 0.05,
      minSize: 30,
      offset: [5, 4],
      onDark: [1.2, -0.02],
      overshoot: 7,
      pressure: 0.16,
      shortfall: 30,
      spacing: 1.05,
      strength: 0.36,
      tune: [-0.05, 1.12],
      turn: 8,
      width: 15,
    },
    { kind: 'flat', fadeWhite: true, fallback: true },
  ],
  translucent: [{ ...DRAFT_PENCIL, byAlpha: true, onDark: [1.3, 0.02, 0.85], strength: 1.4 }],
  outline: { drift: [1.2, 70], fade: 0.75, narrowest: 0.9, overshoot: 2, pressure: 0.5, retrace: 0.07, scale: 1.3, shade: 0.12, taper: [10, 20] },
  line: { drift: [1, 64], fade: 0.75, narrowest: 0.9, pressure: 0.5, scale: 1.2, taper: [10, 20] },
};

/** Comic: bold flat color with halftone shading and heavy brush ink. */
export const COMIC_LOOK: HandLook = {
  ink: '#111111',
  tune: [-0.005, 1.2],
  clip: true,
  opaque: [{ kind: 'flat' }, { kind: 'dots', floor: 0.05, minSize: 44, shade: 0.5, size: [0.4, 5], spacing: 7.4, strength: 0.9, tone: 0.12, tune: [-0.12, 1.15] }],
  translucent: [{ kind: 'flat' }, { kind: 'dots', inked: true, size: [0.4, 5], spacing: 7.4, strength: 0.45, tone: 1 }],
  outline: { drift: [0.4, 60], pressure: 0.3, scale: 1.15, shade: 0.5, taper: [6, 18] },
  line: { pressure: 0.4, scale: 1.2, taper: [8, 24] },
};

/** Ink for the pen's own color on the bare dark board when a look has no dark ink of its own. */
const BOARD_INK = '#ece7de';
/** The pen's own color, as a fill's darkness reads it. */
const INK_AS_COLOR = '#111111';
/** Most work (edge tests, samples) a look may do on one drawing. */
const MAX_HAND_WORK = 1_200_000;
/** Most path data a look may write. */
const MAX_HAND_CHARS = 400_000;
/** Fills lighter than this (OKLCH) count as light where ink is chosen by what lies under it. */
const LIGHT_FILL = 0.6;
/** Rims: luminance under which a fill or a line counts as dark on a dark board. */
const DARK_FILL_LUMINANCE = 0.17;
const DARK_LINE_LUMINANCE = 0.129;
/** Rims: their opacity. */
const RIM_OPACITY = 0.8;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** Root attributes a rewritten drawing keeps; the rest (paint, style) go with the old content. */
const KEPT_ROOT_ATTRIBUTES = /^(?:xmlns(?::.*)?|viewBox|width|height|preserveAspectRatio)$/;

/** An id prefix no element of the drawing uses yet. */
function unusedIdPrefix(root: XmlElement, base: string): string {
  const ids = [root, ...root.descendants()].map((node) => node.getAttribute('id') ?? '');
  let prefix = base;
  for (let attempt = 1; ids.some((id) => id.startsWith(prefix)); attempt++) prefix = `${base}${String(attempt)}-`;
  return prefix;
}

/** A mark split into the parts its fill is laid on one by one: apart outlines alone, otherwise the whole. */
function fillParts(mark: LookMark): Array<{ mark: LookMark; whole: boolean }> {
  const boxes = mark.outlines.map((outline) => outlinesBox([outline]));
  const apart = boxes.length > 1 && boxes.length < 40 && !boxes.some((box, index) => boxes.some((other, later) => later > index && boxesOverlap(box, other)));
  if (!apart) return [{ mark, whole: true }];
  return mark.outlines.map((outline, index) => ({ mark: { ...mark, outlines: [outline], box: boxes[index]! }, whole: false }));
}

/** A grid of cells over a drawing, filled from shapes along each row's middle. */
class CellGrid {
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  private readonly budget: LookBudget;

  constructor(cell: number, size: readonly [number, number], budget: LookBudget) {
    this.cell = cell;
    this.budget = budget;
    this.columns = Math.ceil(size[0] / cell) + 2;
    this.rows = Math.ceil(size[1] / cell) + 2;
  }

  /** The cell a point falls in, or -1 off the grid. */
  at([x, y]: Readonly<LookPoint>): number {
    const [column, row] = [Math.floor(x / this.cell), Math.floor(y / this.cell)];
    return column < 0 || row < 0 || column >= this.columns || row >= this.rows ? -1 : row * this.columns + column;
  }

  /** Calls `mark` with every cell whose center the shape covers. */
  cover(shape: ShapeCoverage, mark: (cell: number) => void): void {
    const { cell, columns } = this;
    const [top, bottom] = [Math.max(0, Math.floor(shape.box[1] / cell)), Math.min(this.rows - 1, Math.ceil(shape.box[3] / cell))];
    for (let row = top; row <= bottom && this.budget.spend(1); row++) {
      const before = shape.work;
      const spans = shape.spans((row + 0.5) * cell);
      this.budget.spend(1 + shape.work - before);
      for (const [from, to] of spans) {
        const [first, last] = [Math.max(0, Math.ceil(from / cell - 0.5)), Math.min(columns - 1, Math.floor(to / cell - 0.5))];
        if (!this.budget.spend(1 + Math.max(0, last - first) / 8)) return;
        for (let column = first; column <= last; column++) mark(row * columns + column);
      }
    }
  }
}

/** How lit a point is (-1–1) by where it sits in a box: the side toward the light most, the far side least. */
function litAt([x, y]: Readonly<LookPoint>, box: Readonly<LookBox>): number {
  const [halfWidth, halfHeight] = [(box[2] - box[0]) / 2, (box[3] - box[1]) / 2];
  const across = (x - box[0] - halfWidth) / (halfWidth || 1);
  const down = (y - box[1] - halfHeight) / (halfHeight || 1);
  return clamp(-0.9 * (LOOK_LIGHT[0] * across + LOOK_LIGHT[1] * down), -1, 1);
}

/** Path data along the edges of a shape that border its inside (skipping slivers thinner than a tenth of a unit). */
function fillRimPath(mark: LookMark, unit: number, format: (value: number) => string, budget: LookBudget): string {
  const shape = new ShapeCoverage(mark.outlines, mark.evenOdd);
  let d = '';
  for (const { points } of mark.outlines) {
    const large = Math.abs(ringArea(points)) > unit * unit;
    const runs: LookPoint[][] = [[]];
    points.forEach((point, index) => {
      const next = points[(index + 1) % points.length]!;
      let borders = large;
      if (budget.open) {
        const [mx, my] = [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2];
        const scale = unit / 10 / (Math.hypot(next[0] - point[0], next[1] - point[1]) || 1);
        const [ox, oy] = [(point[1] - next[1]) * scale, (next[0] - point[0]) * scale];
        const before = shape.work;
        borders = shape.contains([mx + ox, my + oy]) || shape.contains([mx - ox, my - oy]);
        budget.spend(shape.work - before + points.length / 50);
      }
      const run = runs.at(-1)!;
      if (borders) run.push(...(run.length === 0 ? [point, next] : [next]));
      else runs.push([]);
    });
    d += runs.length === 1 ? pointsPathData(points, true, format) : runs.map((run) => (run.length > 1 ? pointsPathData(run, false, format) : '')).join('');
  }
  return d;
}

/**
 * Rewrites a drawing (in place) in a hand-drawn look for a board color
 * scheme. Parts in `skip` and parts the look cannot redraw stay as drawn;
 * `cuts` are the parts marked as section cuts. Returns false, leaving the
 * drawing untouched, when it has no `0 0 W H` viewBox, is too big to redraw
 * or the redrawing would run too long.
 */
export function drawHandLook(root: XmlElement, look: HandLook, scheme: ColorScheme, size: [number, number], skip: ReadonlySet<XmlElement>, cuts: ReadonlySet<XmlElement>): boolean {
  const drawing = readLookMarks(root, size, skip, cuts);
  if (drawing === undefined) return false;
  const { marks } = drawing;
  const unit = Math.max(size[0], size[1]) / 800;
  const format = lookNumberFormat(unit);
  const budget = new LookBudget(MAX_HAND_WORK);
  const limit = { chars: MAX_HAND_CHARS };
  const dark = scheme === 'dark';
  const penInk = dark && look.darkInk !== undefined ? look.darkInk : look.ink;
  const boardInk = dark ? (look.darkInk ?? BOARD_INK) : look.ink;
  const paper = dark && look.darkInk !== undefined ? BOARD_THEME_COLORS.dark.paper : '#ffffff';
  const colorOf = (color: string): string => (color === LOOK_INK ? penInk : tuneLookColor(color, ...look.tune));
  const grid = new CellGrid(2 * unit, size, budget);
  const top = new Int16Array(grid.columns * grid.rows).fill(-1);
  const covers: Array<{ index: number; shape: ShapeCoverage }> = [];
  const tested = <T>(shape: ShapeCoverage, test: () => T): T => {
    const before = shape.work;
    const result = test();
    budget.spend(1 + shape.work - before);
    return result;
  };
  for (const [index, mark] of marks.entries()) {
    if (!budget.spend(mark.outlines.reduce((total, outline) => total + 2 * outline.points.length + polylineSpan(outline.points) / (12 * unit), 0))) return false;
    if (!isOpaqueMark(mark)) continue;
    const shape = new ShapeCoverage(mark.outlines, mark.evenOdd);
    covers.push({ index, shape });
    grid.cover(shape, (cell) => (top[cell] = index));
  }
  /** True when an opaque fill drawn before mark `index` covers the point. */
  const underFill = (point: LookPoint, index: number): boolean => {
    for (const cover of covers) {
      if (cover.index >= index || !budget.open) return false;
      if (tested(cover.shape, () => cover.shape.contains(point))) return true;
    }
    return false;
  };
  /** The ink a pen-colored fill takes: dark where most of it lies over earlier fills, else the board's ink. */
  const inkFillColor = (mark: LookMark, index: number): string => {
    if (penInk === boardInk) return penInk;
    const shape = new ShapeCoverage(mark.outlines, mark.evenOdd);
    const [x0, y0, x1, y1] = mark.box;
    const grid5 = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((across) => [0.1, 0.3, 0.5, 0.7, 0.9].map((down): LookPoint => [x0 + (x1 - x0) * across, y0 + (y1 - y0) * down]));
    const inside = grid5.filter((point) => tested(shape, () => shape.contains(point)));
    const samples = inside.length > 0 ? inside : (mark.outlines[0]?.points ?? []).slice(0, 25);
    return 2 * samples.filter((point) => underFill(point, index)).length > samples.length ? penInk : boardInk;
  };
  const areaOf = (mark: LookMark, index: number, random: () => number): PaintArea => {
    const fill = mark.fill!;
    const area = mark.outlines.reduce((total, outline) => total + Math.abs(ringArea(outline.points)), 0);
    const [width, height] = [mark.box[2] - mark.box[0], mark.box[3] - mark.box[1]];
    const lightness = hexToLch(fill.color === LOOK_INK ? INK_AS_COLOR : fill.color).lightness;
    const opaque = isOpaqueMark(mark);
    let sees: (point: LookPoint) => boolean;
    if (opaque) sees = (point) => top[grid.at(point)] === index;
    else {
      const own = new Uint8Array(grid.columns * grid.rows);
      if (budget.spend((grid.columns * grid.rows) / 64)) grid.cover(new ShapeCoverage(mark.outlines, mark.evenOdd), (cell) => (own[cell] = 1));
      sees = (point) => own[grid.at(point)] === 1;
    }
    const side = Math.sqrt(area);
    const small = Math.min(1, side / (60 * unit));
    const thin = area / Math.max(6 * unit, 0.8 * Math.hypot(width, height));
    const darkness = opaque ? clamp((0.9 - lightness) / 0.55, 0, 1) : clamp((0.97 - lightness) / 0.25, 0, 1) * fill.alpha;
    return {
      unit,
      cell: grid.cell,
      format,
      budget,
      random,
      seed: Math.floor(9973 * random()),
      box: mark.box,
      outlines: mark.outlines,
      side,
      small,
      thin,
      dark: darkness,
      sees,
      lit: (point) => litAt(point, mark.box),
    };
  };
  const shapeOf = (mark: LookMark, whole: boolean): XmlElement => {
    if (whole && mark.shape !== undefined) {
      const shape = mark.shape();
      if (mark.evenOdd) {
        shape.setAttribute('fill-rule', 'evenodd');
        shape.setAttribute('clip-rule', 'evenodd');
      }
      return shape;
    }
    const path = createSvgElement('path');
    path.setAttribute('d', mark.outlines.map((outline) => pointsPathData(outline.points, true, format)).join(''));
    if (mark.evenOdd) {
      path.setAttribute('fill-rule', 'evenodd');
      path.setAttribute('clip-rule', 'evenodd');
    }
    return path;
  };
  /** One fill layer for a part of a mark. */
  const layer = (style: AreaFillStyle, mark: LookMark, whole: boolean, index: number, area: PaintArea): XmlElement[] => {
    const fill = mark.fill!;
    const color = fill.color === LOOK_INK ? inkFillColor(mark, index) : colorOf(fill.color);
    const { lightness, chroma } = hexToLch(fill.color === LOOK_INK ? INK_AS_COLOR : fill.color);
    const fade = style.kind !== 'dots' && style.fadeWhite === true ? clamp(Math.max((1 - lightness) / 0.07, chroma / 0.04), 0, 1) : 1;
    if (fade < 0.015) return [];
    if (style.kind === 'flat') {
      const shape = shapeOf(mark, whole);
      shape.setAttribute('fill', style.paper === true ? paper : color);
      shape.setAttribute('fill-opacity', (isOpaqueMark(mark) ? fade : fill.alpha).toFixed(2));
      return [shape];
    }
    if ((style.kind === 'dots' ? area.side : Math.min(area.side, 2.5 * area.thin)) < (style.minSize ?? 0) * unit) return [];
    if (style.kind === 'dots') return dotScreen(style, area, style.inked === true ? penInk : tuneLookColor(color, ...(style.tune ?? [0, 1])));
    let strength = (style.strength + (style.smallBoost ?? 0) * (1 - area.small)) * fade * (style.byAlpha === true ? fill.alpha : 1);
    let shade = tuneLookColor(color, ...(style.tune ?? [0, 1]));
    if (dark) {
      const [boost, lift, least = 0] = style.onDark;
      strength = Math.min(1, Math.max(boost * strength, least * Math.min(1, 4 * strength)));
      shade = tuneLookColor(shade, lift, 1.05);
    }
    const strokes = pencilFill(style, area, shade, strength, limit);
    return strokes === undefined ? [] : [strokes];
  };
  /** Whether a mark gets a rim on a dark board, for its fill and its outline. */
  const rimsOf = (mark: LookMark, index: number): { fill: boolean; stroke: boolean } => {
    const fill = mark.fill !== undefined && mark.fill.alpha >= LOOK_OPAQUE_ALPHA ? mark.fill : undefined;
    const stroke = mark.stroke !== undefined && mark.stroke.alpha >= LOOK_OPAQUE_ALPHA && mark.stroke.width >= unit / 2 ? mark.stroke : undefined;
    const isDark = (paint: LookPaint, ofFill: boolean): boolean => {
      if (paint.color !== LOOK_INK) return hexLuminance(paint.color) < (ofFill ? DARK_FILL_LUMINANCE : DARK_LINE_LUMINANCE);
      return ofFill ? inkFillColor(mark, index) === penInk : mark.fill !== undefined;
    };
    const darkFill = fill !== undefined && isDark(fill, true);
    const darkStroke = stroke !== undefined && isDark(stroke, false) && (fill === undefined || darkFill || stroke.width >= 8 * unit);
    const openEdge = stroke === undefined || stroke.dashes.length > 0 || mark.outlines.some((outline) => !outline.closed);
    return { fill: darkFill && openEdge, stroke: darkStroke };
  };
  const rimsWanted = dark && look.darkInk === undefined;
  const prefix = unusedIdPrefix(root, 'wbh-');
  const drawn: Array<XmlElement | (() => XmlElement)> = [];
  const clips: XmlElement[] = [];
  let rims = '';
  for (const [index, mark] of marks.entries()) {
    if (limit.chars < 0 || !budget.spend(1)) return false;
    if (mark.kept !== undefined) {
      drawn.push(mark.kept);
      continue;
    }
    const random = seededLookRandom(mark.seed);
    const rim = rimsWanted ? rimsOf(mark, index) : { fill: false, stroke: false };
    if (rim.fill) rims += fillRimPath(mark, unit, format, budget);
    if (mark.fill !== undefined)
      for (const { mark: part, whole } of fillParts(mark)) {
        if (!budget.spend(200) || limit.chars < 0) return false;
        const area = areaOf(part, index, random);
        const styles = isOpaqueMark(mark) ? look.opaque : look.translucent;
        const [first, ...rest] = styles;
        const base = first?.kind === 'flat' ? layer(first, part, whole, index, area) : [];
        const over: XmlElement[] = [];
        for (const style of first?.kind === 'flat' ? rest : styles) {
          if (style.kind === 'flat' && style.fallback === true && over.length > 0) continue;
          over.push(...layer(style, part, whole, index, area));
        }
        drawn.push(...base);
        if (look.clip === true && over.length > 0) {
          const id = `${prefix}${String(clips.length)}`;
          const clip = createSvgElement('clipPath');
          clip.setAttribute('id', id);
          clip.appendChild(shapeOf(part, whole));
          clips.push(clip);
          const group = createSvgElement('g');
          group.setAttribute('clip-path', `url(#${id})`);
          group.append(...over);
          drawn.push(group);
        } else drawn.push(...over);
      }
    const stroke = mark.stroke;
    if (stroke === undefined) continue;
    const filled = mark.fill !== undefined;
    const colorAt = (point: LookPoint): string => (stroke.color !== LOOK_INK ? colorOf(stroke.color) : filled || underFill(point, index) ? penInk : boardInk);
    const pen = filled ? look.outline : look.line;
    const opacity = stroke.alpha * (1 - (pen.fade ?? 0) * Math.max(0, 1 - stroke.width / (2.2 * unit)));
    const ribbons = penRibbons(pen, {
      outlines: mark.outlines,
      width: stroke.width,
      dashes: stroke.dashes,
      closeAll: filled,
      unit,
      random,
      seed: Math.floor(random() * 9973),
      format,
      budget,
      colors: (piece) => {
        if (!dark || filled || stroke.color !== LOOK_INK || penInk === boardInk) return [{ points: piece, color: colorAt(piece[piece.length >> 1]!) }];
        const runs: Array<{ points: LookPoint[]; color: string }> = [];
        for (const point of stepPoints(piece, false, 4 * unit)) {
          const color = colorAt(point);
          const run = runs.at(-1);
          run?.points.push(point);
          if (run?.color !== color) runs.push({ points: [point], color });
        }
        return runs.filter((run) => run.points.length > 1);
      },
    });
    for (const [color, d] of ribbons) {
      limit.chars -= d.length;
      const path = createSvgElement('path');
      path.setAttribute('d', d);
      path.setAttribute('fill', color);
      path.setAttribute('fill-opacity', opacity.toFixed(2));
      drawn.push(path);
      if (rim.stroke) rims += d;
    }
  }
  if (limit.chars < 0 || !budget.open) return false;
  for (const attribute of [...root.attributes]) if (!KEPT_ROOT_ATTRIBUTES.test(attribute.name)) root.removeAttribute(attribute.name);
  for (const child of [...root.childNodes]) child.remove();
  root.setAttribute('color', boardInk);
  if (clips.length > 0) {
    const defs = createSvgElement('defs');
    defs.append(...clips);
    root.appendChild(defs);
  }
  if (rims !== '' && rims.length <= limit.chars) {
    const rim = createSvgElement('path');
    rim.setAttribute('d', rims);
    rim.setAttribute('fill', 'none');
    rim.setAttribute('stroke', boardInk);
    rim.setAttribute('stroke-opacity', String(RIM_OPACITY));
    rim.setAttribute('stroke-width', format(2 * Math.min(Math.max(1.3, 2 * unit), 4.5 * unit)));
    rim.setAttribute('stroke-linejoin', 'round');
    rim.setAttribute('stroke-linecap', 'round');
    root.appendChild(rim);
  }
  root.append(...drawn.map((part) => (typeof part === 'function' ? part() : part)));
  return true;
}

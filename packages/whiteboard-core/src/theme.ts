/**
 * Board colors: the named fills and inks, their light and dark variants, and
 * the contrast rules that pick readable text on any fill.
 *
 * Elements store color *names* (or a `#rrggbb`); everything here turns a
 * name into paint for a color scheme. Functions take the scheme explicitly,
 * so they are pure and work in Node (exports, checks) as in the page.
 */

import { FILL_COLOR_ALIASES, HEX_COLOR_PATTERN, type FillColor, type InkColor, type InkColorName, type NoteColor, type ShapeElement } from './schema.ts';

/** Light or dark board. */
export type ColorScheme = 'light' | 'dark';

/** Fills of notes, sections and table headers (light theme). */
export const BLOCK_COLORS: Readonly<Record<NoteColor, string>> = {
  yellow: '#F9E56F',
  peach: '#F9BD85',
  pink: '#F7ABC9',
  green: '#AEE2AB',
  blue: '#9DC8F7',
  purple: '#C6BDFA',
  white: '#EFEFEF',
};

/** Named inks on a light board. */
export const INK_COLORS: Readonly<Record<InkColorName, string>> = {
  ink: '#0B0B0B',
  terracotta: '#CC6B49',
  blue: '#2F7CC4',
  green: '#2E8B57',
  purple: '#7C5CBF',
};

/** The default ink on a dark board. */
export const DARK_THEME_INK = '#EFEFEF';

/** Named inks on a dark board. */
export const DARK_INK_COLORS: Readonly<Record<InkColorName, string>> = {
  ink: DARK_THEME_INK,
  terracotta: '#F0A77F',
  blue: '#9CCDE8',
  green: '#B7DFA4',
  purple: '#CDB6EC',
};

/** Shape fills (stronger than note fills). */
export const SHAPE_FILL_COLORS: Readonly<Record<NoteColor, string>> = {
  yellow: '#F5D515',
  peach: '#ED953D',
  pink: '#EE7FAC',
  green: '#72D071',
  blue: '#6AABF1',
  purple: '#A89AF0',
  white: DARK_THEME_INK,
};

/** A white shape is drawn light gray so it shows on the paper. */
export const WHITE_SHAPE_FILL = '#D1D1D1';

/** The fill palette, in the order it is offered. */
export const FILL_TONES = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'] as const;
export type FillTone = (typeof FILL_TONES)[number];

/** What picking each palette color stores. */
export const FILL_TONE_STORED: Readonly<Record<FillTone, FillColor>> = {
  gray: 'white',
  red: FILL_COLOR_ALIASES.red as FillColor,
  orange: 'peach',
  yellow: 'yellow',
  green: 'green',
  teal: FILL_COLOR_ALIASES.teal as FillColor,
  blue: 'blue',
  purple: 'purple',
  pink: 'pink',
};

/** The palette color a stored fill is, by its lower-case name or hex. */
const TONE_BY_STORED: Readonly<Record<string, FillTone>> = Object.fromEntries([
  ...FILL_TONES.map((tone) => [String(FILL_TONE_STORED[tone]).toLowerCase(), tone] as const),
  ['red', 'red'],
  ['teal', 'teal'],
]);

/** How a note draws each palette color. */
export const NOTE_TONE_FILLS: Readonly<Record<FillTone, string>> = {
  gray: '#c2c2c2',
  red: '#f49090',
  orange: '#f6b293',
  yellow: '#f9e56f',
  green: '#90da8e',
  teal: '#77ddc7',
  blue: '#9dc8f7',
  purple: '#c6bdfa',
  pink: '#f7abc9',
};

/** How a shape draws each palette color. */
export const SHAPE_TONE_FILLS: Readonly<Record<FillTone, string>> = {
  gray: '#c2c2c2',
  red: '#eb6263',
  orange: '#f18a59',
  yellow: '#f5d515',
  green: '#53c556',
  teal: '#2bc6a5',
  blue: '#6aabf1',
  purple: '#a89af0',
  pink: '#ee7fac',
};

/** How a table header or cell draws each palette color, per scheme. */
export const TABLE_TONE_FILLS: Readonly<Record<ColorScheme, Readonly<Record<FillTone, string>>>> = {
  light: {
    gray: '#e0e0e0',
    red: '#f9bebe',
    orange: '#f7d9ca',
    yellow: '#f9dca4',
    green: '#caecc8',
    teal: '#bfeee5',
    blue: '#cce3fd',
    purple: '#e4deff',
    pink: '#fbd6e5',
  },
  dark: {
    gray: '#2c2c2c',
    red: '#761a1c',
    orange: '#4f1c06',
    yellow: '#442800',
    green: '#123b13',
    teal: '#023632',
    blue: '#063167',
    purple: '#2e1d6b',
    pink: '#51102c',
  },
};

/** Paper, grid and default ink of each scheme. */
export const BOARD_THEME_COLORS: Readonly<Record<ColorScheme, { paper: string; grid: string; ink: string; labelPill: string }>> = {
  light: { paper: '#FFFFFF', grid: 'rgba(0,0,0,0.02)', ink: '#0B0B0B', labelPill: '#FFFFFF' },
  dark: { paper: '#191919', grid: 'rgba(255,255,255,0.035)', ink: DARK_THEME_INK, labelPill: '#191919' },
};

/** Dot-grid spacing, board units. */
export const GRID_SPACING = 24;

/** Older stored hexes that read as named fills. */
const LEGACY_BLOCK_COLOR_HEXES: Readonly<Record<string, NoteColor>> = {
  '#fdfdfb': 'white',
  '#fcfcfc': 'white',
  '#e0e0e0': 'white',
  '#f4e187': 'yellow',
  '#fad7b8': 'peach',
  '#f9cfe0': 'pink',
  '#cdebd2': 'green',
  '#bfdff6': 'blue',
  '#dcd3f4': 'purple',
};

const SECTION_TITLE_INK = '#6B6B6B';
/** The ground a section's outline must show against, before the section's own tint goes on it. */
const SECTION_LINE_GROUND: Readonly<Record<ColorScheme, string>> = { light: '#F9E7E9', dark: '#2C2A1B' };
/** Section outline width. */
export const SECTION_LINE_WIDTH = 1.25;
/** Section tint alpha: white sections (`plain`) and colored ones (`hue`). */
export const SECTION_FILL_ALPHA: Readonly<Record<ColorScheme, { plain: number; hue: number }>> = {
  light: { plain: 0.025, hue: 0.1 },
  dark: { plain: 0.02, hue: 0.04 },
};
/** How much of the text color mixes into a shape's edge. */
export const SHAPE_OUTLINE_MIX = 0.16;
/** Dark text on light fills. */
export const DARK_CONTRAST_TEXT = '#191919';
/** Light text on dark fills. */
export const LIGHT_CONTRAST_TEXT = '#EFEFEF';
const LIGHT_CHIP_COLOR = '#F2F2F2';
const DARK_CHIP_COLOR = '#121212';

/* -------------------------------------------------------------------------- */
/* Contrast                                                                   */
/* -------------------------------------------------------------------------- */

/** An RGBA color with channels in 0–1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const CSS_HEX_PATTERN = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CSS_RGB_PATTERN = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)(%?)[\s,]+([\d.]+)(%?)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i;

const clampChannel = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

/** Parses `#rgb[a]`, `#rrggbb[aa]` or `rgb[a](…)`. */
export function parseRgbaColor(cssColor: string): Rgba | undefined {
  const normalized = cssColor.trim();
  const hexDigits = CSS_HEX_PATTERN.exec(normalized)?.[1];
  if (hexDigits !== undefined) {
    const full = hexDigits.length <= 4 ? hexDigits.replace(/[0-9a-f]/gi, (digit) => digit + digit) : hexDigits;
    const channel = (index: number): number => parseInt(full.slice(index * 2, index * 2 + 2), 16) / 255;
    return { r: channel(0), g: channel(1), b: channel(2), a: full.length === 8 ? channel(3) : 1 };
  }
  const match = CSS_RGB_PATTERN.exec(normalized);
  if (match === null) return undefined;
  const channel = (value: string | undefined, unit: string | undefined): number => clampChannel(Number(value) / (unit === '%' ? 100 : 255));
  const [r, g, b] = [channel(match[1], match[2]), channel(match[3], match[4]), channel(match[5], match[6])];
  const a = match[7] === undefined ? 1 : clampChannel(Number(match[7]) / (match[8] === '%' ? 100 : 1));
  return [r, g, b, a].every(Number.isFinite) ? { r, g, b, a } : undefined;
}

function relativeLuminance(color: Rgba): number {
  const linear = (value: number): number => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

function compositeOver(foreground: Rgba, background: Rgba): Rgba {
  const blend = (fg: number, bg: number): number => foreground.a * fg + (1 - foreground.a) * bg;
  return { r: blend(foreground.r, background.r), g: blend(foreground.g, background.g), b: blend(foreground.b, background.b), a: 1 };
}

/** WCAG contrast ratio of a (possibly translucent) foreground over a background. */
export function contrastRatio(foreground: Rgba, background: Rgba): number {
  const fg = relativeLuminance(compositeOver(foreground, background));
  const bg = relativeLuminance(background);
  return fg > bg ? (fg + 0.05) / (bg + 0.05) : (bg + 0.05) / (fg + 0.05);
}

/** Whichever of `a` and `b` contrasts more with `background` (`b` on ties or bad input). */
export function strongerContrastColor(background: string | Rgba, a: string, b: string): string {
  const bg = typeof background === 'string' ? parseRgbaColor(background) : background;
  const [first, second] = [parseRgbaColor(a), parseRgbaColor(b)];
  if (bg === undefined || first === undefined || second === undefined) return b;
  const opaque = { ...bg, a: 1 };
  return contrastRatio(first, opaque) > contrastRatio(second, opaque) ? a : b;
}

/** The contrast each use of a color needs: body text, large text, and lines and marks. */
export const CONTRAST_NEEDS = { text: 4.5, largeText: 3, graphic: 3 } as const;
export type ContrastUse = keyof typeof CONTRAST_NEEDS;

/** A color in OKLab: lightness, then the two opponent axes. */
interface Oklab {
  l: number;
  a: number;
  b: number;
}

const srgbToLinear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (value: number): number => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

type Triple = readonly [number, number, number];
type Matrix = readonly [Triple, Triple, Triple];

/** The OKLab transform's four steps: linear sRGB to cone response, cube-rooted cones to Lab, and back. */
const OKLAB_STEPS: Readonly<Record<'toCones' | 'toLab' | 'fromLab' | 'fromCones', Matrix>> = {
  toCones: [
    [0.4122214708, 0.5363325363, 0.0514459929],
    [0.2119034982, 0.6806995451, 0.1073969566],
    [0.0883024619, 0.2817188376, 0.6299787005],
  ],
  toLab: [
    [0.2104542553, 0.793617785, -0.0040720468],
    [1.9779984951, -2.428592205, 0.4505937099],
    [0.0259040371, 0.7827717662, -0.808675766],
  ],
  fromLab: [
    [1, 0.3963377774, 0.2158037573],
    [1, -0.1055613458, -0.0638541728],
    [1, -0.0894841775, -1.291485548],
  ],
  fromCones: [
    [4.0767416621, -3.3077115913, 0.2309699292],
    [-1.2684380046, 2.6097574011, -0.3413193965],
    [-0.0041960863, -0.7034186147, 1.707614701],
  ],
};

const applyMatrix = (matrix: Matrix, vector: Triple): [number, number, number] =>
  matrix.map(([x, y, z]) => x * vector[0] + y * vector[1] + z * vector[2]) as [number, number, number];

function rgbaToOklab({ r, g, b }: Rgba): Oklab {
  const cones = applyMatrix(OKLAB_STEPS.toCones, [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)]).map(Math.cbrt) as [number, number, number];
  const [l, a, bAxis] = applyMatrix(OKLAB_STEPS.toLab, cones);
  return { l, a, b: bAxis };
}

/** Linear-light sRGB of an OKLab color, not clipped. */
function oklabToLinear({ l, a, b }: Oklab): [number, number, number] {
  const cones = applyMatrix(OKLAB_STEPS.fromLab, [l, a, b]).map((value) => value ** 3) as [number, number, number];
  return applyMatrix(OKLAB_STEPS.fromCones, cones);
}

const fitsSrgb = (linear: readonly number[]): boolean => linear.every((value) => value >= -1e-6 && value <= 1 + 1e-6);

/** The color at lightness `l` with the hue of `from`, its chroma lowered as far as sRGB needs; channels on the 8-bit grid. */
function shadeAtLightness(from: Oklab, l: number, alpha: number): Rgba {
  let [low, high] = [0, 1];
  if (!fitsSrgb(oklabToLinear({ l, a: from.a, b: from.b }))) {
    for (let step = 0; step < 20; step++) {
      const middle = (low + high) / 2;
      if (fitsSrgb(oklabToLinear({ l, a: from.a * middle, b: from.b * middle }))) low = middle;
      else high = middle;
    }
    high = low;
  }
  const grid = (value: number): number => Math.round(clampChannel(value) * 255) / 255;
  const [r, g, b] = oklabToLinear({ l, a: from.a * high, b: from.b * high }).map((value) => grid(linearToSrgb(clampChannel(value)))) as [number, number, number];
  return { r, g, b, a: grid(alpha) };
}

function rgbaToHex({ r, g, b, a }: Rgba): string {
  const pair = (value: number): string => Math.round(clampChannel(value) * 255).toString(16).padStart(2, '0');
  return `#${pair(r)}${pair(g)}${pair(b)}${a < 1 ? pair(a) : ''}`;
}

const readableCache = new Map<string, string>();
const READABLE_CACHE_LIMIT = 5000;

/**
 * `color` when it already has the contrast `use` needs on every ground;
 * otherwise the nearest lighter or darker shade of it (same hue, chroma
 * lowered only to fit sRGB) that has it: the smaller change of lightness
 * wins, the higher contrast on a tie. `color` itself when no shade has it.
 */
export function readableColor(color: string, use: ContrastUse, grounds: readonly string[]): string {
  const key = `${color}|${use}|${grounds.join('|')}`;
  const known = readableCache.get(key);
  if (known !== undefined) return known;
  const found = findReadableShade(color, CONTRAST_NEEDS[use], grounds) ?? color;
  if (readableCache.size >= READABLE_CACHE_LIMIT) readableCache.clear();
  readableCache.set(key, found);
  return found;
}

function findReadableShade(color: string, need: number, grounds: readonly string[]): string | undefined {
  const start = parseRgbaColor(color);
  const backs = grounds.map(parseRgbaColor).filter((ground): ground is Rgba => ground !== undefined).map((ground) => ({ ...ground, a: 1 }));
  if (start === undefined || backs.length === 0) return undefined;
  const worst = (shade: Rgba): number => Math.min(...backs.map((ground) => contrastRatio(shade, ground)));
  if (worst(start) >= need - 1e-9) return undefined;
  const lab = rgbaToOklab(start);
  const passes = (l: number): boolean => worst(shadeAtLightness(lab, l, start.a)) >= need - 1e-9;
  const toward = (end: number): { shade: Rgba; moved: number } | undefined => {
    const step = (end - lab.l) / 256;
    if (step === 0) return undefined;
    let [failing, passing] = [lab.l, Number.NaN];
    for (let index = 1; index <= 256; index++) {
      const l = index === 256 ? end : lab.l + step * index;
      if (passes(l)) {
        passing = l;
        break;
      }
      failing = l;
    }
    if (Number.isNaN(passing)) return undefined;
    for (let round = 0; round < 14; round++) {
      const middle = (failing + passing) / 2;
      if (passes(middle)) passing = middle;
      else failing = middle;
    }
    return { shade: shadeAtLightness(lab, passing, start.a), moved: Math.abs(passing - lab.l) };
  };
  const [lighter, darker] = [toward(1), toward(0)];
  const pick =
    lighter === undefined || darker === undefined
      ? (lighter ?? darker)
      : Math.abs(lighter.moved - darker.moved) > 0.001
        ? lighter.moved < darker.moved
          ? lighter
          : darker
        : worst(lighter.shade) >= worst(darker.shade)
          ? lighter
          : darker;
  return pick === undefined ? undefined : rgbaToHex(pick.shade);
}

/* -------------------------------------------------------------------------- */
/* Names to paint                                                             */
/* -------------------------------------------------------------------------- */

/** Mixes two hex colors (`amount` 0 = `from`, 1 = `to`). */
export function mixHexColors(from: string, to: string, amount: number): string {
  const [a, b] = [parseInt(from.slice(1), 16), parseInt(to.slice(1), 16)];
  const channel = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * amount);
  return `#${(0x1000000 | (channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).slice(1)}`;
}

/** A hex color as `rgba(…)` with `alpha` (transparent for anything else). */
export function hexToRgba(hex: string, alpha: number): string {
  if (!HEX_COLOR_PATTERN.test(hex)) return 'transparent';
  const rgb = parseInt(hex.slice(1), 16);
  return `rgba(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255},${alpha})`;
}

function lightenTowardDarkInk(color: string, amount = 0.55): string {
  return HEX_COLOR_PATTERN.test(color) ? mixHexColors(color, DARK_THEME_INK, amount) : DARK_THEME_INK;
}

/** The palette name of a color (its hex matched case-insensitively), or the color itself. */
export function paletteColorName(color: string, palette: Readonly<Record<string, string>>): string {
  const lower = color.toLowerCase();
  for (const name in palette) if (palette[name]?.toLowerCase() === lower) return name;
  return (palette === BLOCK_COLORS ? LEGACY_BLOCK_COLOR_HEXES[lower] : undefined) ?? color;
}

/** An ink's light-theme hex. */
export function inkColorHex(color: InkColor | string): string {
  return INK_COLORS[color as InkColorName] ?? color;
}

/** A fill's light-theme hex. */
export function blockColorHex(color: FillColor | string): string {
  return BLOCK_COLORS[paletteColorName(color, BLOCK_COLORS) as NoteColor] ?? color;
}

/** The palette color a stored fill is (`undefined` for a color of one's own). */
export function fillTone(color: string): FillTone | undefined {
  return TONE_BY_STORED[paletteColorName(color, BLOCK_COLORS).toLowerCase()];
}

/** How a note draws a fill. */
export function noteFillColor(color: FillColor | string): string {
  const tone = fillTone(color);
  return tone !== undefined ? NOTE_TONE_FILLS[tone] : blockColorHex(color);
}

/** How a table header or cell of a palette color draws on a scheme (`undefined` for a color of one's own). */
export function tableToneFill(color: string, scheme: ColorScheme): string | undefined {
  const tone = fillTone(color);
  return tone === undefined ? undefined : TABLE_TONE_FILLS[scheme][tone];
}

/** An ink on a dark board. */
export function darkInkColor(color: string): string {
  return DARK_INK_COLORS[paletteColorName(color, INK_COLORS) as InkColorName] ?? lightenTowardDarkInk(color);
}

/** A fill as a dark board draws colored outlines and section tints. */
export function darkModeBlockColor(color: string): string {
  const tone = fillTone(color);
  return SHAPE_FILL_COLORS[paletteColorName(color, BLOCK_COLORS) as NoteColor] ?? (tone === 'red' || tone === 'teal' ? SHAPE_TONE_FILLS[tone] : lightenTowardDarkInk(color, 0.35));
}

/** An ink for a scheme. */
export function themedInkColor(color: string, scheme: ColorScheme): string {
  return scheme === 'dark' ? darkInkColor(color) : inkColorHex(color);
}

/** The scheme's default ink. */
export function boardInkColor(scheme: ColorScheme): string {
  return BOARD_THEME_COLORS[scheme].ink;
}

/** Dark or light text, whichever reads better on a fill. */
export function contrastTextColorOn(fill: string): string {
  const hex = noteFillColor(fill);
  if (!HEX_COLOR_PATTERN.test(hex)) return DARK_CONTRAST_TEXT;
  return strongerContrastColor(hex, LIGHT_CONTRAST_TEXT, DARK_CONTRAST_TEXT);
}

/** An ink drawn on a fill: the plain ink switches to the readable text color. */
export function inkColorOnFill(color: string, fill: string | undefined, scheme: ColorScheme): string {
  if (fill === undefined) return themedInkColor(color, scheme);
  return strongerContrastColor(fill, paletteColorName(color, INK_COLORS) === 'ink' ? contrastTextColorOn(fill) : inkColorHex(color), themedInkColor(color, scheme));
}

/** A shape fill for a fill color. */
export function shapeFillForColor(color: string): string {
  const tone = fillTone(color);
  return tone !== undefined ? SHAPE_TONE_FILLS[tone] : color;
}

/** A shape's fill. */
export function shapeFillColor(shape: Pick<ShapeElement, 'color'>): string {
  return shapeFillForColor(shape.color);
}

/** A shape's fill paint (`none` when hollow). */
export function shapeFillPaint(shape: Pick<ShapeElement, 'color' | 'hollow'>): string {
  return shape.hollow === true ? 'none' : shapeFillColor(shape);
}

/** A shape's text color. */
export function shapeTextColor(shape: Pick<ShapeElement, 'color' | 'hollow' | 'ink'>, scheme: ColorScheme): string {
  if (shape.hollow === true) return shape.ink !== undefined ? themedInkColor(shape.ink, scheme) : boardInkColor(scheme);
  return shape.ink !== undefined ? inkColorHex(shape.ink) : contrastTextColorOn(shapeFillColor(shape));
}

/** A shape's outline paint: none, its exact color (`solid`), or themed. */
export function shapeStrokePaint(shape: Pick<ShapeElement, 'stroke' | 'solid'>, scheme: ColorScheme): string {
  return shape.stroke === undefined ? 'none' : shape.solid === true ? inkColorHex(shape.stroke) : themedInkColor(shape.stroke, scheme);
}

/** The subtle edge of a filled shape. */
export function shapeOutlineColor(shape: Pick<ShapeElement, 'color'>): string {
  const fill = shapeFillColor(shape);
  return mixHexColors(fill, contrastTextColorOn(fill), SHAPE_OUTLINE_MIX);
}

/** An inner-edge overlay that suits the fill. */
export function shapeEdgeOverlay(fill: string): string {
  return contrastTextColorOn(fill) === DARK_CONTRAST_TEXT ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.08)';
}

/**
 * A section's outline: its color (on a dark board, its dark color
 * 40% over the paper), made to show as a line against its own tint.
 */
export function sectionLineColor(color: string, scheme: ColorScheme): string {
  const drawn = noteFillColor(color);
  const base = scheme === 'dark' ? darkModeBlockColor(color) : HEX_COLOR_PATTERN.test(drawn) ? drawn : BLOCK_COLORS.white;
  const line = scheme === 'dark' ? mixHexColors(BOARD_THEME_COLORS.dark.paper, base, 0.4) : base;
  return readableColor(line, 'graphic', [mixHexColors(SECTION_LINE_GROUND[scheme], base, SECTION_FILL_ALPHA[scheme].hue)]);
}

/** A section title's color. */
export function sectionInkColor(color: string, scheme: ColorScheme): string {
  return scheme === 'dark' ? darkModeBlockColor(color) : SECTION_TITLE_INK;
}

/** True when two fills are the same color. */
export function isSameBlockColor(a: string, b: string): boolean {
  return blockColorHex(a).toLowerCase() === blockColorHex(b).toLowerCase();
}

/** A section's tint. */
export function sectionFillColor(color: string, scheme: ColorScheme): string {
  const white = isSameBlockColor(color, 'white');
  return hexToRgba(scheme === 'dark' ? darkModeBlockColor(color) : white ? '#878787' : noteFillColor(color), SECTION_FILL_ALPHA[scheme][white ? 'plain' : 'hue']);
}

/** A section's opaque tint for image export. */
export function exportSectionColor(color: string): string {
  return isSameBlockColor(color, 'white') ? mixHexColors('#FFFFFF', '#878787', 0.1) : mixHexColors('#FFFFFF', noteFillColor(color), 0.25);
}

/** The fill all elements share, if they share one. */
export function sharedElementColor(elements: readonly { color?: string }[]): string | undefined {
  const first = elements[0]?.color;
  if (first === undefined) return undefined;
  return elements.every((element) => element.color !== undefined && isSameBlockColor(element.color, first)) ? first : undefined;
}

/** A small chip's background that reads on a fill. */
export function chipColorOn(fill: string): string {
  return contrastTextColorOn(fill) === DARK_CONTRAST_TEXT ? LIGHT_CHIP_COLOR : DARK_CHIP_COLOR;
}

/** The default chip background of a scheme. */
export function defaultChipColor(scheme: ColorScheme): string {
  return scheme === 'dark' ? DARK_CHIP_COLOR : LIGHT_CHIP_COLOR;
}

/** "word" → "Word". */
export function capitalizeFirstLetter(text: string): string {
  return text === '' ? text : text[0]!.toUpperCase() + text.slice(1);
}

/**
 * The selection bar ("Selection actions"): a floating bar of commands for
 * the selected items, placed above the selection (below it when there is
 * no room above) from core geometry and the camera. It hides while a drag,
 * a marquee or a crop is under way, and when any selected kind has no bar
 * (per `selectionChromeFor`). A viewer who cannot edit gets it only for a
 * video (to play it).
 *
 * One note, shape or text (selected, or being typed into), or a table cell
 * being typed into, gets the text bar, groups split by dividers:
 *
 *   [kind] | size, (text color), bold, italic, link | bullets, alignment |
 *   fill, (cell color), border, lock | open link, (delete), More actions
 *
 * (kind for shapes and texts only, text color for texts only, cell color
 * and heat maps for a table cell; while typing there is no lock, and the
 * format buttons of `FormatBar.tsx` act on the typed selection rather than
 * the whole text). Anything else gets:
 *
 *   [video] | [kind] | size, text color, alignment |
 *   fill, arrow start, border / line / ink, arrow end, crop, picture link,
 *   align items, lock | open link, (delete), More actions
 *
 * each control only when every selected item takes it (arrows aside).
 * Delete is on the bar for touch only; layer order, group, tidy up,
 * delete, copy and the rest are in More actions (the context menu).
 * Locked items in a mixed selection are left out (they cannot change);
 * an all-locked selection keeps its controls, which then refuse.
 *
 * Every edit runs through the commands in `services/actions.ts`, so the
 * bar, the keyboard and the context menu refuse and announce alike.
 */

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignLeft, AlignCenter, AlignRight, AlignStartHorizontal, AlignStartVertical, Accessibility, ArrowUpRight, Bold, Check, CircleDot, Crop, Ellipsis, Italic, Link2, LocateFixed, Lock, Minus, MoveLeft, MoveRight, Shapes, Trash2, Type } from 'lucide-react';
import { forwardRef, isValidElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { FoldDivider, FoldGroup, FoldToolbar } from '@openartifactsai/editor-kit/react';
import {
  FILL_TONE_STORED,
  FILL_TONES,
  DEFAULT_TEXT_STYLE,
  SHAPE_KIND_LABELS,
  TEXT_SIZE_PIXEL_RANGE,
  TEXT_SIZES,
  TEXT_SIZE_STYLES,
  alignmentUnits,
  arrowBoundsBox,
  ARROW_LINE_STYLES,
  arrowHeads,
  arrowLineStyle,
  fillTone,
  noteFillColor,
  normalizeBoardTextSize,
  textStyleForSize,
  capitalizeFirstLetter,
  elementBoundsWithTitle,
  imageAltText,
  isSvgBase64DataUrl,
  isElementLocked,
  MAX_ALT_CHARS,
  selectionChromeFor,
  shapeFillForColor,
  showsTextPlaceholder,
  tableCellFill,
  tableFillPaint,
  themedInkColor,
  inkPalette,
  inkSwatchName,
  toneInkFor,
  unionBounds,
  withoutLockedIds,
  withoutLockedIdsUnlessAll,
  type ArrowHeadKind,
  type ArrowLineStyle,
  type BoardElement,
  type BoardInk,
  type BoardTextSize,
  type Box,
  type ColorScheme,
  type DrawingStyle,
  type ElementId,
  type ElementMeasures,
  type ElementsById,
  type FillColor,
  type ImageElement,
  type InkColor,
  type TableAxis,
  type TableElement,
  type TextBackdrop,
  type TextElement,
  type TextAlign,
} from '@openartifactsai/whiteboard-core';
import { ScrubNumberField } from '@openartifactsai/ui';
import { isComposingKey } from '@openartifactsai/ui/keys';
import { surfaceRef } from '../canvas/BoardSurface.tsx';
import { linkDisplayUrl } from '../elements/links.ts';
import { copyElementLink, openLink } from '../services/link-card.ts';
import { COPY_LINK_LABELS } from '../lib/link-place.ts';
import { PICTURE_LINK_KEY_EVENT } from '../services/keyboard.ts';
import { isRichTextItem, markAcrossState, markSomewhere, type RichTextItem, type TextMark } from '../elements/mark-across.ts';
import { tableCellItems, toggleSelectedItemsMark, toggleTableMark } from '../services/text-marks.ts';
import { boardToScreen } from '../lib/camera.ts';
import { colorName } from '../lib/color-names.ts';
import { tableHeadColors, textInkColor } from '../export/look.ts';
import { useElementView } from '../elements/view-state.ts';
import { TABLE_HEAT_LABELS, heatColorFor, heatRampGradient, heatRefusal, takesRowHeat } from '../lib/table-heat.ts';
import { ALIGN_SHORTCUT_LETTERS, BASIC_SHAPE_KINDS, MORE_SHAPE_KINDS, isApplePlatform, type AlignEdge } from '../lib/tools.ts';
import { blockKindOf, isKindChangeable, type BlockKind } from '../selection/kind-change.ts';
import { useContextMenu } from '../selection/menu-store.ts';
import { useInteraction } from '../selection/store.ts';
import {
  alignSelectionTo,
  boardElements,
  canEditBoard,
  deleteSelection,
  ensureEditable,
  patchElements,
  selectedIds,
  setArrowLineStyle,
  setArrowHead,
  setBlockKind,
  setFillColor,
  setImageAlt,
  imageLinkOf,
  NOT_A_LINK_MESSAGE,
  setImageLink,
  setShapeBorder,
  setShapeFill,
  setTableHeader,
  setTextAlign,
  setTextSize,
  toggleLockSelection,
} from '../services/actions.ts';
import { ALIGN_ACTION_LABELS, ALT_TEXT_MESSAGES, LOCKED_MESSAGE, TEXT_ALIGN_LABELS, announce, colorUpdatedMessage, refuse } from '../services/announce.ts';
import { pickTableHeatColor, setTableCellFill, toggleTableLineHeat } from '../services/table-edits.ts';
import { useBoard } from '../state/board.ts';
import { useAltTextField } from '../state/alt-text.ts';
import { useCamera } from '../state/camera.ts';
import { useMeasures } from '../state/measures.ts';
import { useSelection } from '../state/selection.ts';
import { openCropFields } from '../services/size-fields.ts';
import { useTableHeat } from '../state/table-heat.ts';
import { useColorScheme } from '../state/theme.ts';
import { effectiveTool, useTool } from '../state/tool.ts';
import { ChromeButton, ChromeMenu, ChromeMenuItem, ChromePopover, SwatchRow, Tip, TipGroup, ToolButton, type ChromeButtonProps, type ChromeSide, type Swatch } from './chrome.tsx';
import { layeredDrawing, usePickedLayer } from '../services/drawing-layers.ts';
import { LayerToolbar, LayersMenuButton } from './LayerBar.tsx';
import { screenScene, usePickedScreenPart } from '../services/screen-parts.ts';
import { ScreenLayersMenuButton, ScreenPartToolbar } from './ScreenPartBar.tsx';
import { StyleMenuButton } from './StyleMenu.tsx';
import { isUnreadableDrawing } from '../export/drawn-svg.ts';
import { sharedDrawingStyle, styleMenuDrawings } from '../lib/style-menu.ts';
import { FormatBar } from './FormatBar.tsx';
import { useCoarsePointer } from './hooks.ts';
import { ShapeKindIcon } from './icons.tsx';
import { LineMarksControl } from './LineMarks.tsx';
import { linkAction, selectionLinks } from './selection-links.ts';
import { VideoControls } from './VideoControls.tsx';
import { replaceImageFile } from '../services/files.ts';
import { REPLACE_MEDIA_MESSAGES, VIDEO_FILE_ACCEPT } from '../lib/media.ts';

/* ------------------------------------------------------------------------ */
/* Placement                                                                */
/* ------------------------------------------------------------------------ */

/**
 * The bar's height and its gap to the selection, screen pixels; a finger gets more air.
 * gap clears the side dot above the selection (12px out) and the turn zones' reach.
 */
export const SELECTION_BAR_METRICS = {
  fine: { height: 48, air: 24 },
  coarse: { height: 48, air: 32 },
} as const;

/** Room kept between the bar and the viewport edges, screen pixels. */
const EDGE_PX = 8;

/** Where the bar goes: its center x and top y in surface pixels, and whether it sits below the selection. */
export interface SelectionBarPlacement {
  x: number;
  y: number;
  below: boolean;
}

/** `value` held inside `[min, max]` (the middle when the range is empty). */
function clampBetween(value: number, min: number, max: number): number {
  if (max < min) return (min + max) / 2;
  return Math.min(Math.max(value, min), max);
}

/**
 * Places the bar for a selection whose box on screen is `selection`
 * (surface pixels): centered above it, or below it when the top is too
 * close to the viewport edge; kept inside the viewport, but never so far
 * that it leaves the selection's side (it follows the selection off screen).
 */
export function placeSelectionBar(
  selection: Box,
  bar: { width: number; height: number },
  view: { width: number; height: number },
  air: number,
): SelectionBarPlacement {
  const half = bar.width / 2;
  const left = selection.x;
  const right = selection.x + selection.w;
  let x = clampBetween(left + selection.w / 2, EDGE_PX + half, view.width - EDGE_PX - half);
  x = clampBetween(x, left - half, right + half);
  const aboveTop = selection.y - bar.height - air;
  const belowTop = selection.y + selection.h + air;
  const below = Math.round(aboveTop) < EDGE_PX;
  let y = clampBetween(below ? belowTop : aboveTop, EDGE_PX, view.height - bar.height - EDGE_PX);
  y = clampBetween(y, aboveTop, belowTop);
  return { x, y, below };
}

/** The selection's box on the board: every item's rotated bounds, a section's title band and an arrow's route. */
function selectionBounds(selected: readonly BoardElement[], byId: ElementsById, measures: ElementMeasures, zoom: number): Box | undefined {
  const boxes = selected.flatMap((element) => {
    const box = element.type === 'arrow' ? arrowBoundsBox(element, byId, measures) : elementBoundsWithTitle(element, measures, 'editor', zoom);
    return box ? [box] : [];
  });
  return unionBounds(boxes);
}


/* ------------------------------------------------------------------------ */
/* What the selection offers                                                */
/* ------------------------------------------------------------------------ */

/** The swatch name of "none" (no fill, no header row). */
const NONE = 'none';
/** A checkerboard: no paint. */
const NONE_PAINT: CSSProperties = {
  backgroundImage: 'conic-gradient(#d4d4d8 25%, #fff 0 50%, #d4d4d8 0 75%, #fff 0)',
  backgroundSize: '8px 8px',
};
/** A slashed circle: the "none" swatch in a row. */
const NONE_SWATCH = 'linear-gradient(135deg, transparent 45%, #e5484d 45%, #e5484d 55%, transparent 55%)';

/** The one value every entry shares, else `undefined`. */
function sameValue<T>(values: readonly T[]): T | undefined {
  const first = values[0];
  return values.every((value) => value === first) ? first : undefined;
}

/** The text size an item stores (a table shows its default); `undefined` when unset. */
function storedTextSize(element: BoardElement): BoardTextSize | undefined {
  switch (element.type) {
    case 'note':
    case 'shape':
    case 'text':
      return element.size;
    case 'table':
      return element.size ?? 'body';
    default:
      return undefined;
  }
}

/** The text alignment an element shows (its default when unset). */
function textAlignOf(element: BoardElement): TextAlign | undefined {
  switch (element.type) {
    case 'shape':
      return element.textAlign ?? 'center';
    case 'note':
    case 'text':
    case 'table':
      return element.textAlign ?? 'left';
    default:
      return undefined;
  }
}

/** The fill color of a fillable item. */
function fillColorOf(element: BoardElement): string | undefined {
  return element.type === 'note' || element.type === 'container' || element.type === 'shape' || element.type === 'table' ? element.color : undefined;
}

/** The line color shared by drawings, arrows and outlined shapes (shapes without an outline do not count). */
function commonLineColor(elements: readonly BoardElement[]): string | undefined {
  let common: string | undefined;
  for (const element of elements) {
    const color = element.type === 'shape' ? element.stroke : element.type === 'stroke' || element.type === 'arrow' ? element.color : undefined;
    if (color === undefined) continue;
    if (common === undefined) common = color;
    else if (common !== color) return undefined;
  }
  return common;
}

/** What a line control works on: shape borders (arrows too), arrow lines, or drawing ink. */
type StrokeKind = 'border' | 'line' | 'ink';

/** A line style in the line popovers: a missing border, or an arrow's line style. */
type LineStyle = 'none' | ArrowLineStyle;

/** A line control: its kind, the line style shared (`none`, `solid`, `dashed`, `flowing`) and the color. */
interface StrokeModel {
  kind: StrokeKind;
  style: LineStyle | undefined;
  color: string | undefined;
}

/** What the bar shows for a selection. */
interface BarModel {
  editable: boolean;
  /** Every item it works on is locked. */
  allLocked: boolean;
  /** The one note, shape or text selected: the text bar works on all of its text. */
  textItem: RichTextItem | undefined;
  kind: { current: BlockKind | undefined } | undefined;
  /** Text size and alignment (shown together). */
  text: {
    size: BoardTextSize | undefined;
    /** The font size every item shows, px (`undefined`: mixed). */
    px: number | undefined;
    chip: string;
    align: TextAlign | undefined;
  } | undefined;
  /** The free texts the text color works on, and the color they share. */
  textColor: { current: string | undefined; texts: readonly TextElement[] } | undefined;
  fill:
    | {
        label: string;
        /** The color every item shows (none when mixed, hollow or without header). */
        current: string | undefined;
        /** How the swatches are painted. */
        look: FillLook;
        none: { kind: 'shape' | 'table'; on: boolean } | undefined;
      }
    | undefined;
  stroke: StrokeModel | undefined;
  arrowEnds: { start: ArrowHeadKind | undefined; end: ArrowHeadKind | undefined } | undefined;
  /** The one selected picture or video (to crop and link). */
  image: ImageElement | undefined;
  /** The agent's drawings the Style menu restyles, with their shared style. */
  drawings: { list: ImageElement[]; style: DrawingStyle | undefined } | undefined;
  /** The one selected video (for anyone, locked or not). */
  video: ElementId | undefined;
  /** The web links the selection offers (one opens from the bar). */
  links: readonly string[];
  alignable: boolean;
}

/** Works out the bar for the selected items. */
function barModel(all: readonly BoardElement[], elements: readonly BoardElement[], measures: ElementMeasures): BarModel {
  const editable = canEditBoard();
  // Locked items in a mixed selection are left out; an all-locked selection keeps them.
  const kept = withoutLockedIdsUnlessAll(elements, new Set(all.map((element) => element.id)));
  const selected = all.filter((element) => kept.has(element.id));
  const allLocked = selected.length > 0 && selected.every(isElementLocked);
  const nonArrows = selected.some((element) => element.type !== 'arrow') ? selected.filter((element) => element.type !== 'arrow') : selected;
  /** Every item (arrows aside) is one of `items`, or a text when texts may come along. */
  const styleableBy = (items: readonly BoardElement[], textsToo: boolean): boolean =>
    items.length > 0 && nonArrows.every((element) => (textsToo && element.type === 'text') || items.includes(element));

  const fillable = selected.filter((element) => element.type === 'note' || element.type === 'shape' || element.type === 'container' || element.type === 'table');
  const strokable = selected.filter((element) => element.type === 'stroke' || element.type === 'arrow' || element.type === 'shape');
  const shapes = selected.filter((element) => element.type === 'shape');
  const arrows = selected.filter((element) => element.type === 'arrow');
  const tables = selected.filter((element) => element.type === 'table');
  const texts = selected.filter((element): element is TextElement => element.type === 'text');
  const kindable = selected.filter(isKindChangeable);
  const drawings = styleMenuDrawings(selected, elements, isUnreadableDrawing);
  const richTargets = selected.filter((element) => isRichTextItem(element) || element.type === 'table');
  const only = selected.length === 1 ? selected[0] : undefined;

  const textShown = richTargets.length > 0 && nonArrows.every((element) => isRichTextItem(element) || element.type === 'table');
  const sizes = richTargets.map(storedTextSize);
  const size = sameValue(sizes);
  const px = sameValue(sizes.map((value) => (value === undefined ? DEFAULT_TEXT_STYLE.px : textStyleForSize(value).px)));
  const chip =
    typeof size === 'number'
      ? `${size.toLocaleString()}px`
      : size !== undefined
        ? TEXT_SIZE_STYLES[size].label
        : sizes.every((value) => (value ?? 'small') === 'small')
          ? TEXT_SIZE_STYLES.small.label
          : 'Mixed';

  const hollow = shapes.some((shape) => shape.type === 'shape' && shape.hollow === true);
  const allHollow = shapes.length > 0 && shapes.length === fillable.length && shapes.every((shape) => shape.type === 'shape' && shape.hollow === true);
  const onlyTables = tables.length > 0 && tables.length === fillable.length;
  const sharedFill = sameValue(fillable.map(fillColorOf));
  const fillShown = sharedFill !== undefined && !hollow && tables.every((table) => table.type === 'table' && table.head);

  const strokeKind: StrokeKind =
    shapes.length > 0 && shapes.length + arrows.length === strokable.length ? 'border' : arrows.length > 0 && arrows.length === strokable.length ? 'line' : 'ink';
  const strokeless = shapes.filter((shape) => shape.type === 'shape' && shape.stroke === undefined).length;
  const lineStyle = sameValue(arrows.map((arrow) => (arrow.type === 'arrow' ? arrowLineStyle(arrow) : 'solid')));
  const strokeStyle: StrokeModel['style'] =
    strokeKind === 'border'
      ? strokeless === shapes.length
        ? 'none'
        : strokeless === 0
          ? 'solid'
          : undefined
      : lineStyle;

  return {
    editable,
    allLocked,
    textItem: only !== undefined && isRichTextItem(only) ? only : undefined,
    kind: kindable.length > 0 && nonArrows.every(isKindChangeable) ? { current: sameValue(kindable.map(blockKindOf)) } : undefined,
    text: textShown ? { size, px, chip, align: sameValue(richTargets.map(textAlignOf)) } : undefined,
    textColor: styleableBy(texts, false) ? { current: sameValue(texts.map((text) => text.color)), texts } : undefined,
    fill: styleableBy(fillable, true)
      ? {
          label: onlyTables ? 'Header color' : 'Fill color',
          current: fillShown ? sharedFill : undefined,
          look: onlyTables ? 'table' : shapes.length + tables.length === fillable.length ? 'shape' : 'note',
          none:
            shapes.length > 0 && shapes.length === fillable.length
              ? { kind: 'shape', on: allHollow }
              : onlyTables
                ? { kind: 'table', on: tables.every((table) => table.type === 'table' && !table.head) }
                : undefined,
        }
      : undefined,
    stroke: styleableBy(strokable, strokeKind !== 'ink')
      ? { kind: strokeKind, style: strokeStyle, color: strokeKind === 'border' ? commonLineColor(shapes) : commonLineColor(strokable) }
      : undefined,
    arrowEnds:
      arrows.length > 0 && arrows.length === selected.length
        ? {
            start: sameValue(arrows.map((arrow) => (arrow.type === 'arrow' ? arrowHeads(arrow)[0] : 'none'))),
            end: sameValue(arrows.map((arrow) => (arrow.type === 'arrow' ? arrowHeads(arrow)[1] : 'none'))),
          }
        : undefined,
    image: editable && only?.type === 'image' ? only : undefined,
    drawings: editable && !allLocked && styleableBy(drawings, true) ? { list: drawings, style: sharedDrawingStyle(drawings) } : undefined,
    video: all.length === 1 && all[0]?.type === 'image' && all[0].video !== undefined ? all[0].id : undefined,
    links: selectionLinks(selected),
    alignable: all.length > 1 && alignmentUnits(elements, new Set(all.map((element) => element.id)), measures).length > 1,
  };
}

/* ------------------------------------------------------------------------ */
/* Line colors                                                              */
/* ------------------------------------------------------------------------ */

/**
 * Colors the lines of the unlocked selection: shape borders, arrows and
 * drawings (`ink` leaves shapes without a border alone; `strokeless`
 * outlines only those, in ink).
 */
function paintLines(color: InkColor, kind: StrokeKind, strokeless = false): boolean {
  if (!ensureEditable()) return false;
  const ids = withoutLockedIds(boardElements(), selectedIds());
  if (ids.size === 0) return refuse(LOCKED_MESSAGE);
  const changed = patchElements(
    ids,
    (element) => {
      switch (element.type) {
        case 'shape':
          if (strokeless ? element.stroke !== undefined : kind === 'ink' && element.stroke === undefined) return element;
          return element.stroke === color ? element : { ...element, stroke: color };
        case 'arrow':
        case 'stroke':
          return strokeless || element.color === color ? element : { ...element, color };
        default:
          return element;
      }
    },
    { label: kind === 'border' ? 'Border' : 'Ink color' },
  );
  if (changed) announce(strokeless ? 'Border solid' : colorUpdatedMessage(kind === 'border' ? 'outline' : kind));
  return changed;
}

/** Colors the text of the unlocked free texts selected (arrows alongside keep their color). */
function paintTextColor(color: InkColor): boolean {
  if (!ensureEditable()) return false;
  const ids = withoutLockedIds(boardElements(), selectedIds());
  if (ids.size === 0) return refuse(LOCKED_MESSAGE);
  const changed = patchElements(ids, (element) => (element.type === 'text' && element.color !== color ? { ...element, color } : element), { label: 'Text color' });
  if (changed) announce(colorUpdatedMessage('text'));
  return changed;
}

/* ------------------------------------------------------------------------ */
/* Labels and icons                                                         */
/* ------------------------------------------------------------------------ */

/** A shortcut as this platform writes it. */
function shortcutLabel(key: string, options: { mod?: boolean; shift?: boolean; alt?: boolean } = {}): string {
  if (isApplePlatform()) return (options.alt ? '⌥' : '') + (options.shift ? '⇧' : '') + (options.mod ? '⌘' : '') + key;
  return (options.mod ? 'Ctrl+' : '') + (options.alt ? 'Alt+' : '') + (options.shift ? 'Shift+' : '') + key;
}

/** Narrower than this, the bar leaves bold and italic for several items to the keys. */
const SEVERAL_MARKS_MIN_WIDTH = 520;

/**
 * Bold and italic for what is selected when it is not typed in: several
 * items' texts, or a table's cells; several items also get underline and
 * strikethrough. A table half marked shows them half pressed. Nothing to
 * mark: no buttons.
 */
function severalMarkButtons(selected: readonly BoardElement[], side: ChromeSide): ReactNode[] {
  const [only] = selected;
  const table = selected.length === 1 && only?.type === 'table' ? only : undefined;
  if (table === undefined && selected.length < 2) return [];
  const items: RichTextItem[] = table !== undefined ? tableCellItems(table) : selected.filter(isRichTextItem);
  const under = table === undefined ? markAcrossState(items, 'underline') : undefined;
  const line = (mark: 'underline' | 'strike', pressed: boolean) => ({ pressed, onClick: () => void toggleSelectedItemsMark(mark) });
  const lines =
    under === undefined
      ? []
      : [<LineMarksControl key="several-lines" side={side} keys="both" name="several-lines" underline={line('underline', under)} strike={line('strike', markAcrossState(items, 'strike') === true)} />];
  const marks = (['bold', 'italic'] as const satisfies readonly TextMark[]).flatMap((mark) => {
    const state = markAcrossState(items, mark);
    if (state === undefined) return [];
    const mixed = table !== undefined && state === false && markSomewhere(items, mark);
    const name = mark === 'bold' ? 'Bold' : 'Italic';
    return [
      <ToolButton
        key={`several-${mark}`}
        label={name}
        tipSide={side}
        shortcut={shortcutLabel(mark === 'bold' ? 'B' : 'I', { mod: true })}
        icon={mark === 'bold' ? <Bold aria-hidden="true" /> : <Italic aria-hidden="true" />}
        pressed={state}
        {...(mixed ? { 'aria-pressed': 'mixed' as const } : {})}
        onClick={() => (table !== undefined ? toggleTableMark(table.id, mark) : toggleSelectedItemsMark(mark))}
      />,
    ];
  });
  return [...marks, ...lines];
}

/** A block kind's name. */
function blockKindLabel(kind: BlockKind): string {
  return kind === 'text' ? 'Text' : SHAPE_KIND_LABELS[kind];
}

/** Every kind a shape or text can turn into, in tray order. */
const BLOCK_KINDS: readonly BlockKind[] = [...BASIC_SHAPE_KINDS, ...MORE_SHAPE_KINDS, 'text'];

/** Arrow end styles as named in the menu. */
const ARROW_HEAD_LABELS: Readonly<Record<ArrowHeadKind, string>> = {
  none: 'None',
  arrow: 'Arrowhead',
  circle: 'Circle',
};

/** Line styles as named in the line popovers. */
const LINE_STYLE_LABELS: Readonly<Record<LineStyle, string>> = { none: 'None', solid: 'Solid', dashed: 'Dashed', flowing: 'Flowing' };

/** Alignment edges, in the align popover's two rows. */
const ALIGN_EDGE_ROWS: readonly (readonly { edge: AlignEdge; icon: ReactNode }[])[] = [
  [
    { edge: 'left', icon: <AlignStartVertical aria-hidden="true" /> },
    { edge: 'hcenter', icon: <AlignCenterVertical aria-hidden="true" /> },
    { edge: 'right', icon: <AlignEndVertical aria-hidden="true" /> },
  ],
  [
    { edge: 'top', icon: <AlignStartHorizontal aria-hidden="true" /> },
    { edge: 'vcenter', icon: <AlignCenterHorizontal aria-hidden="true" /> },
    { edge: 'bottom', icon: <AlignEndHorizontal aria-hidden="true" /> },
  ],
];

/** Text alignment icons. */
const TEXT_ALIGN_ICONS: Readonly<Record<TextAlign, ReactNode>> = {
  left: <AlignLeft aria-hidden="true" />,
  center: <AlignCenter aria-hidden="true" />,
  right: <AlignRight aria-hidden="true" />,
};

/** Three lines of growing weight: the border and line control. */
function LineWeightIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <path d="M3.2 3H12.8" strokeWidth={1} />
      <path d="M3.2 8H12.8" strokeWidth={1.5} />
      <path d="M3.2 13H12.8" strokeWidth={2} />
    </svg>
  );
}

/** A solid, dashed, flowing or missing line, drawn like a lucide icon. */
function LineStyleIcon({ style }: { style: LineStyle }) {
  if (style === 'none') return <Minus aria-hidden="true" className="opacity-40" />;
  if (style === 'flowing') {
    // Dashes running into a chevron: dashes on the move.
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 12h13" strokeDasharray="3 4" />
        <path d="m16 8 4 4-4 4" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
      <path d="M4 12h16" strokeDasharray={style === 'dashed' ? '3 4' : undefined} />
    </svg>
  );
}

/** The icon of an arrow end style (`start` mirrors the arrowhead). */
function ArrowHeadIcon({ kind, end }: { kind: ArrowHeadKind | undefined; end: 'start' | 'end' }) {
  if (kind === 'arrow') return end === 'start' ? <MoveLeft aria-hidden="true" /> : <MoveRight aria-hidden="true" />;
  if (kind === 'circle') return <CircleDot aria-hidden="true" />;
  if (kind === 'none') return <Minus aria-hidden="true" />;
  return <Ellipsis aria-hidden="true" />;
}

/** The icon of a block kind. */
function BlockKindIcon({ kind }: { kind: BlockKind }) {
  return kind === 'text' ? <Type aria-hidden="true" /> : <ShapeKindIcon kind={kind} />;
}

/** The ink swatches around the current ink, each painted by `drawn` (themed when left out). */
function useInkSwatches(current: string | undefined, drawn?: (ink: string) => string): Swatch[] {
  const scheme = useColorScheme();
  const added = useBoard((state) => state.board.content.inks);
  return useMemo(() => inkSwatches(current, added, drawn ?? ((ink) => themedInkColor(ink, scheme))), [current, added, drawn, scheme]);
}

/** The plain ink and the nine tones, then the board's own inks; a swatch's name is the ink it stands for. */
function inkSwatches(current: string | undefined, added: readonly BoardInk[] | undefined, drawn: (ink: string) => string): Swatch[] {
  const palette = inkPalette(current);
  const shown = new Set(palette.map((entry) => entry.ink.toLowerCase()));
  return [
    ...palette.map(({ ink, tone }) => ({ name: ink, value: drawn(ink), label: tone === undefined ? DEFAULT_INK_LABEL : capitalizeFirstLetter(tone) })),
    ...(added ?? [])
      .filter((entry) => !shown.has(inkSwatchName(entry.color)))
      .map((entry) => ({ name: entry.color, value: drawn(entry.color), label: colorName(entry.color) ?? entry.color.toUpperCase() })),
  ];
}

/** The label of the plain-ink swatch. */
const DEFAULT_INK_LABEL = 'Default';

/** The swatch a stored ink picks out. */
function currentInkSwatch(stored: string | undefined): string | undefined {
  return stored === undefined ? undefined : inkSwatchName(stored);
}

/** One backdrop the texts all share (the first one's, when they sit on the same kind), else none. */
function sharedTextBackdrop(backdrops: readonly (TextBackdrop | undefined)[]): TextBackdrop | undefined {
  const [first] = backdrops;
  const alike = (backdrop: TextBackdrop | undefined): boolean =>
    backdrop === first || (backdrop !== undefined && first !== undefined && backdrop.paper === first.paper && (backdrop.paper || backdrop.color === first.color));
  return backdrops.every(alike) ? first : undefined;
}

/** How a selection draws its fills: as notes, as shapes, or as table headers. */
type FillLook = 'note' | 'shape' | 'table';

/** A fill as a selection of that look draws it. */
function drawnFill(look: FillLook, stored: FillColor, scheme: ColorScheme): string {
  return look === 'table' ? tableHeadColors({ color: stored }, scheme).fill : look === 'shape' ? shapeFillForColor(stored) : noteFillColor(stored);
}

/** The fill swatches: the palette, each painted by `drawn`; a swatch's name is what picking it stores. */
function fillSwatches(drawn: (stored: FillColor) => string): Swatch[] {
  return FILL_TONES.map((tone) => ({ name: FILL_TONE_STORED[tone], value: drawn(FILL_TONE_STORED[tone]), label: capitalizeFirstLetter(tone) }));
}

/** The swatch a stored fill picks out: the palette color it is, else itself. */
function fillSwatchName(stored: string | undefined): string | undefined {
  if (stored === undefined) return undefined;
  const tone = fillTone(stored);
  return tone !== undefined ? FILL_TONE_STORED[tone] : stored;
}

/* ------------------------------------------------------------------------ */
/* Controls                                                                 */
/* ------------------------------------------------------------------------ */

/** Props every popup control takes: the side its popup opens on (away from the selection). */
interface SideProps {
  side: ChromeSide;
}

/** A small rounded chip of a color: dashed when mixed, a checkerboard for none, an optional letter on it. */
function ColorChip({ paint, none = false, mark }: { paint: string | undefined; none?: boolean; mark?: ReactNode }) {
  const style: CSSProperties = paint !== undefined ? { background: paint } : none ? NONE_PAINT : {};
  return (
    <span
      aria-hidden="true"
      className={`inline-flex size-4 items-center justify-center rounded-[4px] border border-black/25 dark:border-white/30 ${paint === undefined && !none ? 'border-dashed' : ''}`}
      style={style}
    >
      {mark}
    </span>
  );
}

/** A color button: a chip that opens a row of swatches (an optional "None" first); a pick closes it. */
function ColorSwatchButton({
  label,
  side,
  swatches,
  current,
  paint,
  none,
  mark,
  onPick,
}: SideProps & {
  label: string;
  swatches: readonly Swatch[];
  /** The swatch name every item shares. */
  current: string | undefined;
  /** The chip's paint (`undefined`: mixed or none). */
  paint: string | undefined;
  none?: { on: boolean; onPick: () => void } | undefined;
  mark?: ReactNode;
  onPick: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = useMemo<Swatch[]>(() => (none ? [{ name: NONE, value: NONE_SWATCH, label: 'None' }, ...swatches] : [...swatches]), [none, swatches]);
  return (
    <ChromePopover
      open={open}
      onOpenChange={setOpen}
      side={side}
      label={label}
      className="p-1.5"
      trigger={<ToolButton label={label} tipSide={side} icon={<ColorChip paint={paint} none={none?.on === true} mark={mark} />} />}
    >
      <SwatchRow
        label={label}
        swatches={rows}
        current={none?.on === true ? NONE : current}
        onPick={(name) => {
          setOpen(false);
          if (name === NONE) none?.onPick();
          else onPick(name);
        }}
        size={18}
        className="max-w-[min(420px,calc(100vw-48px))] overflow-x-auto"
      />
    </ChromePopover>
  );
}

/** The kind picker: every shape outline and Text. */
function KindPicker({ current, side }: SideProps & { current: BlockKind | undefined }) {
  const label = current === undefined ? 'Mixed' : blockKindLabel(current);
  return (
    <ChromePopover
      side={side}
      label="Kind"
      className="p-1.5"
      trigger={<ToolButton label={`Kind: ${label}`} tipSide={side} icon={current === undefined ? <Shapes aria-hidden="true" /> : <BlockKindIcon kind={current} />} />}
    >
      <div role="group" aria-label="Kind" className="grid grid-cols-7 gap-0.5 max-[420px]:grid-cols-5">
        {BLOCK_KINDS.map((kind) => (
          <ToolButton
            key={kind}
            size="lg"
            label={blockKindLabel(kind)}
            tipSide={side}
            icon={<BlockKindIcon kind={kind} />}
            pressed={current === kind}
            onClick={() => setBlockKind(kind, blockKindLabel(kind))}
          />
        ))}
      </div>
    </ChromePopover>
  );
}

const SIZE_ITEM = 'button[data-size-item]';

/** An unmodified Arrow Up or Down: on the text size button it opens the panel. */
function isPlainArrowUpOrDown(event: KeyboardEvent): boolean {
  const modified = event.shiftKey || event.altKey || event.ctrlKey || event.metaKey;
  return !modified && ['ArrowUp', 'ArrowDown'].includes(event.key);
}

/** Moves focus between the named sizes of the text size panel with the arrow keys, Home and End. */
function moveBetweenSizes(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(SIZE_ITEM)];
  const at = items.indexOf(event.target as HTMLButtonElement);
  const next =
    event.key === 'ArrowDown'
      ? items[(at + 1) % items.length]
      : event.key === 'ArrowUp'
        ? items[(at - 1 + items.length) % items.length]
        : event.key === 'Home'
          ? items[0]
          : event.key === 'End'
            ? items.at(-1)
            : event.key.length === 1 && !event.shiftKey
              ? items.find((item) => item.textContent?.toLowerCase().startsWith(event.key.toLowerCase()))
              : undefined;
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
}

/** The text size panel's button: the size as text, with the control's name as its tooltip. */
const TextSizeButton = forwardRef<HTMLButtonElement, ChromeButtonProps & { tipSide: ChromeSide }>(function TextSizeButton({ tipSide, ...rest }, ref) {
  return (
    <Tip label="Text size" side={tipSide}>
      <ChromeButton ref={ref} size="xl" className="px-2" {...rest} />
    </Tip>
  );
});

/**
 * The text size panel: its button shows the size (`31px` for a pixel size);
 * each named size is set in its own size, and Custom takes a pixel size.
 */
function TextSizeMenu({ current, px, chip, side }: SideProps & { current: BoardTextSize | undefined; px: number | undefined; chip: string }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const commit = (size: BoardTextSize | undefined) => {
    if (size !== undefined && size !== current) setTextSize(size);
  };
  return (
    <ChromePopover
      open={open}
      onOpenChange={setOpen}
      side={side}
      align="center"
      label="Text size"
      className="min-w-40 p-1.5"
      initialFocus={(openedBy) =>
        openedBy !== 'keyboard' && openedBy !== ''
          ? false
          : panelRef.current?.querySelector<HTMLElement>(`${SIZE_ITEM}[aria-pressed="true"]`) ??
        panelRef.current?.querySelector<HTMLElement>(typeof current === 'number' ? 'input' : SIZE_ITEM) ??
        null
      }
      trigger={
        <TextSizeButton
          tipSide={side}
          aria-label={`Text size: ${chip}`}
          aria-haspopup="dialog"
          onKeyDown={(event) => {
            if (!open && isPlainArrowUpOrDown(event)) {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          {chip}
        </TextSizeButton>
      }
    >
      <div ref={panelRef}>
        <div role="group" aria-label="Text size" onKeyDown={moveBetweenSizes}>
          {TEXT_SIZES.map((size) => {
            const { px: sizePx, weight, label } = TEXT_SIZE_STYLES[size];
            const on = current === size;
            return (
              <button
                key={size}
                type="button"
                data-size-item=""
                aria-pressed={on}
                className="flex h-7 w-full cursor-default select-none items-center gap-2 rounded-[8px] px-2.5 text-left outline-none hover:bg-chrome-hover focus-visible:bg-chrome-hover"
                onClick={() => {
                  commit(size);
                  setOpen(false);
                }}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">{on ? <Check className="size-4 text-chrome-accent" strokeWidth={2.25} /> : null}</span>
                <span style={{ fontSize: Math.min(16, 12 * (sizePx / 14) ** 0.15), fontWeight: weight }}>{label}</span>
              </button>
            );
          })}
        </div>
        <div role="separator" className="mx-2.5 my-1 h-px bg-chrome-line" />
        <label
          className="flex items-center justify-between gap-3 pt-0.5 pb-1 ps-2.5 pe-1"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !isComposingKey(event.nativeEvent)) setOpen(false);
          }}
        >
          Custom
          <ScrubNumberField
            aria-label="Custom text size"
            unit="px"
            value={px ?? null}
            mixed={px === undefined}
            min={TEXT_SIZE_PIXEL_RANGE.min}
            max={TEXT_SIZE_PIXEL_RANGE.max}
            className="w-24"
            onCommit={(value) => commit(normalizeBoardTextSize(value))}
          />
        </label>
      </div>
    </ChromePopover>
  );
}

/** The text alignment menu. */
function TextAlignMenu({ current, side }: SideProps & { current: TextAlign | undefined }) {
  const name = current === undefined ? 'Alignment: mixed' : `Alignment: ${TEXT_ALIGN_LABELS[current]}`;
  return (
    <ChromeMenu
      side={side}
      align="center"
      tip={{ label: name, side }}
      trigger={
        <ChromeButton square size="xl" aria-label={name}>
          {TEXT_ALIGN_ICONS[current ?? 'left']}
        </ChromeButton>
      }
    >
      {(['left', 'center', 'right'] as const).map((align) => (
        <ChromeMenuItem key={align} checked={current === align} icon={TEXT_ALIGN_ICONS[align]} onSelect={() => setTextAlign(align)}>
          {TEXT_ALIGN_LABELS[align]}
        </ChromeMenuItem>
      ))}
    </ChromeMenu>
  );
}

/** Text color (free text): a chip with a T on it; each color is shown as the texts would draw it. */
function TextColorButton({ textColor, side }: SideProps & { textColor: NonNullable<BarModel['textColor']> }) {
  const scheme = useColorScheme();
  const { current, texts } = textColor;
  const backdrops = useElementView((state) => state.backdrops);
  const shared = useMemo(() => sharedTextBackdrop(texts.map((text) => backdrops.get(text.id))), [texts, backdrops]);
  const size = texts[0]?.size;
  const drawn = useMemo(() => (ink: string) => textInkColor({ color: ink, size }, shared, scheme), [size, shared, scheme]);
  const swatches = useInkSwatches(current, drawn);
  const painted = new Set(texts.map((text) => drawn(text.color)));
  const paint = painted.size === 1 ? [...painted][0] : undefined;
  return (
    <ColorSwatchButton
      label="Text color"
      side={side}
      swatches={swatches}
      current={currentInkSwatch(current)}
      paint={paint}
      mark={<span className={`text-[11px] font-semibold leading-none ${paint === undefined ? '' : 'text-white mix-blend-difference'}`}>T</span>}
      onPick={(name) => paintTextColor(toneInkFor(name) as InkColor)}
    />
  );
}

/** Fill color (Header color for tables), with None for shapes (hollow) and tables (no header row). */
function FillButton({ fill, side }: SideProps & { fill: NonNullable<BarModel['fill']> }) {
  const none = fill.none;
  const scheme = useColorScheme();
  const swatches = useMemo(() => fillSwatches((stored) => drawnFill(fill.look, stored, scheme)), [fill.look, scheme]);
  return (
    <ColorSwatchButton
      label={fill.label}
      side={side}
      swatches={swatches}
      current={fillSwatchName(fill.current)}
      paint={fill.current === undefined ? undefined : drawnFill(fill.look, fill.current as FillColor, scheme)}
      none={none ? { on: none.on, onPick: () => (none.kind === 'shape' ? setShapeFill('none') : setTableHeader(null)) } : undefined}
      onPick={(name) => setFillColor(name as FillColor)}
    />
  );
}

/** A heat map toggle of the cell's column or row: a ramp of the color it has or would take, and a check while it is on. */
function HeatToggle({ table, axis, line }: { table: TableElement; axis: TableAxis; line: string }) {
  const scheme = useColorScheme();
  const lastPicked = useTableHeat((state) => state.lastPicked);
  const on = table.heat?.[axis]?.[line] !== undefined;
  const refusal = heatRefusal(table, axis, line);
  return (
    <ChromeButton
      pressed={on}
      className="w-full justify-start gap-2 px-2 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
      {...(refusal !== undefined ? { 'aria-disabled': true, title: refusal } : {})}
      onClick={() => {
        if (refusal === undefined) toggleTableLineHeat(table.id, axis, line);
      }}
    >
      <span aria-hidden="true" className="h-3 w-6 shrink-0 rounded-[3px] ring-1 ring-inset ring-black/10 dark:ring-white/15" style={{ background: heatRampGradient(heatColorFor(table, axis, line, lastPicked), scheme) }} />
      <span className="flex-1 text-left">{TABLE_HEAT_LABELS.toggle(axis)}</span>
      <span aria-hidden="true" className="flex size-4 items-center justify-center">{on ? <Check className="size-4" strokeWidth={2.25} /> : null}</span>
    </ChromeButton>
  );
}

/**
 * Cell color, for the table cell being typed into: its fill (None clears
 * it; the header row takes none), heat map toggles for its column and row
 * (no row heat map on the header row), and the color of a heat map that
 * covers it.
 */
function CellColorButton({ table, row, col, side }: SideProps & { table: TableElement; row: string; col: string }) {
  const [open, setOpen] = useState(false);
  const scheme = useColorScheme();
  const fill = tableCellFill(table, row, col);
  const rowHeat = takesRowHeat(table, row);
  const heatAxis: TableAxis | undefined = table.heat?.cols?.[col] !== undefined ? 'cols' : rowHeat && table.heat?.rows?.[row] !== undefined ? 'rows' : undefined;
  const heatLine = heatAxis === 'cols' ? col : row;
  const cellSwatches = useMemo(() => fillSwatches((stored) => tableFillPaint(stored, scheme).fill), [scheme]);
  const withNone = useMemo<Swatch[]>(() => [{ name: NONE, value: NONE_SWATCH, label: 'None' }, ...cellSwatches], [cellSwatches]);
  return (
    <ChromePopover
      open={open}
      onOpenChange={setOpen}
      side={side}
      label="Cell color"
      className="flex flex-col gap-1 p-1.5"
      trigger={<ToolButton label="Cell color" tipSide={side} icon={<ColorChip paint={fill === '' ? undefined : tableFillPaint(fill, scheme).fill} none={fill === ''} />} />}
    >
      {rowHeat ? (
        <SwatchRow
          label="Cell color"
          swatches={withNone}
          current={fill === '' ? NONE : fillSwatchName(fill)}
          onPick={(name) => {
            setOpen(false);
            setTableCellFill(table.id, [{ row, col }], name === NONE ? '' : (name as FillColor));
          }}
          size={18}
          className="max-w-[min(420px,calc(100vw-48px))] overflow-x-auto"
        />
      ) : null}
      <div role="group" aria-label="Heat map" className="flex flex-col">
        <HeatToggle table={table} axis="cols" line={col} />
        {rowHeat ? <HeatToggle table={table} axis="rows" line={row} /> : null}
      </div>
      {heatAxis !== undefined ? (
        <>
          <div className="px-1 pt-1 text-[12px] leading-4 text-chrome-muted">Heat map color</div>
          <SwatchRow
            label="Heat map color"
            swatches={cellSwatches}
            current={fillSwatchName(table.heat?.[heatAxis]?.[heatLine])}
            onPick={(name) => pickTableHeatColor(table.id, heatAxis, heatLine, name as FillColor)}
            size={18}
            className="max-w-[min(420px,calc(100vw-48px))] overflow-x-auto"
          />
        </>
      ) : null}
    </ChromePopover>
  );
}

/** Drawing ink, for a selection of drawings (with whatever else takes a line color). */
function InkButton({ stroke, side }: SideProps & { stroke: StrokeModel }) {
  const scheme = useColorScheme();
  const swatches = useInkSwatches(stroke.color);
  return (
    <ColorSwatchButton
      label="Ink color"
      side={side}
      swatches={swatches}
      current={currentInkSwatch(stroke.color)}
      paint={stroke.color === undefined ? undefined : themedInkColor(stroke.color, scheme)}
      onPick={(name) => paintLines(toneInkFor(name) as InkColor, 'ink')}
    />
  );
}

/** Border (shapes) or Line (arrows): the line style, then its color. */
function LineStylePopover({ stroke, side }: SideProps & { stroke: StrokeModel }) {
  const swatches = useInkSwatches(stroke.color);
  const border = stroke.kind === 'border';
  const name = border ? 'Border' : 'Line';
  const styles: readonly LineStyle[] = border ? ['none', 'solid'] : ARROW_LINE_STYLES;
  const pickStyle = (style: LineStyle): void => {
    if (!border) setArrowLineStyle(style === 'none' ? 'solid' : style);
    else if (style === 'none') setShapeBorder(null);
    else paintLines('ink', 'border', true);
  };
  return (
    <ChromePopover side={side} label={name} className="flex flex-col gap-1.5 p-1.5" trigger={<ToolButton label={name} tipSide={side} icon={<LineWeightIcon />} />}>
      <div role="radiogroup" aria-label={border ? 'Border style' : 'Line style'} className="flex items-center gap-0.5">
        {styles.map((style) => (
          <ChromeButton
            key={style}
            size="lg"
            role="radio"
            aria-checked={stroke.style === style}
            pressed={stroke.style === style}
            className="flex-1 gap-1.5 px-2"
            onClick={() => pickStyle(style)}
          >
            <LineStyleIcon style={style} />
            {LINE_STYLE_LABELS[style]}
          </ChromeButton>
        ))}
      </div>
      <SwatchRow
        label={border ? 'Border color' : 'Line color'}
        swatches={swatches}
        current={currentInkSwatch(stroke.color)}
        onPick={(color) => paintLines((border && color === stroke.color ? color : toneInkFor(color)) as InkColor, stroke.kind)}
        size={18}
        className="max-w-[min(420px,calc(100vw-48px))] overflow-x-auto"
      />
    </ChromePopover>
  );
}

/** One arrow end's style. */
function ArrowEndPicker({ end, current, side }: SideProps & { end: 'start' | 'end'; current: ArrowHeadKind | undefined }) {
  const label = `${end === 'start' ? 'Arrow start' : 'Arrow end'}: ${current === undefined ? 'mixed' : current === 'arrow' ? 'arrowhead' : current}`;
  return (
    <ChromeMenu
      side={side}
      align="center"
      tip={{ label, side }}
      trigger={
        <ChromeButton square size="xl" aria-label={label}>
          <ArrowHeadIcon kind={current} end={end} />
        </ChromeButton>
      }
    >
      {(['none', 'arrow', 'circle'] as const).map((kind) => (
        <ChromeMenuItem key={kind} checked={current === kind} icon={<ArrowHeadIcon kind={kind} end={end} />} onSelect={() => setArrowHead(end, kind)}>
          {ARROW_HEAD_LABELS[kind]}
        </ChromeMenuItem>
      ))}
    </ChromeMenu>
  );
}

/** A picture's web link: add, change or remove it. */
function PictureLinkButton({ image, side }: SideProps & { image: ImageElement }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [bad, setBad] = useState(false);
  const hintId = useId();
  const href = image.href;
  useEffect(() => {
    // ⇧⌘U with the picture selected.
    const onKey = (): void => {
      setDraft(href ?? '');
      setBad(false);
      setOpen(true);
    };
    document.addEventListener(PICTURE_LINK_KEY_EVENT, onKey);
    return () => document.removeEventListener(PICTURE_LINK_KEY_EVENT, onKey);
  }, [href]);
  return (
    <ChromePopover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(image.href ?? '');
          setBad(false);
        }
      }}
      side={side}
      label="Picture link"
      className="p-2"
      trigger={
        <ToolButton
          label="Link"
          data-fold-keep=""
          tip={image.href === undefined ? 'Link the picture' : `Edit the link to ${linkDisplayUrl(image.href)}`}
          tipSide={side}
          icon={<Link2 aria-hidden="true" />}
          pressed={image.href !== undefined}
        />
      }
    >
      <form
        className="flex flex-wrap items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          // A typed address that is no link stays in the field, the problem shown under it (said again on a second try).
          if (draft.trim() !== '' && imageLinkOf(draft) === undefined) {
            if (bad) announce(NOT_A_LINK_MESSAGE);
            setBad(true);
            return;
          }
          setImageLink(image.id, draft);
          setOpen(false);
        }}
      >
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setBad(false);
          }}
          ref={(input) => {
            if (input === null || input.dataset.opened !== undefined) return;
            input.dataset.opened = '';
            input.select();
            input.scrollLeft = 0;
          }}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? hintId : undefined}
          placeholder="Paste a link"
          aria-label="Link address"
          className="h-8 w-60 max-w-[calc(100vw-200px)] rounded-[8px] bg-chrome-field px-2 text-[14px] text-chrome-fg outline-none ring-1 ring-inset ring-chrome-line placeholder:text-chrome-muted focus-visible:ring-2 focus-visible:ring-chrome-accent"
        />
        <ChromeButton type="submit" size="lg">
          Save
        </ChromeButton>
        {image.href !== undefined ? (
          <ChromeButton
            size="lg"
            onClick={() => {
              setImageLink(image.id, null);
              setOpen(false);
            }}
          >
            Remove
          </ChromeButton>
        ) : null}
        {bad ? (
          <p id={hintId} className="basis-full px-1 text-[12px] text-chrome-muted">
            {NOT_A_LINK_MESSAGE}
          </p>
        ) : null}
      </form>
    </ChromePopover>
  );
}

/**
 * A picture's alt text. What is typed is kept when the field closes (Enter,
 * a press outside); Escape leaves the alt text as it was.
 */
/** Opens the file picker for one file. */
function pickOneFile(accept: string, chosen: (file: File) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.addEventListener(
    'change',
    () => {
      const file = input.files?.[0];
      if (file !== undefined) chosen(file);
    },
    { once: true },
  );
  input.click();
}

/** Whether a picture can be replaced by a file (a drawing is drawn, not chosen). */
function isReplaceable(image: ImageElement): boolean {
  return !isSvgBase64DataUrl(image.src);
}

/** Replaces the selected picture or video with a file; the button shows the picture. */
function ReplaceMediaButton({ image, side, why }: SideProps & { image: ImageElement; why: string | undefined }) {
  const video = image.video !== undefined;
  const label = REPLACE_MEDIA_MESSAGES.button(video);
  return (
    <ToolButton
      label={label}
      tip={why ?? label}
      tipSide={side}
      data-wb-replace=""
      icon={<img alt="" aria-hidden="true" src={image.src} draggable={false} className="size-5 shrink-0 rounded-[4px] border border-chrome-border object-cover" style={NONE_PAINT} />}
      disabled={why !== undefined}
      onClick={() => pickOneFile(video ? VIDEO_FILE_ACCEPT : 'image/*', (file) => void replaceImageFile(image.id, file))}
    />
  );
}

function AltTextButton({ image, side }: SideProps & { image: ImageElement }) {
  const open = useAltTextField((state) => state.id === image.id);
  // What was typed since the field opened; `null` shows the alt text as it is.
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const current = imageAltText(image);
  const id = image.id;
  useLayoutEffect(() => useAltTextField.getState().show(id), [id]);
  const close = (keep: boolean) => {
    useAltTextField.getState().close();
    if (keep && draft !== null) setImageAlt(id, draft);
    else if (!keep) announce(ALT_TEXT_MESSAGES.kept);
    setDraft(null);
  };
  return (
    <ChromePopover
      open={open}
      onOpenChange={(next, details) => {
        if (next) useAltTextField.getState().open(image.id);
        else close(details.reason !== 'escape-key');
      }}
      side={side}
      label={ALT_TEXT_MESSAGES.name}
      className="p-2"
      holdWhileTyped={false}
      initialFocus={() => {
        field.current?.select();
        return field.current;
      }}
      trigger={
        <ToolButton label={ALT_TEXT_MESSAGES.name} data-fold-keep="" tip={current !== '' ? ALT_TEXT_MESSAGES.edit : ALT_TEXT_MESSAGES.add} tipSide={side} icon={<Accessibility aria-hidden="true" />} />
      }
    >
      <label className="flex w-72 max-w-full flex-col gap-1.5 text-[13px] text-chrome-fg">
        {ALT_TEXT_MESSAGES.name}
        <textarea
          ref={field}
          rows={2}
          maxLength={MAX_ALT_CHARS}
          dir="auto"
          value={draft ?? current}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (isComposingKey(event.nativeEvent)) return;
            if (event.key === 'Enter' && !event.repeat) {
              event.preventDefault();
              close(true);
            }
          }}
          placeholder={ALT_TEXT_MESSAGES.hint}
          className="max-h-32 min-h-14 resize-none rounded-[8px] bg-chrome-field px-2 py-1.5 text-[14px] text-chrome-fg outline-none ring-1 ring-inset ring-chrome-line [field-sizing:content] placeholder:text-chrome-muted focus-visible:ring-2 focus-visible:ring-chrome-accent"
        />
      </label>
    </ChromePopover>
  );
}

/**
 * Align items (two or more): the six edges, in two rows. A refused trigger
 * stays focusable (`aria-disabled`), so closing the popover still hands
 * focus back to it and its tooltip can say why.
 */
function AlignItemsPopover({ side, refused }: SideProps & { refused: string | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <ChromePopover
      open={open}
      onOpenChange={(next) => setOpen(next && refused === undefined)}
      side={side}
      label="Align items"
      className="p-1.5"
      trigger={
        <ToolButton
          label="Align items"
          tip={refused === undefined ? 'Align items' : `Align items. ${refused}`}
          tipSide={side}
          icon={<AlignStartVertical aria-hidden="true" />}
          aria-disabled={refused !== undefined || undefined}
          className="aria-disabled:opacity-40"
        />
      }
    >
      <div role="group" aria-label="Align items" className="flex items-center gap-3">
        {ALIGN_EDGE_ROWS.map((row) => (
          <span key={row[0]!.edge} className="flex items-center gap-1">
            {row.map(({ edge, icon }) => (
              <ToolButton
                key={edge}
                size="lg"
                label={ALIGN_ACTION_LABELS[edge].name}
                tipSide={side}
                shortcut={shortcutLabel(ALIGN_SHORTCUT_LETTERS[edge], { alt: true })}
                icon={icon}
                onClick={() => {
                  setOpen(false);
                  alignSelectionTo(edge);
                }}
              />
            ))}
          </span>
        ))}
      </div>
    </ChromePopover>
  );
}

/* ------------------------------------------------------------------------ */
/* The bar                                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Joins non-empty groups of controls with dividers. The last group is the
 * bar's tail (open link, Delete, More actions): when the bar is too wide
 * for the view, the other controls fold into "More tools" and it stays.
 */
function withDividers(groups: readonly (readonly ReactNode[])[]): ReactNode[] {
  const shown = groups.map((group) => group.filter((control) => control !== null && control !== false && control !== undefined)).filter((group) => group.length > 0);
  return shown.flatMap((group, index) => {
    // Keyed by the group's first control, so a group that comes or goes does not remount the others.
    const first = group[0];
    const name = isValidElement(first) && first.key !== null ? first.key : String(index);
    const tail = index === shown.length - 1 && index > 0;
    return [
      ...(index > 0 ? [<FoldDivider key={`divider-${name}`} />] : []),
      <FoldGroup key={`group-${name}`} tail={tail} className="gap-1">
        {group}
      </FoldGroup>,
    ];
  });
}

/** The floating bar of commands for the selection (see the module comment). Mount it once, beside the surface. */
export function SelectionBar(): ReactNode {
  const ids = useSelection((state) => state.ids);
  const editing = useSelection((state) => state.editing);
  const cropping = useSelection((state) => state.cropping);
  const marquee = useSelection((state) => state.marquee);
  const transform = useInteraction((state) => state.transform);
  const tool = useTool((state) => effectiveTool(state));
  const byId = useBoard((state) => state.byId);
  const elements = useBoard((state) => state.board.content.elements);
  const measures = useMeasures((state) => state.measures);
  const camera = useCamera((state) => state.camera);
  const viewWidth = useCamera((state) => state.width);
  const viewHeight = useCamera((state) => state.height);
  const menuOpen = useContextMenu((state) => state.open && state.fromBar);
  const coarse = useCoarsePointer();
  const pickedLayer = usePickedLayer();
  const pickedPart = usePickedScreenPart();
  const pinned = useBoard((state) => state.board.content.pinnedStyle);
  const pinnedStyle = pinned === false ? undefined : pinned;

  const selected = useMemo(() => ids.flatMap((id) => byId.get(id) ?? []), [ids, byId]);
  const idle = selected.length > 0 && cropping === null && marquee === null && transform === null;
  // Typing into a text that showed only its placeholder starts without the bar.
  const bare = useMemo(() => {
    if (editing?.kind !== 'element' || editing.formatted === true) return false;
    const element = useBoard.getState().byId.get(editing.id);
    return element !== undefined && showsTextPlaceholder(element);
  }, [editing]);
  // While text is typed in place, the bar becomes the typing bar (format controls).
  const typing =
    idle &&
    !bare &&
    editing !== null &&
    editing.kind !== 'arrow-label' &&
    selected.length === 1 &&
    selected[0]!.id === editing.id &&
    selectionChromeFor(selected[0]!.type, 'typing', { tool }).bar;
  const wanted = typing || (idle && editing === null && selected.every((element) => selectionChromeFor(element.type, 'selected', { tool }).bar));
  const model = useMemo(() => (wanted ? barModel(selected, elements, measures) : undefined), [wanted, selected, elements, measures]);
  // A viewer who cannot edit gets the bar only to play a video.
  const visible = model !== undefined && (model.editable || model.video !== undefined);
  const bounds = useMemo(
    () => (visible ? selectionBounds(selected, byId, measures, camera.zoom) : undefined),
    [visible, selected, byId, measures, camera.zoom],
  );

  const barRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: SELECTION_BAR_METRICS.fine.height,
  });
  const shown = visible && bounds !== undefined;
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!shown || !bar) return;
    const measure = (): void => {
      const width = bar.offsetWidth;
      const height = bar.offsetHeight;
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [shown]);

  if (!shown || model === undefined || bounds === undefined) return null;

  const topLeft = boardToScreen(camera, { x: bounds.x, y: bounds.y });
  const onScreen: Box = { x: topLeft.x, y: topLeft.y, w: bounds.w * camera.zoom, h: bounds.h * camera.zoom };
  const metrics = coarse ? SELECTION_BAR_METRICS.coarse : SELECTION_BAR_METRICS.fine;
  const placement = placeSelectionBar(onScreen, size, { width: viewWidth, height: viewHeight }, metrics.air);
  const surface = surfaceRef.current?.getBoundingClientRect();
  const style: CSSProperties = {
    left: (surface?.left ?? 0) + placement.x,
    top: (surface?.top ?? 0) + placement.y,
    transform: 'translateX(-50%)',
    ...(size.width === 0 ? { visibility: 'hidden' } : {}),
  };
  const side: ChromeSide = placement.below ? 'bottom' : 'top';
  const cell = typing && editing?.kind === 'cell';
  /** Leaves the text being typed (it is kept) before a command that works on the item. */
  const leaveTyping = (): void => {
    if (typing) useSelection.getState().edit(null);
  };

  const videoControl = model.video !== undefined ? <VideoControls key="video" id={model.video} side={side} /> : null;
  const kindControl = model.kind && !cell ? <KindPicker key="kind" current={model.kind.current} side={side} /> : null;
  const sizeControl = model.text ? <TextSizeMenu key="size" current={model.text.size} px={model.text.px} chip={model.text.chip} side={side} /> : null;
  const textColorControl = model.textColor ? <TextColorButton key="text-color" textColor={model.textColor} side={side} /> : null;
  const alignControl = model.text ? <TextAlignMenu key="align" current={model.text.align} side={side} /> : null;
  const fillControl = model.fill ? <FillButton key="fill" fill={model.fill} side={side} /> : null;
  const cellTable = cell && editing?.kind === 'cell' && selected[0]?.type === 'table' ? selected[0] : undefined;
  const cellColorControl =
    cellTable !== undefined && editing?.kind === 'cell' ? <CellColorButton key="cell-color" table={cellTable} row={editing.row} col={editing.col} side={side} /> : null;
  const strokeControl = model.stroke ? (
    model.stroke.kind === 'ink' ? <InkButton key="stroke" stroke={model.stroke} side={side} /> : <LineStylePopover key="stroke" stroke={model.stroke} side={side} />
  ) : null;
  const lockControl = typing ? null : (
    <ToolButton
      key="lock"
      label="Lock"
      tip={model.allLocked ? 'Unlock' : 'Lock'}
      tipSide={side}
      shortcut={shortcutLabel('L', { mod: true, shift: true })}
      pressed={model.allLocked}
      icon={<Lock aria-hidden="true" />}
      onClick={() => toggleLockSelection()}
    />
  );
  const [onlySelected] = selected;
  const sectionLinkControl =
    selected.length === 1 && onlySelected?.type === 'container' ? (
      <ToolButton
        key="section-link"
        label={COPY_LINK_LABELS.section}
        data-testid="wb-copy-link"
        tipSide={side}
        shortcut={shortcutLabel('L', { mod: true, alt: true })}
        icon={<Link2 aria-hidden="true" />}
        onClick={() => void copyElementLink(onlySelected.id)}
      />
    ) : null;
  const [link] = model.links;
  const moreButton = (
    <ToolButton
      key="more"
      label="More actions"
      tipSide={side}
      data-fold-more=""
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      icon={<Ellipsis aria-hidden="true" />}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        leaveTyping();
        useContextMenu.getState().show({ at: { x: rect.left, y: rect.bottom + 6 }, kind: 'items', keyboard: event.detail === 0, fromBar: true });
      }}
    />
  );
  const actions = [
    model.links.length === 1 && link !== undefined ? (
      <ToolButton
        key="open-link"
        label={linkAction(link).label}
        tip={`${linkAction(link).label}: ${linkAction(link).description}`}
        tipSide={side}
        icon={linkAction(link).inBoard ? <LocateFixed aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
        onClick={() => {
          leaveTyping();
          openLink(link);
        }}
      />
    ) : null,
    coarse && !model.allLocked ? (
      <ToolButton
        key="delete"
        label="Delete"
        tipSide={side}
        icon={<Trash2 aria-hidden="true" />}
        onClick={() => {
          leaveTyping();
          deleteSelection();
        }}
      />
    ) : null,
    moreButton,
  ];

  let content: ReactNode;
  if (!model.editable) {
    content = videoControl;
  } else if (pickedLayer !== undefined) {
    content = withDividers([[<LayerToolbar key="layer" picked={pickedLayer} side={side} />], [moreButton]]);
  } else if (pickedPart !== undefined) {
    content = withDividers([[<ScreenPartToolbar key="part" picked={pickedPart} side={side} />], [moreButton]]);
  } else if (typing || model.textItem !== undefined) {
    // The text bar: the format controls work on the typed selection, or on all of the item's text.
    content = (
      <FormatBar side={side} cell={cell} {...(typing ? {} : { whole: model.textItem })}>
        {({ marks, bullets }) =>
          withDividers([[kindControl], [sizeControl, textColorControl, ...marks], [bullets, alignControl], [fillControl, cellColorControl, strokeControl, lockControl], actions])
        }
      </FormatBar>
    );
  } else {
    const layered = model.image ? layeredDrawing(model.image) : undefined;
    const screen = model.image ? screenScene(model.image) : undefined;
    const styleControl = model.drawings ? <StyleMenuButton key="style" drawings={model.drawings.list} value={model.drawings.style} pinned={pinnedStyle} side={side} /> : null;
    const imageControls = model.image
      ? [
          layered !== undefined ? <LayersMenuButton key="layers" drawing={layered} side={side} why={model.allLocked ? LOCKED_MESSAGE : undefined} /> : null,
          screen !== undefined ? <ScreenLayersMenuButton key="screen-layers" scene={screen} side={side} why={model.allLocked ? LOCKED_MESSAGE : undefined} /> : null,
          model.image.video === undefined && model.image.sketch === undefined ? (
            <ToolButton
              key="crop"
              label="Crop"
              tip={model.allLocked ? LOCKED_MESSAGE : layered !== undefined ? 'Crop' : 'Crop (or double-click the picture)'}
              tipSide={side}
              icon={<Crop aria-hidden="true" />}
              disabled={model.allLocked}
              onClick={(event) => {
                const id = model.image!.id;
                useSelection.getState().setCropping(id);
                // Pressed from the keyboard, the Exact crop fields open too (once the crop bar shows).
                if (event.detail === 0) requestAnimationFrame(() => void openCropFields(id));
              }}
            />
          ) : null,
          isReplaceable(model.image) ? <ReplaceMediaButton key="replace" image={model.image} side={side} why={model.allLocked ? LOCKED_MESSAGE : undefined} /> : null,
          model.image.sketch === undefined ? <PictureLinkButton key="picture-link" image={model.image} side={side} /> : null,
          model.allLocked ? null : <AltTextButton key="alt-text" image={model.image} side={side} />,
        ]
      : [];
    const markButtons = viewWidth >= SEVERAL_MARKS_MIN_WIDTH && !model.allLocked ? severalMarkButtons(selected, side) : [];
    content = withDividers([
      [videoControl],
      [kindControl],
      [sizeControl, ...markButtons, textColorControl, alignControl],
      [
        fillControl,
        model.arrowEnds ? <ArrowEndPicker key="start" end="start" current={model.arrowEnds.start} side={side} /> : null,
        strokeControl,
        model.arrowEnds ? <ArrowEndPicker key="end" end="end" current={model.arrowEnds.end} side={side} /> : null,
        styleControl,
        ...imageControls,
        model.alignable ? <AlignItemsPopover key="align-items" side={side} refused={model.allLocked ? LOCKED_MESSAGE : undefined} /> : null,
        sectionLinkControl,
        lockControl,
      ],
      actions,
    ]);
  }

  return (
    <TipGroup>
      <FoldToolbar
        ref={barRef}
        aria-label="Selection actions"
        data-wb-chrome=""
        data-wb-bar="selection"
        data-wb-region="selection"
        {...(typing ? { 'data-wb-format-bar': '' } : {})}
        className="fixed z-[30]"
        rowClassName="p-1.5"
        size="xl"
        style={style}
        fold
        foldKey={ids.join()}
        placed={placement.below ? 'below' : 'above'}
        limit={viewWidth - 16}
      >
        {content}
      </FoldToolbar>
    </TipGroup>
  );
}

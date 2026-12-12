/**
 * The tray above the tool bar while the pen or the arrow is in hand, named
 * after it. The pen's: the ink color (Default, the nine tones and the
 * board's own colors, or a custom color of one's own); its four widths and a
 * custom one; a color added for everyone; and, when the board has colors of
 * its own, a button removing the one in hand. The arrow's: its shape, its
 * colors laid out (the palette, the board's colors, one's own recent ones)
 * with Any color, and its thickness.
 */

import { Trash2 } from 'lucide-react';
import { useMemo, useRef } from 'react';
import { ARROW_ROUTES, ARROW_STROKE, MAX_ARROW_WEIGHT, MAX_PEN_WIDTH, isCustomInkColor, themedInkColor, toneInkFor, type ArrowRoute, type HexColor, type InkColor } from '@openartifactsai/whiteboard-core';
import { ScrubNumberField, cn } from '@openartifactsai/ui';
import { currentInkSwatch, inkCode } from '../lib/color-rows.ts';
import { PEN_WIDTH_PRESETS } from '../lib/pen-prefs.ts';
import { ANY_COLOR_LABEL, INK_COLOR_LABEL, REMOVE_INK_IDLE_LABEL, REMOVE_INK_IDLE_TIP, arrowInkOptions, removeInkLabel, removedInkMessage } from '../lib/draw-tray.ts';
import { ARROW_ROUTE_LABELS, LINE_THICKNESS_LABEL } from '../services/actions.ts';
import { announce } from '../services/announce.ts';
import { addBoardInk, removeBoardInk } from '../services/commands.ts';
import { useBoard } from '../state/board.ts';
import { useColorScheme } from '../state/theme.ts';
import { useTool } from '../state/tool.ts';
import { AnyColor } from './AnyColor.tsx';
import { ArrowRouteIcon } from './ArrowRouteIcon.tsx';
import { ColorChip, ColorPopover, useInkSwatches } from './ColorPopover.tsx';
import { ChromeDivider, ChromePopover, ToolButton } from './chrome.tsx';
import { LineWeightIcon, PenWidthIcon } from './icons.tsx';
import { RadioOptions, type RadioOption } from './RadioOptions.tsx';
import { Tray } from './Tray.tsx';

/** Says a pen width ("2 pixels"). */
function pixelsText(px: number): string {
  return `${px.toLocaleString()} ${px === 1 ? 'pixel' : 'pixels'}`;
}

/** The pen's (or arrow's) ink: a chip opening the ink rows and a Custom page. */
function InkChip() {
  const ink = useTool((state) => state.ink);
  const scheme = useColorScheme();
  const rows = useInkSwatches(ink);
  const setInk = (next: string) => useTool.getState().setInk(next as InkColor);
  return (
    <ColorPopover
      label="Ink color"
      side="top"
      testid="wb-ink"
      rows={rows}
      current={currentInkSwatch(ink)}
      paint={themedInkColor(ink, scheme)}
      code={inkCode(ink)}
      custom={{ start: inkCode(ink), onPick: (hex) => setInk(rows.find((row) => inkCode(row.name) === hex)?.name ?? hex) }}
      onPick={(name) => setInk(toneInkFor(name))}
    />
  );
}

/** A thickness field, px. */
function ThicknessInput({ value, max, onValue }: { value: number; max: number; onValue: (px: number) => void }) {
  return (
    <div className="w-28">
      <ScrubNumberField
        aria-label={LINE_THICKNESS_LABEL}
        title={LINE_THICKNESS_LABEL}
        label={<LineWeightIcon />}
        unit="px"
        value={value}
        min={1}
        max={max}
        step={1}
        precision={1}
        onChange={onValue}
        onCommit={onValue}
      />
    </div>
  );
}

/** A button opening a thickness field over the tray's end: "Line thickness", or "Custom thickness" (pressed when the width is not a preset). */
function ThicknessButton({ value, max, onValue, custom }: { value: number; max: number; onValue: (px: number) => void; custom?: { picked: boolean } }) {
  const label = custom === undefined ? LINE_THICKNESS_LABEL : 'Custom thickness';
  const picked = custom?.picked === true;
  return (
    <ChromePopover
      side="top"
      align="end"
      label={label}
      className="min-w-0 p-2"
      anchor={() => document.querySelector('.wb-tray')}
      trigger={<ToolButton size="lg" label={label} pressed={picked || undefined} {...(picked ? { 'aria-description': pixelsText(value) } : {})} icon={<LineWeightIcon />} />}
    >
      <ThicknessInput value={value} max={max} onValue={onValue} />
    </ChromePopover>
  );
}

/** The pen's widths: four presets, then a custom width. */
function PenWidths() {
  const width = useTool((state) => state.penWidth);
  const setWidth = (px: number) => useTool.getState().setPenWidth(px);
  return (
    <>
      <ChromeDivider />
      <span className="flex items-center gap-0.5" data-wb-widths="">
        <span role="radiogroup" aria-label={LINE_THICKNESS_LABEL} className="flex items-center gap-0.5">
          {PEN_WIDTH_PRESETS.map((px) => (
            <ToolButton
              key={px}
              size="lg"
              role="radio"
              aria-checked={width === px}
              label={pixelsText(px)}
              icon={<PenWidthIcon px={px} />}
              className={cn(width === px && 'bg-chrome-pressed text-chrome-pressed-fg hover:bg-chrome-pressed')}
              onClick={() => setWidth(px)}
            />
          ))}
        </span>
        <ThicknessButton value={width} max={MAX_PEN_WIDTH} onValue={setWidth} custom={{ picked: !PEN_WIDTH_PRESETS.includes(width) }} />
      </span>
    </>
  );
}

/** The arrow's weight, after its colors. */
function ArrowWeight() {
  const weight = useTool((state) => state.arrowWeight);
  return (
    <>
      <ChromeDivider />
      <ThicknessButton value={weight ?? ARROW_STROKE.width} max={MAX_ARROW_WEIGHT} onValue={(px) => useTool.getState().setArrowWeight(px)} />
    </>
  );
}

const ROUTE_OPTIONS: readonly RadioOption[] = ARROW_ROUTES.map((route) => ({ value: route, label: ARROW_ROUTE_LABELS[route], icon: <ArrowRouteIcon route={route} /> }));

/** The shape new arrows take. */
function ArrowShapes() {
  const route = useTool((state) => state.arrowRoute);
  return <RadioOptions label="Arrow shape" testid="wb-arrow-shape" options={ROUTE_OPTIONS} value={route} onChange={(next) => useTool.getState().setArrowRoute(next as ArrowRoute)} />;
}

/** Takes one of the board's colors off it, for everyone: the pen and the arrow holding it go back to the plain ink. */
function removeArrowInk(hex: HexColor): void {
  const held = useTool.getState().arrowInk === hex;
  removeBoardInk(hex);
  useTool.getState().forgetInk(hex);
  announce(removedInkMessage(hex, held ? 'arrow' : undefined));
}

/** The arrow's colors laid out, then Any color. */
function ArrowInks() {
  const ink = useTool((state) => state.arrowInk);
  const own = useTool((state) => state.ownInks);
  const inks = useBoard((state) => state.board.content.inks);
  const scheme = useColorScheme();
  const added = useMemo(() => (inks ?? []).map((entry) => entry.color), [inks]);
  const options = useMemo(
    () => arrowInkOptions(ink, added, own, (name) => themedInkColor(name, scheme)).map((option): RadioOption => ({ ...option, value: option.name, icon: <ColorChip paint={option.value} /> })),
    [ink, added, own, scheme],
  );
  const removable = isCustomInkColor(ink) && added.includes(ink) ? ink : undefined;
  return (
    <>
      <RadioOptions
        label={INK_COLOR_LABEL}
        testid="wb-arrow-inks"
        options={options}
        value={ink}
        onChange={(name) => useTool.getState().setArrowInk(toneInkFor(name) as InkColor)}
        onRemove={(name) => {
          if (isCustomInkColor(name)) removeArrowInk(name);
        }}
      />
      {added.length > 0 ? (
        <ToolButton
          size="lg"
          data-touch-remove=""
          className="not-pointer-coarse:hidden"
          label={removable !== undefined ? removeInkLabel(removable) : REMOVE_INK_IDLE_LABEL}
          tip={removable !== undefined ? removeInkLabel(removable) : REMOVE_INK_IDLE_TIP}
          icon={<Trash2 aria-hidden="true" />}
          disabled={removable === undefined}
          onClick={() => {
            if (removable !== undefined) removeArrowInk(removable);
          }}
        />
      ) : null}
      <AnyColor
        label={ANY_COLOR_LABEL}
        value={inkCode(ink)}
        onPick={(hex) => {
          useTool.getState().setArrowInk(hex);
          useTool.getState().keepOwnInk(hex);
        }}
      />
    </>
  );
}

/** Adds a color to the board's colors (for everyone) and takes it in hand. */
function AddInkButton() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <ToolButton
        size="lg"
        label="Add a color for everyone"
        icon={<span aria-hidden="true" className="block size-[18px] rounded-full bg-[conic-gradient(#e5484d,#f76b15,#e2a336,#30a46c,#0090ff,#8e4ec6,#e5484d)] ring-1 ring-inset ring-black/10" />}
        onClick={() => input.current?.click()}
      />
      <input
        ref={input}
        type="color"
        hidden
        onChange={(event) => {
          const color = event.target.value.toLowerCase() as HexColor;
          addBoardInk(color);
          useTool.getState().setInk(color);
        }}
      />
    </>
  );
}

/** Removes the board's color in hand, for everyone (disabled while the ink in hand is not one of them). */
function RemoveInkButton({ tool }: { tool: 'pen' | 'arrow' }) {
  const ink = useTool((state) => state.ink);
  const added = useBoard((state) => state.board.content.inks);
  if (added === undefined || added.length === 0) return null;
  const removable = added.find((entry) => entry.color === ink)?.color;
  return (
    <ToolButton
      size="lg"
      label={removable !== undefined ? removeInkLabel(removable) : REMOVE_INK_IDLE_TIP}
      icon={<Trash2 aria-hidden="true" />}
      disabled={removable === undefined}
      onClick={(event) => {
        event.currentTarget.closest('.wb-tray')?.querySelector<HTMLElement>('button')?.focus();
        if (removable === undefined) return;
        removeBoardInk(removable);
        useTool.getState().forgetInk(removable);
        announce(removedInkMessage(removable, tool));
      }}
    />
  );
}

/** The pen's or the arrow's tray. */
export function DrawTray({ tool }: { tool: 'pen' | 'arrow' }) {
  if (tool === 'arrow') {
    return (
      <Tray label="Arrow" opener="shapes">
        <ArrowShapes />
        <ChromeDivider />
        <ArrowInks />
        <ArrowWeight />
      </Tray>
    );
  }
  return (
    <Tray label="Pen" opener="draw">
      <InkChip />
      <PenWidths />
      <AddInkButton />
      <RemoveInkButton tool={tool} />
    </Tray>
  );
}

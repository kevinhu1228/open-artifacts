/**
 * The top-right card: Download, Present, the properties-panel toggle, the zoom readout
 * with its menu (which also holds undo and redo) while a slide is on stage,
 * and the sync dot.
 */

import { Fragment, type ReactNode } from 'react';
import { Menu } from '@base-ui/react/menu';
import { AppWindow, ArrowDownToLine, Check, ChevronDown, ChevronLeft, ChevronRight, History, Maximize, Minus, Play, Plus, Rewind, SlidersHorizontal, SquareArrowOutUpRight } from 'lucide-react';
import { cn, menuChordParts, swallowFollowUpClicks } from '@openartifactsai/ui';
import { zoomStep, zoomToSelection } from '../keyboard.ts';
import { announce } from '@openartifactsai/editor-kit';
import { useSingleKeys } from '../state/single-keys.ts';
import { useUi } from '../state/ui.ts';
import { playableSlides } from '../services/present.ts';
import { deckHasNotes, fullscreenAvailable, startShow } from '../services/show.ts';
import { useCoarsePointer } from '../services/pointer.ts';
import { ALL_SKIPPED, PRESENT_TIP, notesUnavailable, touchPresentTip } from '../lib/present-start.ts';
import { useDeck } from '../state/deck.ts';
import { maxStageScale, stageScale, useView } from '../state/view.ts';
import { redo, stepSlide, undo } from '../services/commands.ts';
import { slideHistory } from '../services/history.ts';
import { retryNow } from '../services/sync.ts';
import { Card, ChromeButton, ChromeDivider, ChromeMenu, ChromeMenuCheckboxItem, ChromeMenuItem, ChromeMenuLabel, ChromeMenuSeparator, MOD, SHIFT, Tip, TipButton, useShellDraw } from '@openartifactsai/editor-kit/react';
import { session } from '../services/session.ts';
import { exportFormats, hasSlidesToExport, menuLabel, requestExport, useExportUi } from '../services/shell.ts';

const ICON = { className: 'size-4', strokeWidth: 1.5 } as const;

/** Choose a download format from the stage, including when opened on its own. */
function DownloadMenu(): ReactNode {
  const hasSlides = useDeck(hasSlidesToExport);
  const hasCurrent = useView((s) => !!s.current);
  const running = useExportUi((s) => s.running);
  const formats = exportFormats(hasSlides, hasCurrent, running);
  if (!formats.length) return null;
  if (formats.every((item) => item.disabled)) {
    return (
      <TipButton tip={running ? 'Exporting…' : 'Nothing to export yet'} square aria-label="Download" disabled>
        <ArrowDownToLine {...ICON} />
      </TipButton>
    );
  }
  return (
    <ChromeMenu
      tip={{ label: 'Download' }}
      trigger={<ChromeButton square aria-label="Download"><ArrowDownToLine {...ICON} /></ChromeButton>}
    >
      {formats.filter((item) => !item.variants).map((item) => (
        <ChromeMenuItem key={item.format} disabled={item.disabled} onSelect={() => requestExport(item.format)}>
          {item.label}
        </ChromeMenuItem>
      ))}
      {formats.filter((item) => item.variants).map((item) => (
        <Fragment key={item.format}>
          <ChromeMenuSeparator />
          {item.variants?.map((variant) => (
            <ChromeMenuItem key={variant.id} disabled={item.disabled || variant.disabled} onSelect={() => requestExport(item.format, variant.id)}>
              {menuLabel(item.format, variant)}
            </ChromeMenuItem>
          ))}
        </Fragment>
      ))}
    </ChromeMenu>
  );
}

/**
 * ▷ Present: full screen, in this window or in a new one (and from the
 * start), plus the remembered "Speaker notes" box. On a touch screen it is
 * one Play button: full screen where it can, with notes when there are some.
 */
function PresentMenu(): ReactNode {
  const hasSlides = useDeck((s) => s.index.order.length > 0);
  const canPlay = useDeck(() => playableSlides().length > 0);
  const hasNotes = useDeck(deckHasNotes);
  const readOnly = useDeck((s) => s.readOnly);
  const presenting = useView((s) => s.presenting !== null);
  const notesOn = useView((s) => s.presentNotes);
  const coarse = useCoarsePointer();
  const fullscreen = fullscreenAvailable();
  const tip = hasSlides && !canPlay ? ALL_SKIPPED : coarse ? touchPresentTip(fullscreen, hasNotes) : PRESENT_TIP;
  const disabled = !canPlay || presenting;
  // Touch screens get one button; a disabled one keeps its tip (the reason) without a menu.
  if (coarse || disabled) {
    return (
      <TipButton tip={tip} square aria-label="Present" disabled={disabled} onClick={() => startShow('current', 'screen', true)}>
        <Play {...ICON} />
      </TipButton>
    );
  }
  // Play presents from the current slide; the chevron beside it holds the ways to present.
  return (
    <span data-slides-present-entry="" className="inline-flex items-center">
      <TipButton tip={tip} shortcut={`${MOD}↵`} square aria-label="Present" onClick={() => startShow('current', 'screen')}>
        <Play {...ICON} />
      </TipButton>
      <ChromeMenu
      align="end"
      tip={{ label: 'Ways to present' }}
      trigger={
        <ChromeButton aria-label="Ways to present" className="w-4 px-0">
          <ChevronDown className="size-3" />
        </ChromeButton>
      }
    >
      <div role="group" aria-label="Present">
        <ChromeMenuLabel>Present</ChromeMenuLabel>
        {fullscreen ? (
          <ChromeMenuItem icon={<Maximize {...ICON} />} shortcut={`${MOD}↵`} onSelect={() => startShow('current', 'screen')}>
            Full screen
          </ChromeMenuItem>
        ) : null}
        <ChromeMenuItem icon={<AppWindow {...ICON} />} shortcut={fullscreen ? undefined : `${MOD}↵`} onSelect={() => startShow('current', 'page')}>
          This window
        </ChromeMenuItem>
        <ChromeMenuItem icon={<SquareArrowOutUpRight {...ICON} />} onSelect={() => startShow('current', 'window')}>
          New window
        </ChromeMenuItem>
        <ChromeMenuItem icon={<Rewind {...ICON} />} shortcut={`${SHIFT}${MOD}↵`} onSelect={() => startShow('start', 'screen')}>
          From the beginning
        </ChromeMenuItem>
      </div>
      <ChromeMenuSeparator />
      <ChromeMenuCheckboxItem
        checked={notesOn && hasNotes}
        disabled={!hasNotes}
        title={hasNotes ? undefined : notesUnavailable(readOnly)}
        onCheckedChange={(on) => useView.getState().setPresentNotes(on)}
      >
        Speaker notes
      </ChromeMenuCheckboxItem>
    </ChromeMenu>
    </span>
  );
}

const BELOW_LIMIT = 'Below the zoom limit — that’s as far out as it goes';
const PAST_LIMIT = 'Past the zoom limit — that’s as far in as it goes';
const SELECT_TO_ZOOM = 'Select something to zoom to it.';
const MENU_ROW = 'flex h-7 cursor-default select-none items-center rounded-[8px] px-2.5 outline-none data-[highlighted]:bg-chrome-hover data-[disabled]:opacity-40';

/** Why a zoom to `percent` can't be had, or undefined when it can. */
function zoomLimit(percent: number, min: number, max: number): string | undefined {
  return percent < min ? BELOW_LIMIT : percent > max ? PAST_LIMIT : undefined;
}

/** "Zoom  − 32% +": steps the zoom without closing the menu. */
function ZoomStepper({ percent, min, max }: { percent: number; min: number; max: number }): ReactNode {
  const step = (label: string, direction: 1 | -1, reason: string | undefined, key: string): ReactNode => (
    <Menu.Item
      aria-label={label}
      title={reason ?? label}
      disabled={reason !== undefined}
      closeOnClick={false}
      {...menuChordParts({ mod: true, key })?.rowProps}
      className="flex size-7 cursor-default items-center justify-center rounded-[8px] outline-none data-[highlighted]:bg-chrome-hover data-[disabled]:opacity-40"
      onClick={() => {
        zoomStep(direction);
        announce(`${Math.round(stageScale(useView.getState()) * 100)}%`);
      }}
    >
      {direction > 0 ? <Plus {...ICON} /> : <Minus {...ICON} />}
      <span className="sr-only">{label}</span>
    </Menu.Item>
  );
  return (
    <div data-zoom-steps="" className="flex h-8 items-center justify-between gap-4 ps-2.5">
      <span id="slides-zoom-steps">Zoom</span>
      <Menu.Group aria-labelledby="slides-zoom-steps" className="flex items-center">
        {step('Zoom out', -1, zoomLimit(percent - 1, min, max), '-')}
        <span aria-hidden="true" className="min-w-[5ch] px-1 text-center tabular-nums">{percent}%</span>
        {step('Zoom in', 1, zoomLimit(percent + 1, min, max), '=')}
      </Menu.Group>
    </div>
  );
}

/** "32% ⌄": the zoom readout and its menu (with undo and redo, Find and the shortcuts). */
function ZoomMenu(): ReactNode {
  const scale = useView(stageScale);
  const fitScale = useView((s) => s.fitScale);
  const setZoom = useView((s) => s.setZoom);
  const hasSelection = useView((s) => s.selection.length > 0);
  const canUndo = useDeck((s) => s.undo.length > 0 && !s.readOnly);
  const canRedo = useDeck((s) => s.redo.length > 0 && !s.readOnly);
  const readOnly = useDeck((s) => s.readOnly);
  const singleKeys = useSingleKeys((s) => s.on);
  const minPercent = Math.round(fitScale * 100);
  const maxPercent = Math.round(maxStageScale(fitScale) * 100);
  const percent = Math.round(scale * 100);
  const fullSize = zoomLimit(100, minPercent, maxPercent);
  return (
    <ChromeMenu
      align="end"
      className="slides-zoom-menu"
      tip={{ label: 'Zoom', shortcut: `${MOD}+ / ${MOD}− / ${MOD}0` }}
      trigger={
        <ChromeButton aria-label="Zoom" className="w-[66px] gap-1 aria-expanded:bg-chrome-selected">
          <span className="min-w-[4ch] text-center text-[13px] tabular-nums">{percent}%</span>
          <ChevronDown className="size-3 shrink-0 text-chrome-muted" strokeWidth={2} />
        </ChromeButton>
      }
    >
      <ZoomStepper percent={percent} min={minPercent} max={maxPercent} />
      <ChromeMenuSeparator />
      <ChromeMenuItem keys={{ mod: true, key: '0' }} onSelect={() => setZoom('fit')}>
        Fit the slide
      </ChromeMenuItem>
      <ChromeMenuItem keys={singleKeys ? { shift: true, key: '2' } : undefined} disabled={!hasSelection} reason={hasSelection ? undefined : SELECT_TO_ZOOM} onSelect={zoomToSelection}>
        Zoom to selection
      </ChromeMenuItem>
      <Menu.RadioGroup aria-label="Zoom level" value={percent === 100 ? 1 : null} onValueChange={setZoom}>
        <Menu.RadioItem
          value={1}
          disabled={fullSize !== undefined}
          title={fullSize}
          closeOnClick
          onClick={(event) => swallowFollowUpClicks(event.nativeEvent)}
          className={cn(MENU_ROW, 'justify-between tabular-nums')}
          {...(singleKeys ? { 'aria-keyshortcuts': 'Shift+0' } : {})}
        >
          <span className="flex items-center gap-2">
            <span className="flex size-4 items-center justify-center">
              <Menu.RadioItemIndicator><Check {...ICON} /></Menu.RadioItemIndicator>
            </span>
            100%
          </span>
          {singleKeys ? <span aria-hidden="true" className="ml-6 text-[13px] text-chrome-muted">{SHIFT}0</span> : null}
        </Menu.RadioItem>
      </Menu.RadioGroup>
      {!readOnly && (
        <>
          <ChromeMenuSeparator />
          <ChromeMenuItem keys={{ mod: true, key: 'Z' }} disabled={!canUndo} reason={canUndo ? undefined : 'Nothing to undo yet'} closeOnClick={false} onSelect={undo}>
            Undo
          </ChromeMenuItem>
          <ChromeMenuItem keys={{ mod: true, shift: true, key: 'Z' }} disabled={!canRedo} reason={canRedo ? undefined : 'Nothing to redo'} closeOnClick={false} onSelect={redo}>
            Redo
          </ChromeMenuItem>
        </>
      )}
      <ChromeMenuSeparator />
      <ChromeMenuItem keys={{ mod: true, key: 'F' }} onSelect={() => useView.getState().toggle('findOpen', true)}>
        Find
      </ChromeMenuItem>
      <ChromeMenuItem keys={{ mod: true, key: '/' }} onSelect={() => useUi.getState().open('shortcuts')}>
        Keyboard shortcuts
      </ChromeMenuItem>
    </ChromeMenu>
  );
}

/** The sync dot: saving, couldn't save (click to retry), or all saved. */
function SyncDot(): ReactNode {
  const save = useDeck((s) => s.save);
  if (save === 'readonly') return null;
  const offline = save === 'offline';
  const busy = save === 'saving' || save === 'dirty';
  const label = offline ? 'Couldn’t sync — click to retry' : busy ? 'Syncing…' : 'All changes synced';
  return (
    <Tip label={label}>
      <button
        type="button"
        aria-label={label}
        disabled={!offline}
        onClick={retryNow}
        className="flex h-8 w-[22px] shrink-0 items-center justify-center rounded-[6px] outline-none enabled:hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-chrome-accent"
      >
        <span
          className={cn(
            'size-1.5 rounded-full transition-colors',
            offline ? 'bg-danger' : busy ? 'animate-pulse bg-chrome-muted' : 'bg-success',
          )}
        />
      </button>
    </Tip>
  );
}

/** Props of {@link EndCard}. */
export interface EndCardProps {
  /** A slide is on stage: the properties toggle is live. */
  onStage: boolean;
}

/** Previous slide, "3 / 10" and Next slide beside the zoom. At either end the arrow stays, greyed. */
function SlidePager(): ReactNode {
  const order = useDeck((s) => s.index.order);
  const current = useView((s) => s.current);
  const at = current ? order.indexOf(current) : -1;
  if (at < 0) return null;
  const first = at <= 0;
  const last = at >= order.length - 1;
  return (
    <>
      <TipButton tip={first ? 'First slide' : 'Previous slide'} shortcut={first ? undefined : 'PgUp'} square aria-label="Previous slide" aria-disabled={first || undefined} className={cn(first && 'opacity-40')} data-slide-turn="" onClick={() => !first && stepSlide(-1)}>
        <ChevronLeft {...ICON} />
      </TipButton>
      <span className="px-1 text-[11px] tabular-nums whitespace-nowrap text-chrome-muted">{`${at + 1} / ${order.length}`}</span>
      <TipButton tip={last ? 'Last slide' : 'Next slide'} shortcut={last ? undefined : 'PgDn'} square aria-label="Next slide" aria-disabled={last || undefined} className={cn(last && 'opacity-40')} data-slide-turn="" onClick={() => !last && stepSlide(1)}>
        <ChevronRight {...ICON} />
      </TipButton>
    </>
  );
}

/** The top-right card. */
export function EndCard({ onStage }: EndCardProps): ReactNode {
  const showProperties = useView((s) => s.showProperties);
  const readOnly = useDeck((s) => s.readOnly);
  const historyAvailable = slideHistory.store(s => s.available);
  const label = showProperties ? 'Hide the properties panel' : 'Show the properties panel';
  // In a Shell its Share panel's Export tab lists the formats and its bar shows the save state.
  const shellSaved = useShellDraw(session().shell, 'saved');
  return (
    <Card data-open-artifacts-end-row="" className="h-9 px-1">
      {!session().shell && historyAvailable ? <Tip label="Version history">
        <ChromeButton square aria-label="Version history" onClick={() => slideHistory.toggle(true)}><History {...ICON} /></ChromeButton>
      </Tip> : null}
      <DownloadMenu />
      <PresentMenu />
      {!readOnly ? (
        <>
          <ChromeDivider />
          <Tip label={onStage ? label : 'Open a slide to edit its properties'} shortcut={onStage ? `${MOD}\\` : undefined}>
            <ChromeButton square pressed={showProperties && onStage} disabled={!onStage} aria-label="Properties" onClick={() => useView.getState().toggle('showProperties')}>
              <SlidersHorizontal {...ICON} />
            </ChromeButton>
          </Tip>
        </>
      ) : null}
      {onStage ? (
        <>
          <ChromeDivider />
          <div role="group" aria-label="Slides and zoom" className="flex items-center">
            <SlidePager />
            <ZoomMenu />
          </div>
        </>
      ) : null}
      {shellSaved ? null : <SyncDot />}
    </Card>
  );
}

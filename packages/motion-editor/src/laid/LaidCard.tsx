/**
 * The card of the item picked: when it plays, where it sits, how it looks, which layer it is on; Delete. The same
 * fields show in the Properties panel.
 */

import { useId, useRef, type ReactElement, type ReactNode } from 'react';
import { Film, PanelRight, Trash2, X } from 'lucide-react';
import { Button, IconButton, ScrubNumberField, Segmented, SelectInput, Tooltip, cn } from '@openartifactsai/ui';
import {
  laidVideosLeftOutWhy,
  LAID_INK_ROLES,
  MAX_LAID_ROUND,
  MAX_LAID_WEIGHT,
  MIN_LAID_ALPHA,
  MIN_LAID_WEIGHT,
  isLaidTake,
  isStrokeShape,
  laidAtEdge,
  laidDurationLimit,
  laidLatestStart,
  laidLineEnds,
  laidSpan,
  moveLaidLineEnd,
  placeLaidAt,
  removeLaidItem,
  roundLaid,
  setLaidDuration,
  setLaidFrom,
  setLaidLayer,
  setLaidLevel,
  type LaidBox,
  type LaidInkRole,
  type LaidItem,
  type LaidLayer,
} from '@openartifactsai/motion-core';
import { useFilm } from '../stores/film.ts';
import { canRestore, restoreSound } from './sound.ts';
import { fitBox, soundOutOfStep } from './model.ts';
import { VIDEO_FILE_ACCEPT, openReplaceVideo } from '../clips/add-video.ts';
import { replaceBlock, replaceMediaFile } from './add.ts';
import { useLaidPanelRoom } from './room.ts';
import { changeItem, changeLaid, editInPanel, isVideoAsset, laidNow, laidParts, selectLaid, useLaidEnd, useLaidRecord } from './state.ts';
import * as words from './words.ts';
import { flushLaidKeys } from './LaidRows.tsx';
import { LaidCaptionRows, LaidDescRow, laidCaptionsAction } from '../captions/LaidCaptions.tsx';
import { RowSteps } from './RowSteps.tsx';
import { useTitleIds } from './rows.ts';
import { TakeControls } from '../recording/VoiceViews.tsx';
import * as voiceWords from '../recording/voice-words.ts';

const isInkRole = (ink: string): ink is LaidInkRole => (LAID_INK_ROLES as readonly string[]).includes(ink);

const inkRole = (ink: string | undefined): LaidInkRole | null => {
  const value = ink ?? 'accent';
  return isInkRole(value) ? value : null;
};

const FULL: LaidBox = { x: 0, y: 0, w: 1, h: 1 };

/** Bring to front and Send to back: over or under titles and everything else laid. */
function OrderButtons({ item }: { item: LaidItem }): ReactElement {
  const record = useLaidRecord();
  const titleIds = useTitleIds();
  const top = laidAtEdge(record, item.id, 'front', titleIds);
  const bottom = laidAtEdge(record, item.id, 'back', titleIds);
  const send = (layer: LaidLayer): void =>
    void changeLaid(layer === 'front' ? words.BRING_TO_FRONT : words.SEND_TO_BACK, (now) => setLaidLayer(now, item.id, layer), layer === 'front' ? words.IN_FRONT : words.AT_THE_BACK);
  return (
    <div className="flex flex-wrap gap-1.5" data-laid-order="">
      <Tooltip label={words.IN_FRONT_HINT} side="top">
        <Button size="sm" data-laid-front="" aria-disabled={top} className={cn('flex-1', top && 'opacity-40')} onClick={() => !top && send('front')}>
          {words.BRING_TO_FRONT}
        </Button>
      </Tooltip>
      <Tooltip label={words.BEHIND_HINT} side="top">
        <Button size="sm" data-laid-back="" aria-disabled={bottom} className={cn('flex-1', bottom && 'opacity-40')} onClick={() => !bottom && send('back')}>
          {words.SEND_TO_BACK}
        </Button>
      </Tooltip>
      <RowSteps of={item.id} off={item.locked === true} variant="secondary" before={flushLaidKeys} />
    </div>
  );
}

/** Where a line's two ends are, each as a share of the picture's width and height. */
function LineEnds({ item }: { item: LaidItem }): ReactElement {
  const ends = laidLineEnds(item.box ?? FULL, item.points ?? ['w', 'e']);
  const field = (which: 'start' | 'end', axis: 'x' | 'y'): ReactElement => {
    const label = words.LINE_ENDS[which][axis];
    const end = which === 'start' ? ends[0] : ends[1];
    return (
      <Row key={`${which}-${axis}`} label={label}>
        <ScrubNumberField
          aria-label={label}
          value={Math.round(end[axis] * 1000) / 10}
          unit="%"
          step={1}
          min={0}
          max={100}
          onCommit={(value) => void changeItem(item.id, words.MOVE_LAID, (now) => moveLaidLineEnd(now, which, { ...end, [axis]: value / 100 }))}
        />
      </Row>
    );
  };
  return (
    <Group title={words.ENDS}>
      {field('start', 'x')}
      {field('start', 'y')}
      {field('end', 'x')}
      {field('end', 'y')}
    </Group>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-chrome-muted">{label}</span>
      <div className="w-28">{children}</div>
    </div>
  );
}

/** A row whose control takes the card's width, its label above it. */
function WideRow({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-chrome-muted">{label}</span>
      {children}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-1.5">
      <div className="text-[11px] font-medium text-chrome-fg">{title}</div>
      {children}
    </div>
  );
}

/** The fields of one laid item. */
export function LaidFields({ item }: { item: LaidItem }): ReactElement {
  const parts = laidParts();
  const end = useLaidEnd();
  const span = laidSpan(item, parts, end);
  const box = item.box ?? FULL;
  const stroke = item.kind === 'shape' && isStrokeShape(item.shape);
  const setBox = (next: LaidBox, said: string): void => void changeItem(item.id, words.MOVE_LAID, (now) => ({ ...now, box: fitBox(next) }), said);
  const sounds = item.kind === 'video' || item.kind === 'sound';
  const clockParts = useFilm((s) => s.clock?.parts ?? null);
  const drift = clockParts !== null && soundOutOfStep(item, clockParts);
  const record = useLaidRecord();
  const outWhy = item.kind === 'video' ? laidVideosLeftOutWhy(record.items, parts, isVideoAsset).get(item.id) : undefined;
  const whyId = useId();
  return (
    <fieldset
      disabled={item.locked === true}
      className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      data-laid-fields={item.id}
      aria-describedby={outWhy === undefined ? undefined : whyId}
    >
      {outWhy === undefined ? null : (
        <p id={whyId} data-laid-out-why={outWhy} className="m-0 text-xs text-chrome-fg">
          {outWhy === 'most' ? words.TOO_MANY_VIDEOS : words.TOO_MANY_AT_ONCE}
        </p>
      )}
      <Group title={words.TIMING}>
        <Row label={words.START}>
          <ScrubNumberField
            aria-label={words.START}
            value={span === null ? null : roundLaid(span.start)}
            unit="s"
            step={0.1}
            min={0}
            onCommit={(value) => void changeItem(item.id, words.RETIME_LAID, (now) => placeLaidAt(now, parts, value, laidLatestStart(parts, laidNow().items, now)), words.startsAt(value))}
          />
        </Row>
        <Row label={words.LENGTH}>
          <ScrubNumberField
            aria-label={words.LENGTH}
            value={span === null ? item.dur : roundLaid(span.end - span.start)}
            unit="s"
            step={0.1}
            min={0.1}
            max={laidDurationLimit(item)}
            onCommit={(value) => void changeItem(item.id, words.RETIME_LAID, (now) => setLaidDuration(now, value), words.lasts(value))}
          />
        </Row>
        {sounds ? (
          <>
            <Row label={words.FROM}>
              <ScrubNumberField
                aria-label={`${words.FROM}. ${words.FROM_HINT}`}
                value={item.from ?? 0}
                unit="s"
                step={0.1}
                min={0}
                onCommit={(value) => void changeItem(item.id, words.CHANGE_LAID, (now) => setLaidFrom(now, value))}
              />
            </Row>
            <Row label={words.VOLUME}>
              <ScrubNumberField
                aria-label={words.VOLUME}
                value={Math.round((item.level ?? 1) * 100)}
                unit="%"
                step={5}
                min={0}
                max={100}
                onCommit={(value) => void changeItem(item.id, words.CHANGE_LAID, (now) => setLaidLevel(now, value / 100))}
              />
            </Row>
          </>
        ) : null}
        {drift ? (
          <p className="text-[11px] text-chrome-muted" data-laid-drift="">
            {words.OUT_OF_STEP}
          </p>
        ) : null}
      </Group>
      {item.kind !== 'sound' && stroke ? <LineEnds item={item} /> : null}
      {item.kind !== 'sound' && !stroke ? (
        <Group title={words.FRAME}>
          {(
            [
              ['x', words.LEFT],
              ['y', words.TOP],
              ['w', words.WIDTH],
              ['h', words.HEIGHT],
            ] as const
          ).map(([key, label]) => (
            <Row key={key} label={label}>
              <ScrubNumberField
                aria-label={label}
                value={Math.round(box[key] * 1000) / 10}
                unit="%"
                step={1}
                onCommit={(value) => {
                  const next = { ...box, [key]: value / 100 };
                  setBox(next, key === 'x' || key === 'y' ? words.movedTo(next.x, next.y) : words.resizedTo(next.w, next.h));
                }}
              />
            </Row>
          ))}
          {item.kind === 'video' || item.kind === 'photo' ? (
            <WideRow label={words.SIZING}>
              <Segmented
                aria-label={words.SIZING}
                value={item.fit ?? 'cover'}
                options={[
                  { value: 'cover', label: words.FILL },
                  { value: 'contain', label: words.FIT },
                ]}
                onChange={(fit) => void changeItem(item.id, words.CHANGE_LAID, (now) => ({ ...now, fit }))}
              />
            </WideRow>
          ) : null}
        </Group>
      ) : null}
      <LaidCaptionRows item={item} off={item.locked === true} />
      <LaidDescRow item={item} />
      {item.kind !== 'sound' ? <OrderButtons item={item} /> : null}
      {item.kind === 'shape' ? (
        <Group title={words.APPEARANCE}>
          <Row label={words.COLOR}>
            <SelectInput<LaidInkRole>
              aria-label={words.COLOR}
              value={inkRole(item.ink)}
              options={LAID_INK_ROLES.map((role) => ({ value: role, label: words.INK_NAMES[role] }))}
              onChange={(ink) => void changeItem(item.id, words.CHANGE_LAID, (now) => ({ ...now, ink }))}
            />
          </Row>
          {!stroke ? (
            <WideRow label={words.STYLE}>
              <Segmented
                aria-label={words.STYLE}
                value={item.outline ? 'outline' : 'fill'}
                options={[
                  { value: 'fill', label: words.FILLED },
                  { value: 'outline', label: words.OUTLINED },
                ]}
                onChange={(style) =>
                  void changeItem(item.id, words.CHANGE_LAID, (now) => {
                    const next: LaidItem = { ...now };
                    if (style === 'outline') next.outline = true;
                    else delete next.outline;
                    return next;
                  })
                }
              />
            </WideRow>
          ) : null}
          {stroke || item.outline ? (
            <Row label={words.THICKNESS}>
              <ScrubNumberField
                aria-label={words.THICKNESS}
                value={Math.round((item.weight ?? 0.008) * 1000) / 10}
                unit="%"
                step={0.1}
                min={MIN_LAID_WEIGHT * 100}
                max={MAX_LAID_WEIGHT * 100}
                onCommit={(value) => void changeItem(item.id, words.CHANGE_LAID, (now) => ({ ...now, weight: Math.round(value * 10) / 1000 }))}
              />
            </Row>
          ) : null}
          {item.shape === 'rect' ? (
            <Row label={words.CORNERS}>
              <ScrubNumberField
                aria-label={words.CORNERS}
                value={Math.round((item.round ?? 0) * 100)}
                unit="%"
                step={1}
                min={0}
                max={MAX_LAID_ROUND * 100}
                onCommit={(value) => void changeItem(item.id, words.CHANGE_LAID, (now) => ({ ...now, round: value / 100 }))}
              />
            </Row>
          ) : null}
          <Row label={words.OPACITY}>
            <ScrubNumberField
              aria-label={words.OPACITY}
              value={Math.round((item.alpha ?? 1) * 100)}
              unit="%"
              step={5}
              min={MIN_LAID_ALPHA * 100}
              max={100}
              onCommit={(value) => void changeItem(item.id, words.CHANGE_LAID, (now) => ({ ...now, alpha: value / 100 }))}
            />
          </Row>
        </Group>
      ) : null}
      <TakeControls item={item} />
      <div className="flex items-center justify-between gap-2">
        {canRestore(item) ? (
          <button type="button" className="text-[12px] text-chrome-accent hover:underline" data-laid-restore="" onClick={() => restoreSound(item.id)}>
            {words.RESTORE_AUDIO}
          </button>
        ) : (
          <span />
        )}
        <IconButton
          label={words.deleteNamed(item.name ?? words.KIND_NAMES[item.kind])}
          icon={<Trash2 />}
          data-laid-delete=""
          onClick={() => {
            const said = isLaidTake(item) ? voiceWords.RECORDING_DELETED : words.deleted(item);
            if (changeLaid(words.DELETE_LAID, (record) => removeLaidItem(record, item.id), said) !== null) selectLaid(null);
          }}
        />
      </div>
    </fieldset>
  );
}

const CARD_WIDTH = 236;

/** Replace: a file put in the place of a laid photo (shown small) or video; none for what cannot be replaced. */
function ReplaceButton({ item }: { item: LaidItem }): ReactElement | null {
  const record = useLaidRecord();
  const file = useRef<HTMLInputElement>(null);
  const src = useFilm((s) => (item.kind === 'photo' ? (s.film?.assets.find((asset) => asset.name === item.asset)?.ref ?? null) : null));
  const block = replaceBlock(item, record);
  if (block === null || (item.kind !== 'photo' && item.kind !== 'video')) return null;
  const kind = item.kind;
  const label = block ?? words.replaceLabel(kind);
  const off = block !== undefined;
  const pick = (): void => file.current?.click();
  return (
    <>
      <input
        ref={file}
        type="file"
        hidden
        accept={kind === 'video' ? VIDEO_FILE_ACCEPT : 'image/*'}
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (picked === undefined) return;
          if (kind === 'video') openReplaceVideo(item, picked);
          else void replaceMediaFile(picked, item);
        }}
      />
      {kind === 'photo' && src !== null ? (
        <Tooltip label={label} side="bottom">
          <button
            type="button"
            aria-label={label}
            disabled={off}
            data-laid-replace=""
            className="size-7 shrink-0 overflow-hidden rounded-md ring-1 ring-chrome-ring hover:ring-chrome-focus disabled:opacity-40"
            onClick={pick}
          >
            <img src={src} alt="" className="size-full object-cover" draggable={false} />
          </button>
        </Tooltip>
      ) : (
        <IconButton label={label} icon={<Film />} disabled={off} data-laid-replace="" onClick={pick} />
      )}
    </>
  );
}

/** The card over the picture, on the side away from the item. */
export function LaidCard({ item, size }: { item: LaidItem; size: { width: number; height: number } }): ReactElement {
  const box = item.box ?? FULL;
  const right = box.x + box.w / 2 < 0.5;
  const name = item.name ?? words.KIND_NAMES[item.kind];
  const room = useLaidPanelRoom();
  const captions = laidCaptionsAction(item);
  return (
    <div
      role="dialog"
      aria-label={name}
      data-laid-card={item.id}
      className="absolute flex flex-col gap-2 overflow-x-hidden overflow-y-auto rounded-xl bg-chrome p-3 text-chrome-fg shadow-chrome"
      style={{
        top: 8,
        width: CARD_WIDTH,
        maxHeight: Math.max(160, size.height - 16),
        pointerEvents: 'auto',
        ...(right ? { right: 8 } : { left: 8 }),
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          selectLaid(null);
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium">{name}</span>
        <div className="flex shrink-0 items-center gap-0.5">
          <ReplaceButton item={item} />
          {room ? <IconButton label={words.EDIT_IN_PANEL} icon={<PanelRight />} data-laid-to-panel="" onClick={() => editInPanel(true)} /> : null}
          <IconButton label={words.CLOSE} icon={<X />} data-laid-close="" onClick={() => selectLaid(null)} />
        </div>
      </div>
      <LaidFields item={item} />
      {room && captions !== null ? (
        <Button size="sm" variant="secondary" data-laid-captions="" onClick={captions.go}>
          {captions.label}
        </Button>
      ) : null}
    </div>
  );
}

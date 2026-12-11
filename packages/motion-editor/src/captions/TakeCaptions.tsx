import type { ReactElement } from 'react';
import { CaseSensitive, Trash2 } from 'lucide-react';
import { Button, toast } from '@openartifactsai/ui';
import { hasTakeWords, heardTakeAt, isLaidTake, laidVoiceOn, scriptOntoTakes, takeCaptionsKey, visibleCaptionIndices, withoutTakeWords, type LaidItem, type LaidRecord } from '@openartifactsai/motion-core';
import { pause } from '../engine/actions.ts';
import { changeLaid, laidBlock, laidNow, laidParts, useLaidParts, useLaidRecord } from '../laid/state.ts';
import { openTakeCaptions } from './open.ts';
import { takeCaptionList } from './scene-captions.ts';
import { usePlayback } from '../stores/playback.ts';
import { agentName, useWorking } from '../stores/working.ts';
import { useVoiceover } from '../voiceover/store.ts';
import { SceneCaptionRows } from './CaptionsSection.tsx';
import * as words from './words.ts';

/** Changes every take's words in one undo step, or says why it cannot. */
function changeTakeWords(make: (record: LaidRecord) => LaidRecord, said: string): void {
  if (laidBlock() !== null) {
    toast.add({ title: words.BUSY });
    return;
  }
  changeLaid(words.RECORDED_VOICE_CAPTIONS, make, said);
}

/** The agent's lines put onto the heard takes that have no words, or `null` when none would take any. */
function scriptOnto(record: LaidRecord): LaidRecord | null {
  const spoken = useVoiceover.getState().lines;
  return laidVoiceOn(record, 'agent') || spoken === null ? null : scriptOntoTakes(record, laidParts(), spoken);
}

/**
 * The words of the take heard at the playhead, as captions under the scene's own: edited like a scene's, with a way to
 * take them all away, or to start from the agent's script while its voice is muted.
 */
export function TakeCaptionRows({ off }: { off: boolean }): ReactElement | null {
  const record = useLaidRecord();
  const parts = useLaidParts();
  const time = usePlayback((s) => s.time);
  const spoken = useVoiceover((s) => s.lines);
  const busy = useWorking((s) => s.activity === 'working');
  if (!record.items.some(isLaidTake)) return null;
  const here = heardTakeAt(record, parts, time);
  if (here === null) return null;
  const locked = off || busy;
  const fromScript = !laidVoiceOn(record, 'agent') && spoken !== null && scriptOntoTakes(record, parts, spoken) !== null;
  const worded = hasTakeWords(record);
  const look = { variant: 'ghost', size: 'sm', 'aria-disabled': locked || undefined, title: locked ? words.BUSY : undefined, className: locked ? 'opacity-40 focus-visible:opacity-100' : undefined } as const;
  const agent = agentName();
  return (
    <SceneCaptionRows
      key={here.item.id}
      sceneId={takeCaptionsKey(here.item.id)}
      off={off}
      title={words.RECORDED_VOICE_CAPTIONS}
      foot={
        fromScript || worded ? (
          <>
            {fromScript ? (
              <Button
                {...look}
                data-take-script=""
                onClick={() => {
                  pause();
                  changeTakeWords((now) => scriptOnto(now) ?? now, words.agentScriptAdded(agent));
                }}
              >
                <CaseSensitive className="size-3.5" aria-hidden />
                {words.useAgentScript(agent)}
              </Button>
            ) : null}
            {worded ? (
              <Button
                {...look}
                data-take-words-off=""
                aria-label={words.REMOVE_ALL_RECORDED}
                onClick={() => {
                  pause();
                  changeTakeWords(withoutTakeWords, words.RECORDED_REMOVED);
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {words.REMOVE_ALL}
              </Button>
            ) : null}
          </>
        ) : null
      }
    />
  );
}

/** A take's captions action, for its card and its menu: Add or Edit captions; `null` while the take is not heard. */
export function takeCaptionsAction(item: LaidItem): { label: string; go: () => void } | null {
  if (!isLaidTake(item)) return null;
  const key = takeCaptionsKey(item.id);
  const list = takeCaptionList(key, laidNow(), laidParts());
  if (list === null) return null;
  const captioned = list.lines[visibleCaptionIndices(list.lines, list.clock.span)[0] ?? -1] !== undefined;
  return { label: captioned ? words.EDIT_CAPTIONS : words.ADD_CAPTIONS, go: () => void openTakeCaptions(key) };
}

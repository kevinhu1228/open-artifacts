import type { ReactElement } from 'react';
import { Card } from '@openartifactsai/editor-kit/react';
import { START_HEADING, START_LINE, STARTER_SIZES, type StarterSize } from '../lib/starter.ts';
import { addStarter } from '../services/first-artboard.ts';

/** The longer side of a size's page drawing, in px. */
const PAGE = 64;

/** A size's page in small: its shape, with bars where its heading, line and button go. */
function PageShape({ size }: { size: StarterSize }): ReactElement {
  const scale = PAGE / Math.max(size.w, size.h);
  const w = Math.round(size.w * scale);
  const h = Math.round(size.h * scale);
  const justify = size.justify === 'center' ? 'justify-center' : size.justify === 'flex-end' ? 'justify-end' : 'justify-start';
  return (
    <span aria-hidden="true" className={`flex flex-col gap-[3px] rounded-[4px] border border-chrome-line bg-white p-[6px] ${justify}`} style={{ width: w, height: h }}>
      <span className="h-[5px] w-3/4 rounded-full bg-chrome-fg/60" />
      <span className="h-[3px] w-1/2 rounded-full bg-chrome-fg/30" />
      {size.button ? <span className={`mt-[2px] h-[6px] rounded-[2px] bg-chrome-fg/60 ${size.button.align === 'stretch' ? 'w-full' : 'w-1/3'}`} /> : null}
      {size.body !== undefined ? <span className="mt-[2px] h-[8px] w-full rounded-[2px] bg-chrome-fg/20" /> : null}
    </span>
  );
}

/** On an empty canvas the viewer can edit: pick a size for the first artboard. */
export function StartCard(): ReactElement {
  return (
    <Card
      className="flex-col items-stretch gap-3 px-5 py-4"
      data-start-card=""
      role="group"
      aria-label={START_HEADING}
      // A press here is the card's, not the start of a canvas drag.
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="text-center">
        <div className="text-[14px] font-semibold">{START_HEADING}</div>
        <div className="text-[13px] text-chrome-muted">{START_LINE}</div>
      </div>
      <div className="flex items-end justify-center gap-2">
        {STARTER_SIZES.map((size, index) => (
          <button
            key={size.id}
            type="button"
            className="flex w-[84px] flex-col items-center gap-1.5 rounded-[8px] px-1 pt-2 pb-1.5 text-[12px] hover:bg-chrome-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-chrome-focus"
            data-first-size={size.id}
            {...(index === 0 ? { 'data-first-step': '' } : {})}
            onClick={() => addStarter(size.id)}
          >
            <span className="flex h-[64px] items-end">
              <PageShape size={size} />
            </span>
            {size.title}
          </button>
        ))}
      </div>
    </Card>
  );
}

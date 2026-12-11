/**
 * The Text styles section of the Theme tab: every look the deck's text wears,
 * each named by its role ("Body (2)") and drawn in its own face, with its
 * typeface, weight, size, line height and letter spacing. A change applies to
 * every element wearing that style, as one undo step.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { Collapsible } from '@base-ui/react/collapsible';
import { ChevronRight } from 'lucide-react';
import type { DeckFace, Slide } from '@openartifactsai/slides-core';
import { changeSlides } from '../services/commands.ts';
import { familyStack } from '../services/theme/theme.ts';
import { variantKey, parseVariantKey } from '../lib/fonts.ts';
import {
  deckTextStyles,
  faceName,
  restyleText,
  textStyleDetail,
  textStyleName,
  textStylesCount,
  textStyleSummary,
  textStyleTitle,
  type DeckTextStyle,
  type TextStylePatch,
} from '../lib/text-styles.ts';
import { NumberInput, Row, Section, SelectInput } from './properties/kit.tsx';

const DEFAULT_FAMILY = '\u0000default';
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

/** The Text styles section, for the editable slides `entries`. */
export function TextStyles({ entries, faces, disabled }: { entries: readonly { id: string; slide: Slide }[]; faces: Record<string, DeckFace>; disabled: boolean }): ReactNode {
  const styles = useMemo(() => deckTextStyles(entries.map((entry) => entry.slide)), [entries]);
  const families = useMemo(() => {
    const out = new Map<string, string>();
    for (const face of Object.values(faces)) if (!out.has(face.family.toLowerCase())) out.set(face.family.toLowerCase(), face.family);
    return out;
  }, [faces]);
  const familyLabel = (family: string): string => (family ? (families.get(family.toLowerCase()) ?? family) : 'Default font');
  if (styles.length === 0) return null;
  const change = (style: DeckTextStyle & { key: string }, patch: TextStylePatch): void => {
    changeSlides(
      entries.map((entry) => entry.id),
      'Text style',
      (slide) => restyleText(slide, style.key, patch),
    );
  };
  return (
    <Section title="Text styles" collapsible summary={textStylesCount(styles.length)}>
      {styles.map((style) => (
        <StyleRow key={style.key} style={style} detail={textStyleDetail(style, styles, familyLabel)} families={families} familyLabel={familyLabel} disabled={disabled} onChange={(patch) => change(style, patch)} />
      ))}
    </Section>
  );
}

function StyleRow({
  style,
  detail,
  families,
  familyLabel,
  disabled,
  onChange,
}: {
  style: DeckTextStyle;
  detail: string[];
  families: Map<string, string>;
  familyLabel: (family: string) => string;
  disabled: boolean;
  onChange: (patch: TextStylePatch) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const familyOptions = [
    { value: DEFAULT_FAMILY, label: 'Default font' },
    ...[...families].map(([key, family]) => ({ value: key, label: family })),
    ...(style.family && !families.has(style.family.toLowerCase()) ? [{ value: style.family.toLowerCase(), label: style.family }] : []),
  ];
  const faceOptions = WEIGHTS.flatMap((weight) => [false, true].map((italic) => ({ value: variantKey({ weight, italic }), label: faceName({ fontWeight: weight, italic }) })));
  const preview = {
    fontFamily: style.family || undefined,
    fontWeight: style.fontWeight,
    fontStyle: style.italic ? 'italic' : 'normal',
    letterSpacing: style.letterSpacing ? `${style.letterSpacing / 2}px` : undefined,
    textTransform: style.textTransform === 'none' ? undefined : style.textTransform,
  } as const;
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} data-text-style={style.id}>
      <h4 className="text-[13px]">
        <Collapsible.Trigger className="group flex min-h-9 w-full items-center gap-2 py-1.5 pl-4 pr-3 text-left outline-none hover:bg-chrome-hover focus-visible:bg-chrome-hover">
          <span className="min-w-0 flex-1 truncate">
            <span aria-hidden className="text-[15px] leading-[1.3] text-chrome-fg" style={preview}>
              {textStyleName(style)}
            </span>
            <span className="sr-only">{textStyleTitle(style, detail)}</span>
          </span>
          <span aria-hidden className="shrink-0 truncate text-[11px] text-chrome-muted">
            {textStyleSummary(style, detail)}
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-chrome-muted transition-transform group-data-[panel-open]:rotate-90" strokeWidth={1.5} />
        </Collapsible.Trigger>
      </h4>
      <Collapsible.Panel className="flex min-w-0 flex-col pb-2">
        <Row label="Font">
          <SelectInput<string>
            aria-label="Font"
            value={style.family ? style.family.toLowerCase() : DEFAULT_FAMILY}
            options={familyOptions}
            disabled={disabled}
            onChange={(value) => onChange({ stack: value === DEFAULT_FAMILY ? '' : familyStack(families.get(value) ?? value) })}
          />
        </Row>
        <Row label="Weight">
          <SelectInput<string>
            aria-label="Weight"
            value={variantKey({ weight: style.fontWeight, italic: style.italic })}
            options={faceOptions}
            disabled={disabled}
            onChange={(value) => {
              const face = parseVariantKey(value);
              if (face) onChange({ fontWeight: face.weight, italic: face.italic });
            }}
          />
        </Row>
        <Row label="Size">
          <NumberInput label="Size" value={style.fontSize} min={8} max={400} unit="px" disabled={disabled} onCommit={(value) => value !== null && onChange({ fontSize: value })} />
        </Row>
        <Row label="Line height">
          <NumberInput label="Line height" value={style.lineHeight} min={0.5} max={4} step={0.05} disabled={disabled} onCommit={(value) => value !== null && onChange({ lineHeight: value })} />
        </Row>
        <Row label="Letter spacing">
          <NumberInput label="Letter spacing" title="Letter spacing (px)" value={style.letterSpacing} min={-24} max={32} unit="px" disabled={disabled} onCommit={(value) => value !== null && onChange({ letterSpacing: value })} />
        </Row>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

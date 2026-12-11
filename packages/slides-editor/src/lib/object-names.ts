/**
 * The words a screen reader hears for an object on the slide: what kind of
 * thing it is, what it holds, where it sits among its neighbours, and
 * whether it is locked ("Image, no alt text, 2 of 5", "Heading, “Q3 plan”").
 */

import { contextKind, isDecorative, isUndescribed, nodeText, SHAPE_LABELS, truncate, VIDEO_PROVIDER_LABELS, type SlideNode } from '@openartifactsai/slides-core';

/** The kinds an object is named by. */
export type ObjectKind = 'heading' | 'text' | 'video' | 'image' | 'icon' | 'shape' | 'web embed' | 'table' | 'group' | 'layered group' | 'spacer';

const KIND_NAMES: Record<ObjectKind, string> = {
  heading: 'Heading',
  text: 'Text',
  video: 'Video',
  image: 'Image',
  icon: 'Icon',
  shape: 'Shape',
  'web embed': 'Web embed',
  table: 'Table',
  group: 'Group',
  'layered group': 'Layered group',
  spacer: 'Spacer',
};

/** Quoted words run this long at most. */
const QUOTE_MAX = 60;

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
const quote = (text: string): string => `“${truncate(text, QUOTE_MAX)}”`;
const counted = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What kind of object `node` is. */
export function objectKind(node: SlideNode): ObjectKind {
  switch (node.kind) {
    case 'text':
      return node.tag === 'p' ? 'text' : 'heading';
    case 'list':
    case 'textbox':
      return 'text';
    case 'image':
      return node.video ? 'video' : 'image';
    case 'svg':
      return 'image';
    case 'icon':
      return 'icon';
    case 'shape':
    case 'connector':
    case 'rule':
      return 'shape';
    case 'embed':
      return 'web embed';
    case 'table':
      return 'table';
    case 'box': {
      const kind = contextKind(node);
      if (kind === 'spacer') return 'spacer';
      if (kind === 'overlay' && !node.group) return 'layered group';
      return 'group';
    }
  }
}

/** A box lays its children out side by side (a flex box without a direction is a row). */
function flowsInRow(style: Readonly<Record<string, string | undefined>>): boolean {
  return (style['flex-direction'] ?? (style['display'] === 'flex' ? 'row' : 'column')).trim().startsWith('row');
}

/** The first words inside a group, if any. */
function firstWords(nodes: readonly SlideNode[]): string | undefined {
  for (const node of nodes) {
    if (node.kind === 'box') {
      const inner = firstWords(node.children);
      if (inner) return inner;
      continue;
    }
    if (node.kind === 'text' || node.kind === 'list' || node.kind === 'textbox' || node.kind === 'shape') {
      const text = squash(nodeText(node));
      if (text) return text;
    }
  }
  return undefined;
}

/** What `node` holds, in words; empty when there is nothing to say. */
export function objectContent(node: SlideNode): string {
  switch (node.kind) {
    case 'text':
    case 'list':
    case 'textbox': {
      const text = squash(nodeText(node));
      return text === '' ? 'Empty' : quote(text);
    }
    case 'image': {
      const alt = squash(node.alt ?? '');
      if (alt === '' && node.video?.link) return VIDEO_PROVIDER_LABELS[node.video.link.provider];
      const bare = alt === '' && !isDecorative(node) && Boolean(node.src) && !node.video;
      if (isUndescribed(node) || bare) return 'no alt text';
      if (isDecorative(node)) return 'decorative';
      return alt === '' ? 'No description' : quote(alt);
    }
    case 'svg':
      return 'No description';
    case 'icon':
      return node.name.replace(/-/g, ' ') || 'Unnamed';
    case 'shape': {
      const text = squash(nodeText(node));
      return text ? `${SHAPE_LABELS[node.shape]}, ${quote(text)}` : SHAPE_LABELS[node.shape];
    }
    case 'connector':
      return 'Connector';
    case 'rule':
      return 'Line';
    case 'embed':
      return 'Interactive content';
    case 'table': {
      const columns = Math.max(0, ...node.rows.map((row) => row.cells.length));
      return `${counted(node.rows.length, 'row', 'rows')}, ${counted(columns, 'column', 'columns')}`;
    }
    case 'box': {
      const kind = contextKind(node);
      if (kind === 'spacer') return '';
      const stops = node.children.filter((child) => contextKind(child) !== 'spacer').length;
      let shape: string;
      if (node.group) shape = counted(node.children.length, 'object', 'objects');
      else if (kind === 'grid') shape = `Grid of ${stops}`;
      else if (kind === 'overlay') shape = `Stack of ${counted(stops, 'layer', 'layers')}`;
      else shape = flowsInRow(node.style) ? `Row of ${stops}` : `Column of ${stops}`;
      const text = firstWords(node.children);
      return text === undefined ? shape : `${shape}, ${quote(text)}`;
    }
  }
}

/** Where an object sits among the objects at its level (index from 0). */
export interface ObjectPlace {
  index: number;
  count: number;
}

/** The name of `node`: kind, content, place and lock. */
export function objectName(node: SlideNode, place: ObjectPlace | null, locked: boolean): string {
  const kind = KIND_NAMES[objectKind(node)];
  const content = objectContent(node);
  const name = content === '' ? kind : place === null ? `${kind}, ${content}` : `${kind}, ${content}, ${place.index + 1} of ${place.count}`;
  return locked ? `${name}, locked` : name;
}

/** Said when several objects are selected: how many, then the one just reached. */
export function selectedObjectsWords(count: number, name: string): string {
  return count > 1 ? `${count} objects selected; ${name}` : name;
}

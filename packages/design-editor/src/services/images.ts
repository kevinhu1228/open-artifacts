import { MAX_PLACED_IMAGES, placedFirstNotice, unopenableFormat, unopenableNotice } from '../lib/host-paste.ts';
import { escapeAttribute } from '@openartifactsai/dc';
import { toast } from '@openartifactsai/ui';
import { addNote, edit } from './commands.ts';
import { useDocument } from '../state/document.ts';
import { session } from './session.ts';
import { isLockedObject } from '@openartifactsai/design-core';
import { refuseLocked } from './locks.ts';

/** Uploads dropped or pasted images and places them on the canvas or inside the target artboard. */
export async function placeImages(files: readonly File[], at: { x: number; y: number }, board?: string): Promise<void> {
  const { assets } = session();
  if (!assets) {
    toast.add({ title: 'Images cannot be added here', description: 'This host does not accept uploads.' });
    return;
  }
  // Nothing is dropped into a locked artboard.
  if (board && isLockedObject(useDocument.getState().canvas.boards[board])) {
    refuseLocked();
    return;
  }
  // A handful at a time: more than that, the first ones are placed and the notice says so.
  // HEIC and TIFF pictures can't be drawn by the browser: they are named, not placed.
  const format = files.map(unopenableFormat).find((found) => found !== undefined);
  if (format) toast.add({ title: unopenableNotice(format) });
  const images = files.filter((file) => file.type.startsWith('image/') && !unopenableFormat(file));
  if (images.length > MAX_PLACED_IMAGES) toast.add({ title: placedFirstNotice(MAX_PLACED_IMAGES) });
  let offset = 0;
  for (const file of images.slice(0, MAX_PLACED_IMAGES)) {
    const refusal = isSvgFile(file) ? await svgRefusal(file) : null;
    if (refusal) {
      toast.add({ title: refusal });
      continue;
    }
    try {
      const record = await assets.upload(file, { name: file.name });
      const size = await imageSize(file);
      const scale = Math.min(1, 480 / Math.max(size.width, size.height));
      const w = Math.round(size.width * scale), h = Math.round(size.height * scale);
      const entry = board && useDocument.getState().canvas.boards[board];
      if (board && entry) {
        const x = Math.round(at.x + offset - entry.x), y = Math.round(at.y + offset - entry.y);
        const html = `<img src="${escapeAttribute(record.url)}" alt="${escapeAttribute(file.name)}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;object-fit:contain">`;
        edit(board, { kind: 'insert', target: null, position: 'last-child', html }, { selectCreated: true });
      } else {
        addNote('image', { x: at.x + offset, y: at.y + offset }, { src: record.url, alt: file.name, w, h });
      }
      offset += 24;
    } catch (error) {
      toast.add({ title: `Could not upload ${file.name}`, description: error instanceof Error ? error.message : String(error) });
    }
  }
}

/** Said when an SVG file can't be drawn as a picture, or its drawing reaches outside it (embedded web content). */
export const SVG_UNREADABLE = 'This SVG couldn’t be read as an image. Try a PNG or JPEG instead.';
/** Said when an SVG file doesn't draw within {@link SVG_READ_MS}. */
export const SVG_SLOW = 'Reading this SVG took too long. Try a PNG or JPEG instead.';
/** How long an SVG file may take to draw. */
const SVG_READ_MS = 20_000;

function isSvgFile(file: Blob): boolean {
  return file.type.split(';')[0]!.trim().toLowerCase() === 'image/svg+xml';
}

/**
 * Why an SVG file can't be placed: it doesn't draw, draws too slowly, or
 * draws what a page can't read back (a canvas it is drawn on is tainted).
 * Null when it reads as a picture.
 */
async function svgRefusal(file: Blob): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    const drawn = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => resolve(SVG_SLOW), SVG_READ_MS);
      image.onload = () => {
        clearTimeout(timer);
        resolve(null);
      };
      image.onerror = () => {
        clearTimeout(timer);
        resolve(SVG_UNREADABLE);
      };
      image.src = url;
    });
    if (drawn) return drawn;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, 1, 1);
    try {
      context.getImageData(0, 0, 1, 1);
    } catch {
      return SVG_UNREADABLE;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Natural size of an image file. */
function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth || 320, height: image.naturalHeight || 240 });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      resolve({ width: 320, height: 240 });
      URL.revokeObjectURL(url);
    };
    image.src = url;
  });
}

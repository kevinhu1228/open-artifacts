/**
 * Pictures and clips: uploading (pictures are downscaled to a 2560px long
 * edge first; clips over 32 MB are re-encoded in the page), and placing up
 * to six files on the current slide at once.
 */

import { LIMITS, forNewPicture, newImage, parseVideoUrl, pinNode, round2, setImageSource, setVideo, SLIDE_HEIGHT, SLIDE_WIDTH, type ImageNode, type NodePath, type Rect, type SlideNode, type VideoSpec } from '@openartifactsai/slides-core';
import { drawScaled } from '@openartifactsai/export-kit';
import { errorToast, toast } from '@openartifactsai/ui';
import { announce } from '@openartifactsai/editor-kit';
import { changeCurrent, centeredRect, currentSlide, insertPinned } from './commands.ts';
import { maybeSession, resolveSrc, session } from './session.ts';
import { exportFileName, saveExport } from './export/files.ts';
import { dataUrlBlob, downloadBase, downloadFailedWords, mediaExtension, type MediaDownload } from '../lib/media-download.ts';
import { nodeAt, updateNodeAt, videoThumbnailUrl } from '@openartifactsai/slides-core';
import { isArtifactError } from '@openartifactsai/runtime';
import { canShrinkVideos, EncoderMissing, queueShrink, ShrinkCancelled, ShrinkFailed, shrinkFailureMessage, setVideoLimit } from '@openartifactsai/editor-kit/video-shrink';
import {
  clipRefusalWords,
  COMPRESSED_COPY,
  couldNotAdd,
  GIF_MAX_BYTES,
  GIF_STILL,
  isClipKind,
  isQuickTime,
  KEPT_IMAGE_TYPES,
  patchyPhotoFormat,
  PICK_IMAGE,
  PICK_IMAGE_FOR_VIDEO,
  PICK_VIDEO,
  playableQuickTimeHeader,
  STILL_UPLOADING,
  unopenedPhotoWords,
  type ClipRefusal,
} from '../lib/media-words.ts';

/** Picture types the deck takes: kept as they are, or stored as a compressed copy. */
const IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp|svg\+xml|bmp|avif|hei[cf]|tiff)$/;
const IMAGE_NAME = /\.(png|jpe?g|gif|webp|svg|bmp|avif|hei[cf]|tiff?)$/i;

/** A refusal with the words to show for it. */
export class MediaRefusal extends Error {
  constructor(
    message: string,
    readonly video: boolean,
  ) {
    super(message);
    this.name = 'MediaRefusal';
  }
}

/** Replacements still uploading, by node. */
const replacing = new Set<string>();

/** An uploaded file and its natural size. */
export interface Uploaded {
  src: string;
  width: number;
  height: number;
  /** For a clip: the uploaded poster frame. */
  poster?: string;
  /** For a clip: shrinking it lost its sound. */
  muted?: boolean;
}

/** True for a file the deck can place. */
export function isPlaceable(file: File): boolean {
  return IMAGE_TYPES.test(file.type) || IMAGE_NAME.test(file.name) || isVideoFile(file);
}

/** True for a clip. */
export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || isClipKind(file);
}

/** Loads a picture to read its size (and draw it). */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The picture could not be read.'));
    image.src = url;
  });
}

/** Downscales a raster picture whose long edge exceeds the limit. Keeps the type where it can. */
async function downscale(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth || 1;
    const height = image.naturalHeight || 1;
    const edge = Math.max(width, height);
    // SVG and GIF stay as they are (vector / animation).
    if (edge <= LIMITS.imageEdge || /svg|gif/.test(file.type)) return { blob: file, width, height };
    const canvas = drawScaled(image, width, height, LIMITS.imageEdge / edge, { minSide: 0 });
    if (!canvas) throw new Error('The picture could not be drawn.');
    const type = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
    return { blob: blob ?? file, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The video cap in whole megabytes, as messages say it. */
const VIDEO_MB = Math.round(LIMITS.videoBytes / (1024 * 1024));

/** Uploads a picture. */
export async function uploadImage(file: File): Promise<Uploaded> {
  const assets = session().assets;
  if (!assets) throw new MediaRefusal('Uploads aren’t available in this view.', false);
  const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
  const kept = KEPT_IMAGE_TYPES.test(file.type);
  const limit = assets.maxBytes ?? 20 * 1024 * 1024;
  const still = gif && file.size > GIF_MAX_BYTES;
  let compressed = !kept;
  let picture: { blob: Blob; width: number; height: number };
  try {
    picture = still || !kept ? await stillCopy(file) : await downscale(file);
    if (picture.blob.size > limit) {
      picture = await stillCopy(file);
      compressed = true;
    }
  } catch (error) {
    const format = patchyPhotoFormat(file);
    if (format) throw new MediaRefusal(unopenedPhotoWords(format), false);
    throw error;
  }
  if (still) toast.add({ title: GIF_STILL });
  else if (compressed) toast.add({ title: COMPRESSED_COPY });
  const record = await assets.upload(picture.blob, { name: file.name });
  return { src: record.url, width: picture.width, height: picture.height };
}

/** A JPEG (or PNG, for a picture with transparency) of the picture's first frame, within the long-edge limit. */
async function stillCopy(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth || 1;
    const height = image.naturalHeight || 1;
    const canvas = drawScaled(image, width, height, Math.min(1, LIMITS.imageEdge / Math.max(width, height)), { minSide: 0 });
    if (!canvas) throw new Error('The picture could not be drawn.');
    const type = /png|gif|webp|svg|avif|tiff/i.test(file.type) ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    if (!blob) throw new Error('The picture could not be drawn.');
    return { blob, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Reads a clip's size and a poster frame (as a JPEG). */
async function probeVideo(blob: Blob): Promise<{ width: number; height: number; duration: number; poster: Blob | null }> {
  const url = URL.createObjectURL(blob);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new MediaRefusal('probe_timeout', true)), 8000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new MediaRefusal('unplayable', true));
      };
    });
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    let poster: Blob | null = null;
    try {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        setTimeout(resolve, 1500);
      });
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, LIMITS.imageEdge / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
      poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    } catch {
      poster = null;
    }
    return { width, height, duration: video.duration || 0, poster };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uploads a clip (compressing it first when it is over the limit) and its poster frame. */
export async function uploadVideo(file: File, replacingClip = false): Promise<Uploaded> {
  const refuse = (reason: ClipRefusal): MediaRefusal => new MediaRefusal(clipRefusalWords(reason, replacingClip, VIDEO_MB), true);
  const assets = session().assets;
  if (!assets) throw refuse('unavailable');
  if (!isClipKind(file)) throw refuse('unsupported_type');
  if (isQuickTime(file) && !playableQuickTimeHeader(new Uint8Array(await file.slice(0, 12).arrayBuffer()))) throw refuse('old_quicktime');
  let probe: Awaited<ReturnType<typeof probeVideo>>;
  try {
    probe = await probeVideo(file);
  } catch (error) {
    if (error instanceof MediaRefusal) throw refuse(error.message === 'probe_timeout' ? 'probe_timeout' : 'unplayable');
    throw error;
  }
  let data: Blob = file;
  let muted = false;
  if (file.size > LIMITS.videoBytes) {
    // Over the limit: the shared queue shrinks it in a worker (its notice shows the progress).
    setVideoLimit(LIMITS.videoBytes);
    if (!canShrinkVideos()) throw refuse('too_large');
    const ticket = queueShrink(file);
    try {
      const shrunk = await ticket.result;
      data = shrunk.file;
      muted = shrunk.sound !== 'kept';
      if (shrunk.sound === 'dropped') toast.add({ title: shrinkFailureMessage('sound-dropped'), timeout: 0 });
    } catch (error) {
      if (error instanceof ShrinkCancelled) throw new MediaRefusal('', false);
      if (error instanceof ShrinkFailed) throw new MediaRefusal(shrinkFailureMessage(error.failure), true);
      if (error instanceof EncoderMissing) throw new MediaRefusal(error.message, true);
      throw refuse('failed');
    } finally {
      ticket.placed();
    }
  }
  let record: Awaited<ReturnType<typeof assets.upload>>;
  try {
    record = await assets.upload(data, { name: file.name });
  } catch (error) {
    throw refuse(uploadRefusal(error));
  }
  const poster = probe.poster ? (await assets.upload(probe.poster, { name: `${file.name}.jpg` })).url : undefined;
  return { src: record.url, width: probe.width, height: probe.height, ...(poster ? { poster } : {}), ...(muted ? { muted } : {}) };
}

/** Why an upload was refused, from the host's error. */
function uploadRefusal(error: unknown): ClipRefusal {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'quota';
  if (isArtifactError(error, 'not_granted') || isArtifactError(error, 'not_writer')) return 'unavailable';
  if (isArtifactError(error, 'invalid') && /large|size|bytes/i.test(error.message)) return 'too_large';
  return 'failed';
}

/** Fits (w, h) inside (maxW, maxH), keeping the aspect. */
function fitSize(w: number, h: number, maxW: number, maxH: number): { w: number; h: number } {
  const scale = Math.min(1, maxW / w, maxH / h);
  return { w: round2(w * scale), h: round2(h * scale) };
}

/** A pinned picture / clip node for an upload, centered at `at` (slide px). */
function nodeFor(upload: Uploaded, video: boolean, at: { x: number; y: number }, n: number): ImageNode {
  const size = fitSize(upload.width, upload.height, 1200, 760);
  const rect: Rect = {
    x: round2(Math.max(0, Math.min(SLIDE_WIDTH - size.w, at.x - size.w / 2 + n * 32))),
    y: round2(Math.max(0, Math.min(SLIDE_HEIGHT - size.h, at.y - size.h / 2 + n * 32))),
    ...size,
  };
  if (!video) return newImage(rect, upload.src);
  return setVideo(newImage(rect, upload.poster), placedClip(upload, true));
}

/**
 * The clip a person places: with sound (unless it has none to keep), waiting
 * for a click, played once. `fresh` is false when it replaces a clip, whose
 * start and loop stay.
 */
function placedClip(upload: Uploaded, fresh: boolean, muted = upload.muted === true): VideoSpec {
  return {
    src: upload.src,
    sound: muted ? undefined : true,
    ...(fresh ? { startOnClick: true, loop: false } : {}),
    ...(upload.poster ? { still: 'clip' } : {}),
  };
}

/**
 * Places files on the current slide (at most six at once), centered at `at`
 * (slide px; default the slide center). Unsupported files are reported.
 */
export async function placeFiles(files: readonly File[], at: { x: number; y: number } = { x: SLIDE_WIDTH / 2, y: SLIDE_HEIGHT / 2 }, alt = ''): Promise<void> {
  if (!currentSlide()) return;
  const placeable = files.filter(isPlaceable);
  if (placeable.length < files.length) toast.add({ title: 'Some files were skipped', description: 'Pictures (PNG, JPEG, GIF, WebP, SVG) and clips (MP4, MOV, WebM) can be placed.' });
  if (placeable.length > LIMITS.insertImages) toast.add({ title: `Placing the first ${LIMITS.insertImages} files` });
  const chosen = placeable.slice(0, LIMITS.insertImages);
  if (chosen.length === 0) return;
  const pending = toast.add({ title: chosen.length === 1 ? 'Uploading…' : `Uploading ${chosen.length} files…`, timeout: 0 });
  const nodes: SlideNode[] = [];
  try {
    for (const [i, file] of chosen.entries()) {
      try {
        const video = isVideoFile(file);
        const upload = video ? await uploadVideo(file) : await uploadImage(file);
        const node = nodeFor(upload, video, at, i);
        // A lone picture pasted with alt text keeps it.
        nodes.push(alt && !video && chosen.length === 1 ? setImageSource(node, upload.src, alt) : node);
      } catch (error) {
        refused(file, error);
      }
    }
  } finally {
    toast.close(pending);
  }
  insertPinned(nodes.length === 1 ? 'Add picture' : `Add ${nodes.length} pictures`, nodes);
}

/** Says why a file could not go in. */
function refused(file: File, error: unknown): void {
  // A shrink the person cancelled says nothing.
  if (error instanceof MediaRefusal && error.message === '') return;
  const video = error instanceof MediaRefusal ? error.video : isVideoFile(file);
  errorToast({ title: couldNotAdd(video), description: error instanceof Error ? error.message : String(error) });
}

/**
 * Replaces the picture (or, from the video picker, the clip) of the image at
 * `path`, keeping its frame. A clip goes in only from the video picker of a
 * clip; a picture never from it.
 */
export async function replaceImage(path: NodePath, file: File, picker: 'image' | 'video' = 'image'): Promise<void> {
  const slide = currentSlide();
  const node = slide ? nodeAt(slide, path) : undefined;
  if (!slide || node?.kind !== 'image') return;
  const key = `${slide.id}:${path.join('.')}`;
  if (replacing.has(key)) {
    toast.add({ title: STILL_UPLOADING });
    return;
  }
  const video = isVideoFile(file);
  if (video && (picker !== 'video' || node.video?.src === undefined)) {
    toast.add({ title: node.video?.src !== undefined ? PICK_IMAGE_FOR_VIDEO : PICK_IMAGE });
    return;
  }
  if (!video && picker === 'video') {
    toast.add({ title: PICK_VIDEO });
    return;
  }
  replacing.add(key);
  try {
    const upload = video ? await uploadVideo(file, true) : await uploadImage(file);
    changeCurrent(video ? 'Replace clip' : 'Replace picture', (slide) =>
      updateNodeAt(slide, path, (node) => {
        if (node.kind !== 'image') return node;
        const fresh = forNewPicture(node);
        if (!video) return setImageSource(setVideo(fresh, null), upload.src, fresh.alt);
        // A clip that was muted stays muted; its start and loop carry over.
        const was = node.video?.src !== undefined ? node.video : undefined;
        const clip = placedClip(upload, was === undefined, upload.muted === true || (was !== undefined && was.sound !== true));
        return setVideo(setImageSource(fresh, upload.poster, fresh.alt), { ...clip, link: undefined, ...(was ? { startOnClick: was.startOnClick, loop: was.loop, delay: was.delay } : {}) });
      }),
    );
    announce(video ? 'Video replaced' : 'Image replaced');
  } catch (error) {
    refused(file, error);
  } finally {
    replacing.delete(key);
  }
}

/** Sets a custom poster frame for the clip at `path`. */
export async function replacePoster(path: NodePath, file: File): Promise<void> {
  try {
    const upload = await uploadImage(file);
    changeCurrent('Set clip cover', (slide) =>
      updateNodeAt(slide, path, (node) => (node.kind === 'image' ? setVideo(setImageSource(node, upload.src, node.alt), { still: 'custom' }) : node)),
    );
  } catch (error) {
    errorToast({ title: 'The cover could not be set', description: error instanceof Error ? error.message : String(error) });
  }
}

/** Uploads `blob` as the clip cover of the image at `path`. */
async function setPosterBlob(path: NodePath, blob: Blob, still: string, label: string): Promise<void> {
  const upload = await uploadImage(new File([blob], 'cover.jpg', { type: blob.type || 'image/jpeg' }));
  changeCurrent(label, (slide) => updateNodeAt(slide, path, (node) => (node.kind === 'image' ? setVideo(setImageSource(node, upload.src, node.alt), { still }) : node)));
}

/**
 * Uses a frame of the uploaded clip at `path` as its cover: the frame at
 * `seconds` (clamped to the clip's length).
 */
export async function posterFromClip(path: NodePath, seconds = 0.5): Promise<void> {
  const slide = currentSlide();
  const node = slide ? nodeAt(slide, path) : undefined;
  const src = node?.kind === 'image' ? node.video?.src : undefined;
  if (!src) return;
  try {
    const response = await fetch(resolveSrc(src));
    if (!response.ok) throw new Error(`The clip could not be read (${response.status}).`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      video.src = url;
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error('The clip could not be read.'));
      });
      video.currentTime = Math.max(0, Math.min(seconds, (video.duration || 1) - 0.05));
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        setTimeout(resolve, 1500);
      });
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, LIMITS.imageEdge / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
      const poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
      if (!poster) throw new Error('The frame could not be captured.');
      await setPosterBlob(path, poster, 'clip', 'Use clip frame as cover');
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    errorToast({ title: 'The cover could not be set', description: error instanceof Error ? error.message : String(error) });
  }
}

/** Uses the hosting site's thumbnail as the cover of the linked clip at `path`. */
export async function posterFromSite(path: NodePath): Promise<void> {
  const slide = currentSlide();
  const node = slide ? nodeAt(slide, path) : undefined;
  const link = node?.kind === 'image' ? node.video?.link : undefined;
  const url = link ? videoThumbnailUrl(link) : null;
  if (!url) {
    toast.add({ title: "This site doesn't offer a thumbnail", description: 'Choose a picture for the cover instead.' });
    return;
  }
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error(`The thumbnail could not be loaded (${response.status}).`);
    await setPosterBlob(path, await response.blob(), 'site', "Use site's thumbnail as cover");
  } catch (error) {
    errorToast({ title: 'The thumbnail could not be loaded', description: error instanceof Error ? error.message : 'Choose a picture for the cover instead.' });
  }
}

/**
 * Adds a hosted clip from its link (YouTube, Vimeo, Loom, Google Drive).
 * Returns false when the link is not one of those.
 */
export function insertVideoLink(url: string, path?: NodePath): boolean {
  const link = parseVideoUrl(url.trim());
  if (!link) return false;
  if (path) {
    const slide = currentSlide();
    const node = slide ? nodeAt(slide, path) : undefined;
    if (node?.kind === 'image') {
      changeCurrent('Set video link', (s) => updateNodeAt(s, path, (n) => (n.kind === 'image' ? setVideo(n, { link, src: undefined }) : n)));
      return true;
    }
  }
  const node = setVideo(pinNode({ kind: 'image', style: { 'object-fit': 'cover' } }, centeredRect(1120, 630)) as ImageNode, { link });
  insertPinned('Add video', [node]);
  return true;
}

/** Opens the file picker. */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** The pictures Media's Image picks. */
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';

/** Accept string of the picture / clip picker. */
export const MEDIA_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,video/mp4,video/quicktime,video/webm,.mov';

/** The clips Media's Video picks. */
export const VIDEO_ACCEPT = 'video/mp4,video/quicktime,video/webm,.mov';

/** Saves a picture or uploaded clip of the slide as a file; says so when it can't. */
export async function downloadMedia(item: MediaDownload): Promise<void> {
  try {
    const src = resolveSrc(item.src);
    let blob: Blob;
    if (src.startsWith('data:')) blob = dataUrlBlob(src);
    else {
      const response = await fetch(src, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(String(response.status));
      blob = await response.blob();
    }
    const extension = mediaExtension(blob.type);
    if (!extension) throw new Error('not a media file');
    await saveExport(exportFileName(downloadBase(item), extension), blob, maybeSession()?.downloads ?? null);
  } catch {
    errorToast({ title: downloadFailedWords(item.kind), description: 'Try again.' });
  }
}

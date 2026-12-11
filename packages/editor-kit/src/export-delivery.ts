/**
 * An export the host did not save. A refusal that is the person's lot (the host does not let them download here) is
 * said and nothing more; any other leaves the file with the person: the "Export ready" dialog lists it
 * ({@link useExportDelivery}), to download again or drag out of the window. The words each case gets live here too.
 * No DOM until a function that saves is called.
 */

import { create } from 'zustand';
import { isArtifactError, type DownloadsCapability } from '@openartifactsai/runtime';
import { browserDownload, saveFile, type SavedFile } from './downloads.ts';

/** Said when the host does not let this person download from the artifact. It is not a failure. */
export const DOWNLOADS_WITHHELD_MESSAGE = 'Downloads aren\u2019t available to you for this artifact.';

const DRAG_INSTEAD = 'Drag the file out of this window onto your desktop or a folder instead (Chrome or Edge; may not work in the desktop app).';

/** The words of the "Export ready" dialog and of what it says when a file is downloaded from it. */
export const DELIVERY_WORDS = {
  /** The dialog's title for `count` files. */
  title: (count: number): string => (count === 1 ? 'Export ready' : `${count} exports ready`),
  /** A file's size on its row. */
  size: (bytes: number): string => `${Math.max(1, Math.round(bytes / 1024))} KB`,
  download: 'Download',
  downloading: 'Downloading\u2026',
  dragOut: 'Drag out\u2026',
  dragTip: 'Drag this out of the window onto your desktop or a folder (Chrome or Edge; may not work in the desktop app).',
  dragInstead: DRAG_INSTEAD,
  /** The file was handed to the browser because the host has no save of its own. */
  saveFromHere: 'If the download didn\u2019t start, save it from here.',
  notSaved: 'The save didn\u2019t go through. Try Download again',
  tooLargeHere: 'This file is too large to download here',
  /** After a browser download from the dialog, which cannot tell whether it started. */
  noDownloadStarted: `If no download started: ${DRAG_INSTEAD}`,
  /** The host would not take a file this large; `bytes` are shown in MB, rounded up to a tenth. */
  hostTooLarge: (name: string, bytes: number): string => `This host wouldn\u2019t save ${name} at ${(Math.ceil((bytes / 1_048_576) * 10) / 10).toFixed(1)} MB.`,
} as const;

/** Why the host did not save a file. */
export type SaveRefusal =
  /** The host does not let this person download here. */
  | 'withheld'
  /** The host keeps no save of its own: the browser downloads the file. */
  | 'no_host_save'
  /** The host would not take a file this large. */
  | 'too_large'
  /** The save did not go through; asking again may work. */
  | 'not_saved';

/**
 * What a rejected `downloads.save` means for the person: a role the host does not let save (`not_writer`,
 * `not_granted`) is withheld; a host that serves no save (`unsupported`) leaves it to the browser; the only `invalid`
 * a save gets is a file over the host's size limit; anything else may go through when asked again.
 */
export function saveRefusal(error: unknown): SaveRefusal {
  if (!isArtifactError(error)) return 'not_saved';
  const code: string = error.code;
  if (code === 'not_writer' || code === 'not_granted') return 'withheld';
  if (code === 'unsupported') return 'no_host_save';
  if (code === 'invalid') return 'too_large';
  return 'not_saved';
}

/** One file of the "Export ready" dialog. */
export interface DeliveredFile {
  name: string;
  data: Blob;
  /** Why the host did not save it, the last time it was asked. */
  refusal: SaveRefusal;
  /** What the export could not do as asked, shown under the file. */
  warning?: string;
}

/** What the dialog says about its last file: a first line, and a second one with another way to get the file. */
export interface DeliveryNote {
  lead: string;
  hint?: string;
}

/** Why the host would never take this file, or `undefined` when asking it again may work. */
function lastingRefusal(file: DeliveredFile): string | undefined {
  if (file.refusal === 'withheld') return DOWNLOADS_WITHHELD_MESSAGE;
  if (file.refusal === 'too_large') return `${DELIVERY_WORDS.hostTooLarge(file.name, file.data.size)} ${DRAG_INSTEAD}`;
  return undefined;
}

/**
 * What the dialog says about `file`, the one handed over or refused last: on a touch screen, where nothing can be
 * dragged out, without the line about dragging.
 */
export function deliveryNote(file: DeliveredFile | null, touch: boolean): DeliveryNote | undefined {
  if (file === null) return undefined;
  if (file.refusal === 'no_host_save') return { lead: DELIVERY_WORDS.saveFromHere };
  if (file.refusal === 'not_saved') return touch ? { lead: DELIVERY_WORDS.notSaved } : { lead: DELIVERY_WORDS.notSaved, hint: DRAG_INSTEAD };
  const lasting = lastingRefusal(file);
  return lasting === undefined ? undefined : { lead: lasting };
}

/** Why a row's Download is off: the host saves files and would refuse this one again. */
export function downloadBlocked(file: DeliveredFile, hostSaves: boolean): string | undefined {
  return hostSaves ? lastingRefusal(file) : undefined;
}

/** Whether a row can be dragged out of the window: not when the host refused this person their downloads. */
export function canDragOut(file: DeliveredFile, hostRefused: boolean): boolean {
  return !hostRefused && file.refusal !== 'withheld';
}

/** What a failed Download from the dialog says. */
export function downloadFailedWords(refusal: 'too_large' | 'not_saved'): string {
  return refusal === 'too_large' ? DELIVERY_WORDS.tooLargeHere : DELIVERY_WORDS.notSaved;
}

/** The `DownloadURL` drag data that lets Chrome and Edge save a dragged file: `<type>:<name>:<url>`. */
export function dragDownloadData(type: string, name: string, url: string): string {
  return `${type || 'application/octet-stream'}:${name}:${url}`;
}

/** How a Download from the dialog went. */
export type DeliveryAnswer = 'saved' | SaveRefusal;

/** The "Export ready" dialog. */
export interface ExportDeliveryState {
  files: readonly DeliveredFile[];
  open: boolean;
  /** The file the dialog speaks of: the last handed over, or the last the host refused again. */
  last: DeliveredFile | null;
  /** The host's last answer to this person was a withheld download: nothing is offered for dragging out. */
  hostRefused: boolean;
  /** Opens the dialog with `file`; while it is open, the file joins the list in place of one of the same name. */
  handOver(file: DeliveredFile): void;
  /**
   * After a Download from the dialog: a saved file is done (the dialog closes when it was the only one), a withheld
   * one closes the dialog, any other refusal becomes the file's reason.
   */
  answered(file: DeliveredFile, answer: DeliveryAnswer): void;
  setOpen(open: boolean): void;
  /** The dialog is gone: a closed one forgets its files. */
  settled(): void;
  /** Keeps the host's last answer (`null`: it saved the file). A host with no save says nothing about the person. */
  heardHost(refusal: SaveRefusal | null): void;
}

export const useExportDelivery = create<ExportDeliveryState>()((set, get) => ({
  files: [],
  open: false,
  last: null,
  hostRefused: false,
  handOver: (file) => set((state) => ({ open: true, last: file, files: [...(state.open ? state.files.filter((each) => each.name !== file.name) : []), file] })),
  answered: (file, answer) => {
    const { files, last } = get();
    if (!files.includes(file)) return;
    if (answer === 'withheld') return set({ open: false });
    if (answer === 'saved') return set(files.length === 1 ? { open: false } : { last: last === file ? null : last });
    const refused: DeliveredFile = { ...file, refusal: answer };
    set({ last: refused, files: files.map((each) => (each === file ? refused : each)) });
  },
  setOpen: (open) => set({ open }),
  settled: () => {
    if (!get().open) set({ files: [], last: null });
  },
  heardHost: (refusal) => {
    if (refusal !== 'no_host_save') set({ hostRefused: refusal === 'withheld' });
  },
}));

/** A host save: the file saved, or why not. */
export type HostSaveAnswer = { saved: SavedFile } | { refusal: SaveRefusal };

/**
 * Saves `data` as {@link saveFile} does, telling a refusal by its kind instead of rejecting, and keeps the host's
 * answer for the dialog.
 */
export async function saveExport(downloads: DownloadsCapability | null | undefined, name: string, data: Blob, keepMs?: number): Promise<HostSaveAnswer> {
  try {
    const saved = await saveFile(downloads, name, data, keepMs);
    useExportDelivery.getState().heardHost(null);
    return { saved };
  } catch (error) {
    const refusal = saveRefusal(error);
    useExportDelivery.getState().heardHost(refusal);
    return { refusal };
  }
}

/**
 * Leaves a file the host did not save with the person: a host with no save of its own gets the browser to download
 * it first; either way the "Export ready" dialog opens with it. A withheld file is not handed over: the person is
 * told {@link DOWNLOADS_WITHHELD_MESSAGE} instead.
 */
export function handOverExport(file: DeliveredFile & { refusal: Exclude<SaveRefusal, 'withheld'> }, keepMs?: number): void {
  if (file.refusal === 'no_host_save') browserDownload(file.name, file.data, keepMs);
  useExportDelivery.getState().handOver(file);
}

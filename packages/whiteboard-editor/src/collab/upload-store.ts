/**
 * The upload placeholders the board shows: this page's uploads in
 * progress and those heard from other pages (`uploads.ts` keeps them up
 * to date).
 */

import { create } from 'zustand';
import type { HeardUploads, UploadBox } from './upload-wire.ts';

/** One of this page's uploads in progress. */
export interface OwnUpload extends UploadBox {
  /** The picture itself (an object URL), when known. */
  preview?: string;
}

interface UploadsState {
  /** This page's uploads in progress. */
  own: readonly OwnUpload[];
  /** Other pages' uploads, as heard. */
  heard: HeardUploads;
}

/** No uploads heard. */
export const NO_HEARD: HeardUploads = new Map();

/** Upload placeholders: this page's and those heard. */
export const useUploads = create<UploadsState>()(() => ({ own: [], heard: NO_HEARD }));

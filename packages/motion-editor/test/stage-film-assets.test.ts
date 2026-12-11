import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FilmAsset } from '@openartifactsai/motion-core';
import type { StageAsset } from '@openartifactsai/motion-stage';
import { readsAsJson, withBlankPictures } from '../src/engine/stage-film.ts';

const bytesOf = (text: string): ArrayBuffer => new TextEncoder().encode(text).slice().buffer;

describe('assets the stage is given', () => {
  it('keeps a JSON asset only when it is UTF-8 text that parses', () => {
    assert.equal(readsAsJson(bytesOf('{"a":[1,2]}')), true);
    assert.equal(readsAsJson(bytesOf('{"a":')), false);
    assert.equal(readsAsJson(new Uint8Array([0x7b, 0xff, 0x7d]).buffer), false);
  });

  it('gives stills a blank picture for each picture that could not be read, an empty SVG for an SVG', () => {
    const assets: FilmAsset[] = [
      { name: 'logo.png', ref: '_blob/a', mime: 'image/png', w: 40, h: 20 },
      { name: 'mark.svg', ref: 'data:x', mime: 'image/svg+xml' },
      { name: 'clip.mp4', ref: '_blob/b', mime: 'video/mp4' },
    ];
    const stageFilm: { assets: StageAsset[] } = { assets: [] };
    const withBlanks = withBlankPictures(stageFilm, assets, ['logo.png', 'mark.svg', 'clip.mp4']);
    assert.deepEqual(
      withBlanks.assets.map((asset) => [asset.name, asset.mime, asset.w, asset.h]),
      [
        ['logo.png', 'image/png', 40, 20],
        ['mark.svg', 'image/svg+xml', 0, 0],
      ],
    );
    const png = new Uint8Array(withBlanks.assets[0]?.bytes ?? new ArrayBuffer(0));
    assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47]);
    assert.match(new TextDecoder().decode(withBlanks.assets[1]?.bytes), /^<svg /);
    assert.equal(withBlankPictures(stageFilm, assets, []), stageFilm);
  });
});

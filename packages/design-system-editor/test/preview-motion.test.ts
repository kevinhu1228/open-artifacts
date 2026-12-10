import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PREVIEW_STILL_DRAWINGS } from '../src/lib/preview-motion.ts';

describe('the preview script for reduced motion', () => {
  it('is plain JavaScript that stands on its own', () => {
    const body = /^<script>([\s\S]*)<\/script>$/.exec(PREVIEW_STILL_DRAWINGS)?.[1];
    assert.ok(body);
    assert.doesNotMatch(body, /<\/script/i);
    // Compiles, and asks nothing of the page it runs in until it is called with a document.
    assert.doesNotThrow(() => new Function('document', body.replace(/\(document\);$/, ';')));
  });
});

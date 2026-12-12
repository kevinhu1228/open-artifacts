// End-to-end tests of the design-system type: the shared main path (lib/editor.mjs), plus what only a design
// system has: `generate`, uploads into an asset group, `list`, the Welcome page of an empty system, and files dropped
// on an asset group.
//
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { buttonNamed, clickOn, editorSuite, serverRecord, startWait, textIn } from './lib/editor.mjs';
import { png, until } from './lib/http.mjs';
import { copyFixture, tmpDir } from './lib/target.mjs';

const T = { timeout: 90000 };
const README = 'project/README.md';
const indexOf = root => JSON.parse(fs.readFileSync(path.join(root, 'project', 'design-system.json'), 'utf8'));

editorSuite({
  type: 'design-system',
  make: (ctx, root) => copyFixture('design-system', root),
  broken: (ctx, root) => {
    copyFixture('design-system', root);
    const file = path.join(root, 'project', 'design-system.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), namespace: 'Smoke System' }));
  },
  pageText: 'Smoke System',
  save: { file: README, edit: text => `${text}\nSaved by the page.\n` },
  diskEdit: {
    apply: ctx => fs.appendFileSync(path.join(ctx.root, README), '\nEdited on disk, shown on the overview.\n'),
    text: 'Edited on disk, shown on the overview.',
  },

  offline(ctx) {
    it('check refuses a namespace that is no JavaScript name, and design-system.json that is no JSON', T, async () => {
      const bad = path.join(tmpDir('ds-namespace'), 'artifact');
      ctx.spec.broken(ctx, bad);
      const out = await ctx.cli.run(['check', bad, '--json']);
      assert.equal(out.code, 1);
      assert.ok(out.json.findings.some(f => f.level === 'error' && /namespace/i.test(f.message)), out.stdout);
      fs.writeFileSync(path.join(bad, 'project', 'design-system.json'), '{ not json');
      const json = await ctx.cli.run(['check', bad]);
      assert.equal(json.code, 1, json.stdout);
    });

    it('generate writes the generated files, then finds them up to date', T, async () => {
      const root = path.join(tmpDir('ds-generate'), 'artifact');
      copyFixture('design-system', root);
      const first = await ctx.cli.run(['generate', root]);
      assert.equal(first.code, 0, first.stderr);
      assert.match(first.stdout, /^wrote {3}project\/tokens\.css$/m, first.stdout);
      assert.ok(fs.existsSync(path.join(root, 'project', 'tokens.css')));
      const again = await ctx.cli.run(['generate', root]);
      assert.equal(again.code, 0);
      assert.equal(again.stdout.trim(), 'Generated files are up to date.');
    });

    it('upload --group prints the record for an asset group, which the index then takes', T, async () => {
      const root = path.join(tmpDir('ds-upload'), 'artifact');
      copyFixture('design-system', root);
      const file = path.join(tmpDir('ds-upload-src'), 'Mark.png');
      fs.writeFileSync(file, png([9, 8, 7]));
      const out = await ctx.cli.json(['upload', root, file, '--group', 'Logos']);
      assert.equal(out.record.name, 'Mark.png');
      assert.match(out.url, /^\/_blob\/[0-9a-f]{32}$/);
      assert.equal(out.record.type, 'image/png');
      assert.deepEqual(out.indexPath.slice(0, 3), ['assetGroups', 'Logos', 'files']);
      assert.equal(out.shownAs, 'assets/Logos/Mark.png');
      assert.ok(fs.readdirSync(path.join(root, '_blobs')).some(f => f.startsWith(out.record.blob)), 'nothing under _blobs/');
      // As `next` says, the agent writes the record into the index.
      const index = indexOf(root);
      index.assetGroups.Logos.files[out.indexPath[3]] = out.record;
      index.assetGroups.Logos.order.push(out.record.name);
      fs.writeFileSync(path.join(root, 'project', 'design-system.json'), JSON.stringify(index, null, 2));
      const check = await ctx.cli.run(['check', root]);
      assert.equal(check.code, 0, check.stdout);
      const noGroup = await ctx.cli.run(['upload', root, file]);
      assert.notEqual(noGroup.code, 0);
      assert.match(noGroup.stderr + noGroup.stdout, /MISSING_GROUP/);
      const slash = await ctx.cli.run(['upload', root, file, '--group', 'a/b']);
      assert.equal(slash.code, 1, slash.stdout);
    });

    it('list finds the design system', T, async () => {
      const found = await ctx.cli.json(['list', path.dirname(ctx.root)]);
      assert.equal(found.systems.length, 1, JSON.stringify(found));
      assert.equal(found.systems[0].namespace, 'SmokeSystem');
      assert.equal(found.systems[0].root, ctx.root);
    });
  },

  online(ctx) {
    it('the host and CLI agree on encoded groups and imported blobs resolve by logical path', T, async () => {
      const { root, url } = await ctx.openNew('unicode');
      const { secret } = serverRecord(ctx);
      const file = path.join(tmpDir('ds-unicode'), '标记 1.png');
      const bytes = png([4, 6, 8]);
      fs.writeFileSync(file, bytes);
      const group = '品牌 A';
      const groupKey = '~e5~93~81~e7~89~8c~20A';
      const cli = await ctx.cli.json(['upload', root, file, '--group', group]);
      assert.equal(cli.indexPath[1], groupKey);
      const action = await fetch(new URL('/__open-artifacts/actions/upload', url), {
        method: 'POST', headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
        body: JSON.stringify({ root, args: { group, file } }),
      });
      assert.equal(action.status, 200);
      const { upload } = await action.json();
      assert.deepEqual(upload.indexPath, cli.indexPath);
      assert.deepEqual(upload.record, cli.record);
      const index = indexOf(root);
      index.assetGroups[groupKey] = { name: group, files: { [cli.indexPath[3]]: cli.record } };
      fs.writeFileSync(path.join(root, 'project/design-system.json'), JSON.stringify(index));
      fs.renameSync(path.join(root, '_blobs'), path.join(root, 'project/_blobs'));
      const logical = new URL('project/assets/' + encodeURIComponent(group) + '/' + encodeURIComponent(cli.record.name), url);
      for (const target of [logical, new URL(cli.url, url)]) {
        const response = await fetch(target);
        assert.equal(response.status, 200, target.href);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      }
      fs.mkdirSync(path.join(root, 'project/assets', group), { recursive: true });
      const replacement = png([6, 8, 1]);
      fs.writeFileSync(path.join(root, 'project/assets', group, cli.record.name), replacement);
      assert.deepEqual(Buffer.from(await (await fetch(logical)).arrayBuffer()), replacement);
    });
  },

  chrome(ctx) {
    it('the global shell shares, exports the project ZIP and anchors comments on tokens', T, async (t) => {
      const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
      const workspace = tmpDir('ds-frame');
      const root = path.join(workspace, 'system');
      copyFixture('design-system', root);
      const previous = process.env.OPEN_ARTIFACTS_HOME;
      process.env.OPEN_ARTIFACTS_HOME = path.join(workspace, 'daemon');
      t.after(() => {
        if (previous === undefined) delete process.env.OPEN_ARTIFACTS_HOME;
        else process.env.OPEN_ARTIFACTS_HOME = previous;
      });
      const daemon = await startDaemon({ port: 0, quiet: true, builtinTypesDir: ctx.work });
      const browser = await ctx.browser();
      let page;
      try {
        const artifact = await daemon.tools.call('Artifact', { action: 'adopt', folder: root, type_url: 'open-artifacts://type/design-system' }, { harness: 'cli', session: null, workspace });
        page = await browser.load(artifact.view_url, { ready: "document.querySelector('[data-comments-button]')" });
        const shellButton = "document.querySelector('[data-comments-button] button')";
        assert.ok(await page.evaluate(shellButton + ' !== null'), 'the shell owns the comment button');
        assert.ok(await page.waitFor("document.querySelector('.ds-pages')"));
        assert.ok(await page.waitFor(`${textIn('1 text style.')} && ${textIn('3 tokens in 2 themes.')} && ${textIn('0 files in 1 group.')}`), 'section counts match the fixture');
        const editorControls = await page.evaluateAll("document.querySelector('.ds-pages') ? document.querySelectorAll('header [data-comments-button], header button[aria-label=Share], [data-export-row], [data-comment-badge]').length : null");
        assert.deepEqual(editorControls.filter(value => value !== null), [0], 'the framed editor has no duplicate controls or new-thread badges in browse mode');
        await clickOn(page, buttonNamed('Share'));
        // The cards start closed: this network's is opened by its row.
        assert.ok(await page.waitFor("document.querySelector('[data-share-card-toggle=local]')"));
        await clickOn(page, "document.querySelector('[data-share-card-toggle=local]')");
        assert.ok(await page.waitFor("document.querySelector('[aria-label=\"General access\"]')"));
        await clickOn(page, buttonNamed('Export'));
        const downloadDir = tmpDir('ds-frame-zip');
        await browser.downloadsTo(downloadDir);
        await clickOn(page, "document.querySelector('[data-export-row]')");
        const zip = () => fs.readdirSync(downloadDir).find(f => f.endsWith('.zip'));
        assert.ok(await until(zip, 15000), 'the shell downloaded the project archive');
        const bytes = fs.readFileSync(path.join(downloadDir, zip()));
        assert.equal(bytes.readUInt32LE(0), 0x04034b50);
        assert.ok(bytes.includes(Buffer.from('project/design-system.json')));

        await clickOn(page, shellButton);
        assert.ok(await page.waitFor("document.querySelector('main[data-commenting]')"));
        await page.evaluateAll("document.querySelector('button[aria-label^=\"ink in light\"]')?.click()");
        const layer = "document.querySelector('[data-comments-layer]')?.shadowRoot";
        assert.ok(await page.waitFor(layer + "?.querySelector('[data-comment-card] textarea')"));
        assert.ok(!(await page.evaluateAll("!!document.querySelector('button[aria-label^=\"ink in light\"][aria-expanded=true]')")).includes(true), 'commenting on the swatch also opened its color picker');
        await page.type('Review this token');
        await page.press('Enter');
        const commentFile = path.join(root, 'comments.json');
        assert.ok(await until(() => fs.existsSync(commentFile) && fs.readFileSync(commentFile, 'utf8').includes('Review this token'), 10000));
        const { threads } = JSON.parse(fs.readFileSync(commentFile, 'utf8'));
        assert.deepEqual(JSON.parse(threads[0].anchor), { kind: 'token', family: 'color', name: 'ink' });
        await clickOn(page, shellButton);
        assert.ok(await page.waitFor("document.querySelector('[data-comments-dot]')"), 'the shell shows the new comment');
        assert.ok(await page.waitFor("document.querySelector('.ds-pages') && !document.querySelector('[data-comments-layer]')"), 'leaving comment mode closes the thread card');
        await clickOn(page, buttonNamed('More comment options'));
        await clickOn(page, "[...document.querySelectorAll('[role=menuitem]')].find(el => el.textContent.includes('Show all comments'))");
        assert.ok(await page.waitFor("document.querySelector('[data-comments-panel-layer]')?.shadowRoot?.querySelector('[data-comments-panel]')?.textContent.includes('Review this token')"));
      } finally {
        await page?.close();
        await browser.dropDownloads();
        daemon.close();
      }
    });

    // 2026-11-27: a comment begun on an item is set aside on its badge while one on the whole system is written.
    it('writes a comment on the whole system from All comments, setting aside one begun on a token until its badge is pressed', T, async (t) => {
      const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
      const workspace = tmpDir('ds-whole');
      const root = path.join(workspace, 'system');
      copyFixture('design-system', root);
      const previous = process.env.OPEN_ARTIFACTS_HOME;
      process.env.OPEN_ARTIFACTS_HOME = path.join(workspace, 'daemon');
      t.after(() => {
        if (previous === undefined) delete process.env.OPEN_ARTIFACTS_HOME;
        else process.env.OPEN_ARTIFACTS_HOME = previous;
      });
      const daemon = await startDaemon({ port: 0, quiet: true, builtinTypesDir: ctx.work });
      const browser = await ctx.browser();
      let page;
      try {
        const artifact = await daemon.tools.call('Artifact', { action: 'adopt', folder: root, type_url: 'open-artifacts://type/design-system' }, { harness: 'cli', session: null, workspace });
        page = await browser.load(artifact.view_url, { ready: "document.querySelector('[data-comments-button]')" });
        const shellButton = "document.querySelector('[data-comments-button] button')";
        const inFrame = async (expression) => (await page.evaluateAll(`document.querySelector('.ds-pages') ? (${expression}) : undefined`)).find((value) => value !== undefined && value !== null);
        const itemLayer = "document.querySelector('[data-comments-layer]')?.shadowRoot";
        const panel = "document.querySelector('[data-comments-panel-layer]')?.shadowRoot?.querySelector('[data-comments-panel]')";
        const box = `${panel}?.querySelector('textarea[aria-label="Add a comment"]')`;
        const parked = "document.querySelector('[data-comment-badge][data-comment-parked]')";
        assert.ok(await page.waitFor("document.querySelector('.ds-pages')"));
        await clickOn(page, shellButton);
        assert.ok(await page.waitFor("document.querySelector('main[data-commenting]')"));
        await page.evaluateAll("document.querySelector('button[aria-label^=\"ink in light\"]')?.click()");
        assert.ok(await page.waitFor(itemLayer + "?.querySelector('[data-comment-card] textarea')"));
        await page.type('Darker ink');
        // The panel's composer opens with nothing refused; the words wait on the token's badge.
        await clickOn(page, buttonNamed('More comment options'));
        await clickOn(page, "[...document.querySelectorAll('[role=menuitem]')].find(el => el.textContent.includes('Show all comments'))");
        assert.ok(await page.waitFor(`${panel}?.querySelector('[data-comments-compose]')`, 5000), 'the panel has no Add comment');
        await page.evaluateAll(`${panel}?.querySelector('[data-comments-compose]')?.click()`);
        assert.ok(await page.waitFor(`${box} && ${box}.value === '' && ${parked} && !${itemLayer}?.querySelector('[data-comment-card] textarea')`, 5000), 'the comment on the token was not set aside');
        assert.equal(await inFrame(`${parked}.getAttribute('aria-label')`), 'Your draft comment');
        assert.ok(!(await page.evaluateAll(`!!${panel}?.querySelector('[data-comments-compose-refused]')`)).includes(true), 'the panel refused');
        await page.evaluateAll(`${box}?.focus()`);
        await page.type('The system reads well');
        await page.press('Enter');
        const commentFile = path.join(root, 'comments.json');
        const saved = () => fs.existsSync(commentFile) && JSON.parse(fs.readFileSync(commentFile, 'utf8')).threads.find((thread) => thread.messages.some((m) => m.text === 'The system reads well'));
        assert.ok(await until(saved, 10000), 'the comment on the whole system was not saved');
        assert.equal(saved().anchor, '{}');
        assert.equal(saved().label, 'Whole design system');
        assert.ok(await page.waitFor(`${panel}?.querySelector('[data-comment-whole-artifact]')?.textContent.includes('Whole artifact')`, 5000), 'the row does not say Whole artifact');
        // The badge takes the comment up again, with its words, beside the token.
        await page.evaluateAll(`${parked}?.click()`);
        assert.ok(await page.waitFor(`${itemLayer}?.querySelector('[data-comment-card] textarea')?.value === 'Darker ink' && !${parked}`, 5000), 'the comment set aside did not come back with its words');
        assert.deepEqual(page.problems, []);
      } finally {
        await page?.close();
        daemon.close();
      }
    });

    it('the overview shows the README, and opening the page writes the generated files', T, async () => {
      const page = ctx.page();
      assert.ok(page, 'the page did not open');
      assert.ok(await page.waitFor(textIn('Warm paper surfaces, one terracotta accent.'), 10000), 'the overview does not show the README');
      for (const file of ['tokens.css', 'manifest.json']) {
        assert.ok(await until(() => fs.existsSync(path.join(ctx.root, 'project', file)), 10000), `opening the page did not write project/${file}`);
      }
    });

    it('an empty system offers to start from code, and that request reaches wait', T, async () => {
      const root = path.join(tmpDir('ds-empty'), 'Empty System');
      fs.mkdirSync(root);
      const out = await ctx.cli.json(['open', root, '--type', 'design-system', '--title', 'Empty System', '--json']);
      const w = await startWait(ctx, root, 60);
      const page = await (await ctx.browser()).load(out.url, { ready: textIn('Sync from GitHub'), settle: 800 });
      try {
        await clickOn(page, `[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Sync from GitHub'))`, 'Sync from GitHub');
        const { code, stdout } = await w.done;
        assert.equal(code, 0, stdout);
        assert.match(stdout, /GitHub repository/);
        assert.deepEqual(page.problems, []);
      } finally {
        w.child.kill('SIGTERM');
        await page.close();
      }
    });

    it('hands the connector route to the agent with its source-selection instructions', T, async () => {
      const root = path.join(tmpDir('ds-connectors'), 'Empty System');
      fs.mkdirSync(root);
      const out = await ctx.cli.json(['open', root, '--type', 'design-system', '--json']);
      const w = await startWait(ctx, root, 60);
      const page = await (await ctx.browser()).load(out.url, { ready: textIn('Build from connectors') });
      try {
        await clickOn(page, `[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Build from connectors'))`, 'Build from connectors');
        const { code, stdout } = await w.done;
        assert.equal(code, 0, stdout);
        assert.match(stdout, /which sources are available/);
        assert.deepEqual(page.problems, []);
      } finally {
        w.child.kill('SIGTERM');
        await page.close();
      }
    });

    it('keeps the brand book mounted while navigating and renders the selected preview theme', T, async () => {
      const { url } = await ctx.openNew('theme');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Components'))`, 'Components');
        assert.ok(await page.waitFor(`document.querySelector('iframe[title="Button preview"]')?.contentDocument?.documentElement.dataset.theme === 'light'`, 8000));
        await page.evaluate(`(() => {
          const select = document.querySelector('[aria-label="Component preview theme"]');
          select.value = 'dark';
          select.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        assert.ok(await page.waitFor(`document.querySelector('iframe[title="Button preview"]')?.contentDocument?.documentElement.dataset.theme === 'dark'`, 8000));
        assert.ok(await page.evaluate(textIn('Warm paper surfaces')));
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('creates from selected brand files after the asset record is saved', T, async () => {
      const root = path.join(tmpDir('ds-intake'), 'Brand intake');
      fs.mkdirSync(root);
      const out = await ctx.cli.json(['open', root, '--type', 'design-system', '--json']);
      const w = await startWait(ctx, root, 60);
      const page = await (await ctx.browser()).load(out.url, { ready: textIn('Upload brand files') });
      try {
        await clickOn(page, `[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Upload brand files'))`, 'Upload brand files');
        await page.evaluate(`(() => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(${JSON.stringify([...png([8, 6, 4])])})], 'mark.png', { type: 'image/png' }));
          document.querySelector('input[type=file]').files = dt.files;
          document.querySelector('input[type=file]').dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        assert.ok(await until(() => indexOf(root).assetGroups?.Other?.files?.['mark.png'], 10000), 'selecting a file should save it before the handoff');
        await clickOn(page, buttonNamed('Create design system'), 'Create design system');
        const { code, stdout } = await w.done;
        assert.equal(code, 0, stdout);
        assert.match(stdout, /uploaded brand files/);
        assert.equal(indexOf(root).assetGroups.Other.files['mark.png'].name, 'mark.png');
        // The page goes to where the files landed.
        assert.ok(await page.waitFor(`document.querySelector('nav [aria-current=page]')?.textContent.trim().startsWith('Assets')`, 5000), 'Create did not go to Assets');
        assert.deepEqual(page.problems, []);
      } finally {
        w.child.kill('SIGTERM');
        await page.close();
      }
    });

    it('edits the rendered brand book, preserves untouched Markdown and recovers an unsaved edit on reload', T, async () => {
      const { root, url } = await ctx.openNew('rich');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const readme = path.join(root, README);
      const editor = `document.querySelector('[contenteditable=true][aria-label="README.md"]')`;
      try {
        await page.evaluate(`(() => {
          const box = ${editor};
          box.focus();
          const range = document.createRange();
          range.selectNodeContents(box.querySelector('p'));
          const selection = getSelection();
          selection.removeAllRanges(); selection.addRange(range);
          document.execCommand('bold');
        })()`);
        assert.ok(await until(() => /\*\*The design system the smoke test opens\. Warm paper surfaces, one terracotta accent\.\*\*/.test(fs.readFileSync(readme, 'utf8')), 10000), 'formatted text did not reach README.md');
        assert.match(fs.readFileSync(readme, 'utf8'), /^# Smoke System/m);
        await page.cdp('Network.setBlockedURLs', { urls: ['*/_api/publish*'] });
        await page.evaluate(`(() => {
          const range = document.createRange(); range.selectNodeContents((${editor}).querySelector('p')); range.collapse(false);
          const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
          document.execCommand('insertText', false, ' Restored draft.');
        })()`);
        assert.ok(await page.waitFor(textIn('Restored draft.'), 3000));
        await page.cdp('Page.reload', { ignoreCache: true });
        assert.ok(await page.waitFor(textIn('has unsaved edits recovered from this tab'), 10000), 'unsaved work was not offered after reload');
        await page.cdp('Network.setBlockedURLs', { urls: [] });
        await clickOn(page, buttonNamed('Keep mine'), 'Keep mine');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Restored draft.'), 10000));
      } finally {
        await page.close();
      }
    });

    it('keeps a README change made on disk while the README editor has focus', T, async () => {
      const { root, url } = await ctx.openNew('outside');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const readme = path.join(root, README);
      const editor = `document.querySelector('[contenteditable=true][aria-label="README.md"]')`;
      const typeAtEnd = text => page.evaluate(`(() => {
        const range = document.createRange(); range.selectNodeContents((${editor}).querySelector('p')); range.collapse(false);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
        document.execCommand('insertText', false, ${JSON.stringify(text)});
      })()`);
      try {
        await page.evaluate(`(${editor}).focus()`);
        await typeAtEnd(' Typed first.');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Typed first.'), 10000), 'the first edit did not save');
        await new Promise(resolve => setTimeout(resolve, 1500));
        fs.appendFileSync(readme, '\nWritten on disk by the agent.\n');
        // The editor shows no sign of a change it holds back while focused: give the page time to take it.
        await new Promise(resolve => setTimeout(resolve, 3000));
        await typeAtEnd(' Typed after.');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Typed after.'), 10000), 'the second edit did not save');
        assert.match(fs.readFileSync(readme, 'utf8'), /Written on disk by the agent\./, 'the disk change was written over');
        await page.evaluate(`(${editor}).blur()`);
        await new Promise(resolve => setTimeout(resolve, 1000));
        await page.evaluate(`(${editor}).focus()`);
        await typeAtEnd(' Typed last.');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Typed last.'), 10000), 'the last edit did not save');
        const text = fs.readFileSync(readme, 'utf8');
        assert.match(text, /Written on disk by the agent\./, 'a later save dropped the disk change');
        assert.match(text, /Typed first\. Typed after\./);
      } finally {
        await page.close();
      }
    });

    it('keeps the typed text and says so when the disk changes the line being typed', T, async () => {
      const { root, url } = await ctx.openNew('clash');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const readme = path.join(root, README);
      const editor = `document.querySelector('[contenteditable=true][aria-label="README.md"]')`;
      const typeAtEnd = text => page.evaluate(`(() => {
        const range = document.createRange(); range.selectNodeContents((${editor}).querySelector('p')); range.collapse(false);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
        document.execCommand('insertText', false, ${JSON.stringify(text)});
      })()`);
      try {
        await page.evaluate(`(${editor}).focus()`);
        await typeAtEnd(' Typed first.');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Typed first.'), 10000), 'the first edit did not save');
        await new Promise(resolve => setTimeout(resolve, 1500));
        fs.writeFileSync(readme, fs.readFileSync(readme, 'utf8').replace('Typed first.', 'Typed first. Changed on disk.'));
        await new Promise(resolve => setTimeout(resolve, 3000));
        await typeAtEnd(' Typed after.');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Typed after.'), 10000), 'the second edit did not save');
        assert.match(fs.readFileSync(readme, 'utf8'), /Typed first\. Typed after\./);
        assert.ok(await page.waitFor(`document.body.textContent.includes('README also changed outside the page on the lines you are editing')`, 5000), 'no warning');
        const objects = path.join(root, 'history/objects');
        assert.ok(fs.readdirSync(objects).some(name => fs.readFileSync(path.join(objects, name), 'utf8').includes('Changed on disk.')), 'History lost the disk version');
      } finally {
        await page.close();
      }
    });

    it('unlocks the editor when an invalid creation marker is repaired on disk', T, async () => {
      const { root, url } = await ctx.openNew('marker', (ctx, root) => {
        ctx.spec.make(ctx, root);
        fs.writeFileSync(path.join(root, 'project/design-system.json'), JSON.stringify({ ...indexOf(root), createdOnFiles: true }));
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Editing is paused') });
      try {
        assert.equal(await page.evaluate(`document.querySelectorAll('[contenteditable=true]').length`), 0);
        fs.writeFileSync(path.join(root, 'project/design-system.json'), JSON.stringify({ ...indexOf(root), createdOnFiles: { v: 1, at: new Date().toISOString() } }));
        assert.ok(await page.waitFor(`document.querySelector('[contenteditable=true][aria-label="README.md"]')`, 10000));
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('moves a selection and renames its group with the physical files and group notes', T, async () => {
      const { root, url } = await ctx.openNew('groups', (ctx, root) => {
        ctx.spec.make(ctx, root);
        fs.mkdirSync(path.join(root, 'project/assets/Logos'), { recursive: true });
        fs.mkdirSync(path.join(root, 'project/assets/目标'), { recursive: true });
        fs.writeFileSync(path.join(root, 'project/assets/目标/README.md'), 'Group note');
        for (const file of ['first.png', 'second.png']) fs.writeFileSync(path.join(root, 'project/assets/Logos', file), png([6, 7, 8]));
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Assets'))`, 'Assets');
        await page.evaluate(`(async () => {
          const tiles = [...document.querySelectorAll('figure')].filter(el => /first\\.png|second\\.png/.test(el.innerText));
          for (const [i, tile] of tiles.entries()) {
            tile.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: i > 0 }));
            await new Promise(requestAnimationFrame);
          }
        })()`);
        assert.ok(await page.waitFor(textIn('2 selected'), 5000));
        await page.evaluate(`(() => {
          const select = document.querySelector('[aria-label="Move selected files to group"]');
          select.value = '目标'; select.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        const dir = path.join(root, 'project/assets');
        assert.ok(await until(() => fs.existsSync(path.join(dir, '目标/second.png')), 8000));
        await page.evaluate(`document.querySelector('[aria-label="Rename group 目标"]').click()`);
        await page.evaluate(`document.querySelector('[aria-label="Group name"]').select()`);
        await page.type('Library');
        await page.press('Enter');
        assert.ok(await until(() => fs.existsSync(path.join(dir, 'Library/README.md')), 8000));
        assert.equal(fs.readFileSync(path.join(dir, 'Library/README.md'), 'utf8'), 'Group note');
        assert.deepEqual(fs.readFileSync(path.join(dir, 'Library/first.png')), png([6, 7, 8]));
        assert.ok(indexOf(root).assetGroups.Library);
        assert.ok(!fs.existsSync(path.join(dir, 'Logos/first.png')));
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('drops a folder on the overview and keeps nested documents readable at their project paths', T, async () => {
      const { root, url } = await ctx.openNew('folder');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      try {
        await page.evaluate(`(() => {
          const file = new File(['Brand guidance'], 'guide.md', { type: 'text/markdown' });
          Object.defineProperty(file, 'webkitRelativePath', { value: '手册/notes/guide.md' });
          const dt = new DataTransfer(); dt.items.add(file);
          document.querySelector('[data-system-section=overview]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        })()`);
        const guide = path.join(root, 'project/assets/手册/notes/guide.md');
        assert.ok(await until(() => fs.existsSync(guide), 8000));
        assert.equal(fs.readFileSync(guide, 'utf8'), 'Brand guidance');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('files dropped on an asset group are uploaded into it', T, async () => {
      const { root, url } = await ctx.openNew('drop');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Smoke System'), settle: 800 });
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button, nav a, aside button, aside a')].find(b => b.textContent.trim().startsWith('Assets'))`, 'Assets in the sidebar');
        const section = `[...document.querySelectorAll('section')].find(s => s.querySelector('h2')?.textContent.trim().startsWith('Logos'))`;
        assert.ok(await page.waitFor(section, 10000), 'no Logos group on the Assets page');
        const bytes = [...png([4, 5, 6])];
        await page.evaluate(`(() => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})], 'Dropped.png', { type: 'image/png' }));
          const target = ${section};
          target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
          target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        })()`);
        let record;
        assert.ok(
          await until(() => (record = Object.values(indexOf(root).assetGroups.Logos.files).find(r => r.name === 'Dropped.png')), 15000),
          `nothing added to Logos: ${JSON.stringify(indexOf(root).assetGroups.Logos)}`,
        );
        assert.equal(record.type, 'image/png');
        assert.match(record.blob, /^[0-9a-f]{32}$/);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('files dropped on another section go where they landed once they are in', T, async () => {
      const { root, url } = await ctx.openNew('drop-jump');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Smoke System'), settle: 800 });
      const current = `document.querySelector('nav [aria-current=page]')?.textContent.trim() ?? ''`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.trim().startsWith('Colors'))`, 'Colors');
        assert.ok(await page.waitFor(`${current}.startsWith('Colors')`, 5000), await page.evaluate(current));
        const bytes = [...png([4, 5, 6])];
        await page.evaluate(`(() => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})], 'Landed.png', { type: 'image/png' }));
          document.querySelector('[data-system-section=colors]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        })()`);
        assert.ok(await until(() => Object.values(indexOf(root).assetGroups ?? {}).some(group => Object.values(group.files ?? {}).some(r => r.name === 'Landed.png')), 15000), 'the dropped file did not land');
        assert.ok(await page.waitFor(`${current}.startsWith('Assets')`, 5000), `stayed on ${await page.evaluate(current)}`);
        // Only fonts: Typography, even with the toast that says they were added on screen.
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.trim().startsWith('Colors'))`, 'Colors again');
        assert.ok(await page.waitFor(`${current}.startsWith('Colors')`, 5000), await page.evaluate(current));
        await page.evaluate(`(() => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0])], 'Landed-Bold.woff2', { type: 'font/woff2' }));
          document.querySelector('[data-system-section=colors]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        })()`);
        assert.ok(await until(() => fs.existsSync(path.join(root, 'project/fonts/Landed-Bold.woff2')), 15000), 'the dropped font did not land');
        assert.ok(await page.waitFor(`${current}.startsWith('Typography')`, 5000), `stayed on ${await page.evaluate(current)}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('Shift picks a run of tiles from the last one picked, and Shift on a picked tile lets it go', T, async () => {
      const { url } = await ctx.openNew('pick-run', (ctx, root) => {
        ctx.spec.make(ctx, root);
        const logos = path.join(root, 'project/assets/Logos');
        fs.mkdirSync(logos, { recursive: true });
        for (const [i, file] of ['a.png', 'b.png', 'c.png', 'd.png'].entries()) fs.writeFileSync(path.join(logos, file), png([i, 7, 8]));
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const tap = (name, keys = {}) => page.evaluate(`[...document.querySelectorAll('figure')].find(el => el.innerText.startsWith(${JSON.stringify(name)})).dispatchEvent(new MouseEvent('click', { bubbles: true, ...${JSON.stringify(keys)} }))`);
      const picked = `[...document.querySelectorAll('figure.ring-2')].map(el => el.querySelector('img')?.alt).sort().join(',')`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Assets'))`, 'Assets');
        assert.ok(await page.waitFor(`document.querySelectorAll('figure').length >= 4`, 8000));
        await tap('a.png');
        await tap('c.png', { shiftKey: true });
        assert.ok(await page.waitFor(`${picked} === 'a.png,b.png,c.png'`, 3000), await page.evaluate(picked));
        await tap('b.png', { shiftKey: true });
        assert.ok(await page.waitFor(`${picked} === 'a.png,c.png'`, 3000), await page.evaluate(picked));
        await tap('d.png', { metaKey: true });
        assert.ok(await page.waitFor(`${picked} === 'a.png,c.png,d.png'`, 3000), await page.evaluate(picked));
        await tap('b.png');
        assert.ok(await page.waitFor(`${picked} === 'b.png'`, 3000), await page.evaluate(picked));
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('tiles dragged to the top of the view scroll it after a moment', T, async () => {
      const { url } = await ctx.openNew('edge-scroll', (ctx, root) => {
        ctx.spec.make(ctx, root);
        const logos = path.join(root, 'project/assets/Logos');
        fs.mkdirSync(logos, { recursive: true });
        for (const [i, file] of ['a.png', 'b.png', 'c.png'].entries()) fs.writeFileSync(path.join(logos, file), png([i, 9, 9]));
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const scrolled = `document.querySelector('main').scrollTop`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Assets'))`, 'Assets');
        assert.ok(await page.waitFor(`document.querySelectorAll('figure').length >= 3 && ${scrolled} > 200`, 8000), `scrolled ${await page.evaluate(scrolled)}`);
        await new Promise(resolve => setTimeout(resolve, 600));
        const from = await page.evaluate(`(() => { const r = [...document.querySelectorAll('figure')].find(el => el.innerText.startsWith('b.png')).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 3]; })()`);
        const top = await page.evaluate(`document.querySelector('main').getBoundingClientRect().top`);
        let before = 0;
        let during = 0;
        await page.dragDrop(from, [from[0], top + 6], {
          over: async () => {
            before = await page.evaluate(scrolled);
            await new Promise(resolve => setTimeout(resolve, 800));
            during = await page.evaluate(scrolled);
          },
        });
        assert.ok(during < before - 60, `the view did not scroll up: ${before} → ${during}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('under reduced motion, animated SVG assets and component previews stand still, unless that would hide what they show', T, async () => {
      const spinner = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect x="10" y="10" width="20" height="20" fill="#336"><animateTransform attributeName="transform" type="rotate" values="0 20 20;360 20 20" dur="1s" repeatCount="indefinite"/></rect></svg>';
      const pulse = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="10" fill="#336" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="1s" repeatCount="indefinite"/></circle></svg>';
      const { url } = await ctx.openNew('still-svg', (ctx, root) => {
        ctx.spec.make(ctx, root);
        const logos = path.join(root, 'project/assets/Logos');
        fs.mkdirSync(logos, { recursive: true });
        fs.writeFileSync(path.join(logos, 'spinner.svg'), spinner);
        fs.writeFileSync(path.join(logos, 'pulse.svg'), pulse);
        const loader = path.join(root, 'project/components/Loader');
        fs.mkdirSync(loader, { recursive: true });
        fs.writeFileSync(path.join(loader, 'README.md'), '# Loader\n\nShows that something is on its way.\n');
        fs.writeFileSync(path.join(loader, 'preview.html'), `<div id="loader">${spinner.replace('<rect', '<rect id="turning"')}${pulse.replace('<circle', '<circle id="fading"')}</div>`);
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const src = name => `([...document.querySelectorAll('figure img')].find(img => img.alt === ${JSON.stringify(name)})?.getAttribute('src') ?? '')`;
      const drawn = name => `(() => { const s = ${src(name)}; return s.startsWith('data:image/svg+xml') ? decodeURIComponent(s.slice(s.indexOf(',') + 1)) : ''; })()`;
      const reduce = value => page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
      const inPreview = `(() => { const box = document.getElementById('loader'); if (!box) return undefined; return [box.querySelector('#turning animateTransform').getAttribute('href'), box.querySelector('#fading animate').getAttribute('href')]; })()`;
      const previewState = async () => (await page.evaluateFrames(inPreview)).values.find(v => Array.isArray(v));
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Assets'))`, 'Assets');
        assert.ok(await page.waitFor(`${src('spinner.svg')}.includes('spinner.svg') && ${src('pulse.svg')}.includes('pulse.svg')`, 8000), await page.evaluate(src('spinner.svg')));
        await reduce('reduce');
        // The spinner shows as drawn; the pulse would vanish without its animation, so it keeps running.
        const still = `(() => { const spin = ${drawn('spinner.svg')}, beat = ${drawn('pulse.svg')}; return spin.includes('animation-duration: 0s') && !spin.includes('animateTransform') && beat.includes('repeatCount="indefinite"'); })()`;
        assert.ok(await page.waitFor(still, 8000), `${await page.evaluate(src('spinner.svg'))}\n${await page.evaluate(src('pulse.svg'))}`);
        await reduce('');
        assert.ok(await page.waitFor(`${src('spinner.svg')}.includes('spinner.svg') && !${src('spinner.svg')}.startsWith('data:')`, 5000), await page.evaluate(src('spinner.svg')));

        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Components'))`, 'Components');
        await page.evaluate(`[...document.querySelectorAll('h2, h3')].find(h => h.textContent.trim() === 'Loader')?.scrollIntoView({ block: 'center' })`);
        assert.ok(await until(async () => (await previewState())?.join() === ',', 10000), `before: ${JSON.stringify(await previewState())}`);
        await reduce('reduce');
        // In the preview, the turning square is let go of; the drawing with the fade is left alone.
        assert.ok(await until(async () => {
          const [turning, fading] = (await previewState()) ?? [];
          return turning?.startsWith('#') && fading === null;
        }, 5000), `reduced: ${JSON.stringify(await previewState())}`);
        await reduce('');
        assert.ok(await until(async () => (await previewState())?.join() === ',', 5000), `after: ${JSON.stringify(await previewState())}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a link in the README opens a card that edits and removes it, and saves the Markdown', T, async () => {
      const { root, url } = await ctx.openNew('link-card');
      const readme = path.join(root, README);
      fs.appendFileSync(readme, '\nSee [the guide](https://example.com/guide) first.\n');
      const page = await (await ctx.browser()).load(url, { ready: textIn('See the guide first.') });
      const link = `document.querySelector('[role=textbox] a[data-target]')`;
      const card = `document.querySelector('[data-link-card]')`;
      try {
        await clickOn(page, link, 'the README link');
        assert.ok(await page.waitFor(`${card}?.textContent.includes('example.com/guide')`, 5000), 'no link card at the caret');
        assert.ok(await page.evaluate(`!!${card}.querySelector('button[aria-label="Open link"]')`));
        await clickOn(page, `${card}.querySelector('button[aria-label="Edit link"]')`, 'Edit link');
        assert.ok(await page.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Link address'`, 5000));
        await page.evaluate(`document.activeElement.select()`);
        await page.type('javascript:alert(1)');
        await page.press('Enter');
        assert.ok(await page.waitFor(`${card}?.querySelector('[role=alert]')`, 3000), 'an unsafe address was taken');
        await page.evaluate(`document.activeElement.select()`);
        await page.type('Example.org/new page');
        await page.press('Escape');
        assert.ok(await page.waitFor(`document.activeElement?.getAttribute('role') === 'textbox' && ${card}?.textContent.includes('example.com/guide')`, 5000), 'Escape did not put the address back');
        await clickOn(page, `${card}.querySelector('button[aria-label="Edit link"]')`, 'Edit link');
        await page.evaluate(`document.activeElement.select()`);
        await page.type('example.org/new');
        await page.press('Enter');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See [the guide](https://example.org/new) first.'), 10000), fs.readFileSync(readme, 'utf8'));
        await clickOn(page, link, 'the edited link');
        await clickOn(page, `${card}.querySelector('button[aria-label="Remove link"]')`, 'Remove link');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See the guide first.'), 10000), fs.readFileSync(readme, 'utf8'));
        assert.ok(await page.waitFor(`!${card}`, 3000), 'the card stayed after the link went');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    const linkPage = async (label) => {
      const { root, url } = await ctx.openNew(label);
      const readme = path.join(root, README);
      fs.appendFileSync(readme, '\nSee [the guide](https://example.com/guide) first.\n');
      const page = await (await ctx.browser()).load(url, { ready: textIn('See the guide first.') });
      return { readme, page };
    };
    const readmeLink = `document.querySelector('[role=textbox] a[data-target]')`;
    const linkCard = `document.querySelector('[data-link-card]')`;
    const undoKey = process.platform === 'darwin' ? { meta: true } : { ctrl: true };
    const redoKey = undoKey;

    it('in comment mode a README link opens no link card', T, async (t) => {
      const { startDaemon } = await import('../packages/daemon/src/daemon.ts');
      const workspace = tmpDir('ds-link-comment');
      const root = path.join(workspace, 'system');
      copyFixture('design-system', root);
      fs.appendFileSync(path.join(root, README), '\nSee [the guide](https://example.com/guide) first.\n');
      const previous = process.env.OPEN_ARTIFACTS_HOME;
      process.env.OPEN_ARTIFACTS_HOME = path.join(workspace, 'daemon');
      t.after(() => {
        if (previous === undefined) delete process.env.OPEN_ARTIFACTS_HOME;
        else process.env.OPEN_ARTIFACTS_HOME = previous;
      });
      const daemon = await startDaemon({ port: 0, quiet: true, builtinTypesDir: ctx.work });
      const browser = await ctx.browser();
      let page;
      // The editor runs in the Shell's frame: put the caret at the end of the link there.
      const caretInLink = `(() => { const link = ${readmeLink}; if (!link) return null; const box = link.closest('[role=textbox]'); box.focus(); const range = document.createRange(); range.selectNodeContents(link); range.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(range); return true; })()`;
      try {
        const artifact = await daemon.tools.call('Artifact', { action: 'adopt', folder: root, type_url: 'open-artifacts://type/design-system' }, { harness: 'cli', session: null, workspace });
        page = await browser.load(artifact.view_url, { ready: "document.querySelector('[data-comments-button]')" });
        assert.ok(await page.waitFor(readmeLink, 10000), 'no README link');
        const shellButton = "document.querySelector('[data-comments-button] button')";
        await clickOn(page, shellButton, 'Comments');
        assert.ok(await page.waitFor("document.querySelector('main[data-commenting]')", 5000), 'comment mode did not start');
        assert.ok((await page.evaluateAll(caretInLink)).includes(true));
        await new Promise(resolve => setTimeout(resolve, 500));
        assert.ok(!(await page.evaluateAll(`!!${linkCard}`)).includes(true), 'a link card showed in comment mode');
        await clickOn(page, shellButton, 'Comments');
        assert.ok(await page.waitFor("document.querySelector('.ds-pages') && !document.querySelector('main[data-commenting]')", 5000));
        assert.ok((await page.evaluateAll(caretInLink)).includes(true));
        assert.ok(await page.waitFor(linkCard, 5000), 'no link card after comment mode ended');
      } finally {
        await page?.close();
        daemon.close();
      }
    });

    it('undo puts back a link address changed in the card, and redo makes the change again', T, async () => {
      const { readme, page } = await linkPage('link-undo');
      try {
        await clickOn(page, readmeLink, 'the README link');
        assert.ok(await page.waitFor(linkCard, 5000), 'no link card');
        await clickOn(page, `${linkCard}.querySelector('button[aria-label="Edit link"]')`, 'Edit link');
        assert.ok(await page.waitFor(`document.activeElement?.getAttribute('aria-label') === 'Link address'`, 5000));
        await page.evaluate(`document.activeElement.select()`);
        await page.type('example.org/new');
        await page.press('Enter');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('(https://example.org/new)'), 10000), fs.readFileSync(readme, 'utf8'));
        assert.ok(await page.waitFor(`document.activeElement?.getAttribute('role') === 'textbox'`, 3000), 'the text did not get focus back');
        await page.press('z', undoKey);
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See [the guide](https://example.com/guide) first.'), 10000), fs.readFileSync(readme, 'utf8'));
        // The card shows again for the restored address.
        assert.ok(await page.waitFor(linkCard, 3000), 'no link card after undo');
        await page.press('z', { ...redoKey, shift: true });
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('(https://example.org/new)'), 10000), `redo: ${fs.readFileSync(readme, 'utf8')}`);
        assert.ok(await page.waitFor(`${linkCard}?.textContent.includes('example.org/new')`, 3000), 'the card shows the redone address');
        await page.press('z', undoKey);
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See [the guide](https://example.com/guide) first.'), 10000), `undo after redo: ${fs.readFileSync(readme, 'utf8')}`);
        assert.ok(await page.waitFor(linkCard, 3000), 'no link card after the second undo');
        await clickOn(page, `${linkCard}.querySelector('button[aria-label="Remove link"]')`, 'Remove link');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See the guide first.'), 10000), fs.readFileSync(readme, 'utf8'));
        await page.press('z', undoKey);
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See [the guide](https://example.com/guide) first.'), 10000), `undo after Remove: ${fs.readFileSync(readme, 'utf8')}`);
        await page.press('z', { ...redoKey, shift: true });
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See the guide first.'), 10000), `redo of Remove: ${fs.readFileSync(readme, 'utf8')}`);
        assert.ok(await page.waitFor(`!${linkCard}`, 3000), 'the card stayed after the redone Remove');
        await page.press('z', undoKey);
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('See [the guide](https://example.com/guide) first.'), 10000), `undo of the redone Remove: ${fs.readFileSync(readme, 'utf8')}`);
        // Typing ends the card's undo: redo has nothing left to make again.
        await page.type('!');
        await page.press('z', { ...redoKey, shift: true });
        await new Promise(resolve => setTimeout(resolve, 600));
        assert.ok(await until(() => /See \[the guide!?\]\(https:\/\/example\.com\/guide\)!? first\./.test(fs.readFileSync(readme, 'utf8')) && fs.readFileSync(readme, 'utf8').includes('!'), 10000), `redo after typing: ${fs.readFileSync(readme, 'utf8')}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a modifier click on a link while editing opens it', T, async () => {
      const { page } = await linkPage('link-open');
      try {
        await page.evaluate(`window.opened = []; window.open = (href) => { window.opened.push(href); return null; };`);
        const middle = `(() => { const r = ${readmeLink}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
        let at = await page.evaluate(middle);
        await page.click(at.x, at.y);
        assert.ok(await page.waitFor(linkCard, 5000));
        assert.deepEqual(await page.evaluate('window.opened'), [], 'a plain click opened the link');
        // The format bar shows above the text once it is being edited, so the link moved.
        at = await page.evaluate(middle);
        await page.click(at.x, at.y, undoKey);
        assert.ok(await page.waitFor(`window.opened.length === 1`, 3000), 'the modifier click did not open the link');
        assert.equal(await page.evaluate('window.opened[0]'), 'https://example.com/guide');
      } finally {
        await page.close();
      }
    });

    it('Link on selected words opens an address field; an address left behind is kept for those words, Escape drops it, Enter adds the link', T, async () => {
      const { root, url } = await ctx.openNew('link-field');
      const readme = path.join(root, README);
      fs.appendFileSync(readme, '\nRead the style notes first.\n');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Read the style notes first.') });
      const box = `[...document.querySelectorAll('[role=textbox]')].find(b => b.textContent.includes('the style notes'))`;
      const pick = `(() => {
        const box = ${box}; box.focus();
        const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        let node; while ((node = walker.nextNode()) && !node.data.includes('style notes'));
        const at = node.data.indexOf('style notes');
        document.getSelection().setBaseAndExtent(node, at, node, at + 'style notes'.length);
        return true;
      })()`;
      const linkButton = `document.querySelector('[role=toolbar] button[aria-label="Link"]')`;
      const field = `document.querySelector('input[aria-label="Link URL"]')`;
      const said = text => `document.querySelector('[role=status]')?.textContent.includes(${JSON.stringify(text)})`;
      try {
        await clickOn(page, box, 'the README text');
        await page.evaluate(pick);
        assert.ok(await page.waitFor(`${linkButton} && !${linkButton}.disabled`, 5000), 'Link stayed off with words selected');
        await clickOn(page, linkButton, 'Link');
        assert.ok(await page.waitFor(`document.activeElement === ${field}`, 3000), 'the address field did not take the focus');
        await page.type('example.com/style');
        // Focus moves back to the text before Enter: the address is kept for these words.
        await page.evaluate(pick);
        assert.ok(await page.waitFor(said('It is kept for these words.'), 3000), 'leaving the field did not say the address was kept');
        await clickOn(page, linkButton, 'Link again');
        assert.ok(await page.waitFor(`${field}?.value === 'example.com/style'`, 3000), 'the kept address did not come back');
        await page.press('Escape');
        assert.ok(await page.waitFor(`!${field} && ${said('The link address was not saved.')} && !${said('kept')}`, 3000), 'Escape did not drop the address');
        await page.evaluate(pick);
        await clickOn(page, linkButton, 'Link after Escape');
        assert.ok(await page.waitFor(`${field}?.value === ''`, 3000), 'Escape kept the address');
        await page.type('example.com/style');
        await page.press('Enter');
        assert.ok(await until(() => fs.readFileSync(readme, 'utf8').includes('Read the [style notes](https://example.com/style) first.'), 10000), fs.readFileSync(readme, 'utf8'));
        assert.equal(await page.evaluate(said('kept')), false, 'a saved address was said to be kept');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a typed color previews in the picker, and Escape puts the color back without saving', T, async () => {
      const { root, url } = await ctx.openNew('picker-draft');
      const tokens = path.join(root, 'project', 'tokens.json');
      const page = await (await ctx.browser()).load(url, { ready: `document.querySelector('button[aria-label^="ink in light"]')` });
      const swatch = `document.querySelector('input[aria-label="Color value"]')?.previousElementSibling?.style.background ?? ''`;
      try {
        await page.evaluate(`document.querySelector('button[aria-label^="ink in light"]').scrollIntoView({ block: 'center' })`);
        await clickOn(page, `document.querySelector('button[aria-label^="ink in light"]')`, 'the ink swatch');
        assert.ok(await page.waitFor(`document.querySelector('input[aria-label="Color value"]')`, 5000), 'no color picker');
        const before = fs.readFileSync(tokens, 'utf8');
        const shown = await page.evaluate(swatch);
        await page.evaluate(`(() => { const input = document.querySelector('input[aria-label="Color value"]'); input.focus(); input.select(); })()`);
        await page.type('00ff00');
        assert.ok(await page.waitFor(`(${swatch}).includes('rgb(0, 255, 0)')`, 3000), 'the typed color did not preview');
        await page.press('Escape');
        await new Promise(resolve => setTimeout(resolve, 600));
        assert.equal(fs.readFileSync(tokens, 'utf8'), before, 'Escape saved the draft');
        if (!(await page.evaluate(`!!document.querySelector('input[aria-label="Color value"]')`))) {
          await clickOn(page, `document.querySelector('button[aria-label^="ink in light"]')`, 'the ink swatch again');
        }
        assert.ok(await page.waitFor(`(${swatch}) === ${JSON.stringify(shown)}`, 3000), `Escape did not restore the picker: ${shown} → ${await page.evaluate(swatch)}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('the Enter that picks an input method candidate does not add the color group', T, async () => {
      const { root, url } = await ctx.openNew('ime-enter');
      const tokens = path.join(root, 'project', 'tokens.json');
      const field = `document.querySelector('input[placeholder="Name, e.g. brand"]')`;
      const page = await (await ctx.browser()).load(url, { ready: `[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Add color group')` });
      try {
        await clickOn(page, `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add color group')`, 'Add color group');
        assert.ok(await page.waitFor(`document.activeElement === ${field}`, 5000), 'the name field did not take focus');
        const before = fs.readFileSync(tokens, 'utf8');
        await page.type('brand');
        // Safari's confirming Enter: key Enter, key code 229, isComposing already false.
        await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
        await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
        await new Promise(resolve => setTimeout(resolve, 600));
        assert.equal(fs.readFileSync(tokens, 'utf8'), before, 'the input method Enter added the group');
        assert.ok(await page.evaluate(`${field} !== null`), 'the input method Enter closed the dialog');
        await page.press('Enter');
        assert.ok(await until(() => fs.readFileSync(tokens, 'utf8') !== before, 8000), 'a plain Enter did not add the group');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('an asset tile gets a dark or light backdrop when its mark needs one', T, async () => {
      const svg = fill => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect x="10" y="10" width="20" height="20" fill="${fill}"/></svg>`;
      const { url } = await ctx.openNew('asset-tone', (c, dir) => {
        copyFixture('design-system', dir);
        const logos = path.join(dir, 'project/assets/Logos');
        fs.mkdirSync(logos, { recursive: true });
        fs.writeFileSync(path.join(logos, 'logo-white.svg'), svg('#ffffff'));
        fs.writeFileSync(path.join(logos, 'logo-on-light.svg'), svg('#ffffff'));
        fs.writeFileSync(path.join(logos, 'mark.svg'), svg('#fdfdfd'));
        fs.writeFileSync(path.join(logos, 'ink.svg'), svg('#111111'));
        fs.writeFileSync(path.join(logos, 'photo.png'), png([250, 250, 250]));
      });
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const tones = `Object.fromEntries([...document.querySelectorAll('figure')].map(tile => [tile.querySelector('img')?.alt, tile.firstElementChild?.dataset.tone ?? 'page']))`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Assets'))`, 'Assets');
        const want = { 'logo-white.svg': 'dark', 'logo-on-light.svg': 'light', 'mark.svg': 'dark', 'ink.svg': 'light', 'photo.png': 'page' };
        const matches = `(() => { const got = ${tones}; return ${JSON.stringify(Object.entries(want))}.every(([name, tone]) => got[name] === tone); })()`;
        assert.ok(await page.waitFor(matches, 8000), JSON.stringify(await page.evaluate(tones)));
        await page.evaluate(`[...document.querySelectorAll('figure')].find(tile => tile.innerText.startsWith('mark.svg')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
        assert.ok(await page.waitFor(`document.querySelector('aside[aria-label="Details of mark.svg"] [data-tone="dark"]')`, 5000), 'the details preview kept the page backdrop');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('Command/Ctrl-S in a field saves what was typed without leaving the field, on any keyboard layout', T, async () => {
      const { root, url } = await ctx.openNew('save-typed');
      const tokens = path.join(root, 'project', 'tokens.json');
      const field = `document.querySelector('input[aria-label^="ink value in"]')`;
      const mod = process.platform === 'darwin' ? { meta: true } : { ctrl: true };
      const page = await (await ctx.browser()).load(url, { ready: field });
      try {
        await page.evaluate(`(() => { const input = ${field}; input.scrollIntoView({ block: 'center' }); input.focus(); input.select(); })()`);
        await page.type('#123456');
        await page.press('s', mod);
        assert.ok(await until(() => fs.readFileSync(tokens, 'utf8').includes('#123456'), 8000), 'the typed value was not saved');
        assert.equal(await page.evaluate(`document.activeElement === ${field}`), true, 'the field lost focus');
        await page.evaluate(`${field}.select()`);
        await page.type('#654321');
        // A Russian layout: the S key types "ы".
        const key = { key: 'ы', code: 'KeyS', windowsVirtualKeyCode: 83, modifiers: mod.meta ? 4 : 2 };
        await page.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
        await page.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
        assert.ok(await until(() => fs.readFileSync(tokens, 'utf8').includes('#654321'), 8000), 'the non-Latin S did not save');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a token the page and the agent both changed keeps the agent’s value and the page’s other edits, without a conflict bar', T, async () => {
      const { root, url } = await ctx.openNew('token-clash');
      const tokens = path.join(root, 'project', 'tokens.json');
      const field = name => `document.querySelector('input[aria-label="${name} value in light"]')`;
      const page = await (await ctx.browser()).load(url, { ready: field('ink') });
      const typeInto = async (name, value) => {
        await page.evaluate(`(() => { const input = ${field(name)}; input.scrollIntoView({ block: 'center' }); input.focus(); input.select(); })()`);
        await page.type(value);
        await page.press('Enter');
        await page.evaluate(`${field(name)}.blur()`);
      };
      const light = () => {
        try {
          const tokensNow = JSON.parse(fs.readFileSync(tokens, 'utf8')).color.tokens;
          return Object.fromEntries(['accent', 'ink', 'warning'].map(name => [name, tokensNow.find(token => token.name === name)?.value?.light]));
        } catch {
          return null;
        }
      };
      try {
        await page.evaluate(`new MutationObserver(() => {
          const text = document.body.textContent;
          if (text.includes('was changed elsewhere while you were editing it')) window.sawConflictBar = true;
          if (text.includes('Merged changes to tokens.json')) window.saidBothKept = true;
        }).observe(document.body, { subtree: true, childList: true, characterData: true })`);
        await typeInto('accent', '#123456');
        await typeInto('ink', '#d06030');
        const disk = JSON.parse(fs.readFileSync(tokens, 'utf8'));
        assert.ok(!JSON.stringify(disk).includes('#d06030'), 'the page saved before the agent wrote, so nothing clashed');
        disk.color.tokens.find(token => token.name === 'ink').value.light = '#b04020';
        disk.color.tokens.push({ name: 'warning', value: { light: '#e0a000', dark: '#f0b020' } });
        fs.writeFileSync(tokens, `${JSON.stringify(disk, null, 2)}\n`);
        const want = { accent: '#123456', ink: '#b04020', warning: '#e0a000' };
        assert.ok(await until(() => JSON.stringify(light()) === JSON.stringify(want), 10000), JSON.stringify(light()));
        assert.ok(await page.waitFor(`${field('ink')}?.value === '#b04020'`, 5000), 'the page still shows its own ink');
        await new Promise(resolve => setTimeout(resolve, 1500));
        assert.deepEqual(light(), want, 'a later save put the page’s ink back');
        assert.equal(await page.evaluate('window.sawConflictBar === true'), false, 'the conflict bar came up');
        assert.equal(await page.evaluate('window.saidBothKept === true'), false, 'the page said both edits were kept');
      } finally {
        await page.close();
      }
    });

    it('a component preview cannot take focus from the page before it is used', T, async () => {
      const { root, url } = await ctx.openNew('preview-focus');
      const dir = path.join(root, 'project', 'components', 'Grabby');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'preview.html'), '<!-- @dsCard group="Inputs" height=80 -->\n<input id="grab"><dialog id="pop"><button>Close</button></dialog><script>window.tries = 0; setInterval(function () { window.tries++; document.getElementById("grab").focus(); if (window.tries === 10) document.getElementById("pop").showModal(); }, 40);</script>\n');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const frame = `document.querySelector('iframe[title="Grabby preview"]')`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Components'))`, 'Components');
        assert.ok(await page.waitFor(`${frame}?.contentWindow?.tries > 0`, 10000), 'the preview never ran');
        await page.evaluate(`(() => { const field = document.createElement('input'); field.id = 'typing-here'; document.body.append(field); field.focus(); })()`);
        const tries = await page.evaluate(`${frame}.contentWindow.tries`);
        assert.ok(await page.waitFor(`${frame}.contentWindow.tries > ${tries + 5}`, 5000));
        assert.ok(await page.waitFor(`${frame}.contentWindow.tries > 12`, 5000));
        assert.equal(await page.evaluate(`document.activeElement?.id`), 'typing-here', 'the preview took focus');
        assert.equal(await page.evaluate(`${frame}.contentDocument.getElementById('pop').open`), true, 'the dialog did not show');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('Escape typed outside a font picker open in a dialog closes the picker, and the next Escape the dialog', T, async () => {
      const { url } = await ctx.openNew('dialog-escape');
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const dialog = `!!document.querySelector('[role=dialog] input[placeholder^="Name, e.g. Display"]')`;
      const picker = `!!document.querySelector('[aria-label="Font of the set fonts"]')`;
      const openPicker = async () => {
        await clickOn(page, `document.querySelector('[role=dialog] [aria-label^="Font of the set:"]')`, 'the font picker');
        assert.ok(await page.waitFor(picker, 5000), 'the font picker did not open');
      };
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Typography'))`, 'Typography');
        await clickOn(page, `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add type set')`, 'Add type set');
        assert.ok(await page.waitFor(dialog, 5000), 'no dialog');
        // The focus back in the dialog's name field while the picker stays open.
        await openPicker();
        await page.evaluate(`document.querySelector('[role=dialog] input[placeholder^="Name, e.g. Display"]').focus()`);
        await page.press('Escape');
        assert.ok(await page.waitFor(`!(${picker})`, 3000), 'the picker stayed open');
        assert.equal(await page.evaluate(dialog), true, 'Escape closed the dialog with the picker');
        // The focus on the page itself.
        await openPicker();
        await page.evaluate(`document.activeElement.blur()`);
        await page.press('Escape');
        assert.ok(await page.waitFor(`!(${picker})`, 3000), 'the picker stayed open');
        assert.equal(await page.evaluate(dialog), true, 'Escape closed the dialog with the picker');
        await page.press('Escape');
        assert.ok(await page.waitFor(`!(${dialog})`, 3000), 'the next Escape left the dialog open');
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a number field that takes no negative numbers drops a typed minus sign and says so', T, async () => {
      const { root, url } = await ctx.openNew('number-minus', (c, dir) => {
        copyFixture('design-system', dir);
        const file = path.join(dir, 'project', 'tokens.json');
        const tokens = JSON.parse(fs.readFileSync(file, 'utf8'));
        tokens.shadow = { tokens: [{ name: 'shadow-sm', value: '0 1px 2px #00000033', usage: 'Cards.' }] };
        fs.writeFileSync(file, JSON.stringify(tokens));
      });
      const file = path.join(root, 'project', 'tokens.json');
      const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).shadow.tokens[0].value;
      const page = await (await ctx.browser()).load(url, { ready: `document.querySelector('button[aria-label^="Edit shadow-sm"]')` });
      const blur = `document.querySelector('input[aria-label="Shadow 1 blur"]')`;
      const said = `[...document.querySelectorAll('[aria-live="polite"]')].map(region => region.textContent).join(' | ')`;
      try {
        await page.evaluate(`document.querySelector('button[aria-label^="Edit shadow-sm"]').scrollIntoView({ block: 'center' })`);
        await clickOn(page, `document.querySelector('button[aria-label^="Edit shadow-sm"]')`, 'the shadow');
        assert.ok(await page.waitFor(blur, 5000), 'no shadow editor');
        await page.evaluate(`(() => { const input = ${blur}; input.focus(); input.select(); })()`);
        await page.type('-7');
        await page.press('Enter');
        assert.ok(await until(() => /^0(?:px)? 1px 7px /.test(saved()), 10000), `saved ${saved()}`);
        assert.ok(await page.waitFor(`(${said}).includes('Minus sign ignored. Shadow 1 blur doesn’t take negative numbers.')`, 3000), `said: ${await page.evaluate(said)}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a shadow field takes a number in px and refuses another unit, saying so', T, async () => {
      const { root, url } = await ctx.openNew('shadow-px', (c, dir) => {
        copyFixture('design-system', dir);
        const file = path.join(dir, 'project', 'tokens.json');
        const tokens = JSON.parse(fs.readFileSync(file, 'utf8'));
        tokens.shadow = { tokens: [{ name: 'shadow-sm', value: '0 1px 2px #00000033', usage: 'Cards.' }] };
        fs.writeFileSync(file, JSON.stringify(tokens));
      });
      const file = path.join(root, 'project', 'tokens.json');
      const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).shadow.tokens[0].value;
      const page = await (await ctx.browser()).load(url, { ready: `document.querySelector('button[aria-label^="Edit shadow-sm"]')` });
      const blur = `document.querySelector('input[aria-label="Shadow 1 blur"]')`;
      const said = `[...document.querySelectorAll('[aria-live="polite"]')].map(region => region.textContent).join(' | ')`;
      const enter = async (text) => {
        await page.evaluate(`(() => { const input = ${blur}; input.focus(); input.select(); })()`);
        await page.type(text);
        await page.press('Enter');
      };
      try {
        await page.evaluate(`document.querySelector('button[aria-label^="Edit shadow-sm"]').scrollIntoView({ block: 'center' })`);
        await clickOn(page, `document.querySelector('button[aria-label^="Edit shadow-sm"]')`, 'the shadow');
        assert.ok(await page.waitFor(blur, 5000), 'no shadow editor');
        await enter('10px');
        assert.ok(await until(() => /^0(?:px)? 1px 10px /.test(saved()), 10000), `saved ${saved()}`);
        await enter('3em');
        assert.ok(await page.waitFor(`(${said}).includes('Nothing changed. Shadow 1 blur takes a number in px.')`, 3000), `said: ${await page.evaluate(said)}`);
        assert.equal(await page.evaluate(`${blur}.value`), '10');
        assert.match(saved(), /^0(?:px)? 1px 10px /);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('a unitless line height above 4 is kept at 4, and the field says so', T, async () => {
      const { root, url } = await ctx.openNew('line-height-max');
      const file = path.join(root, 'project', 'tokens.json');
      const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).type.groups[0].styles[0].lineHeight;
      const page = await (await ctx.browser()).load(url, { ready: textIn('Warm paper surfaces') });
      const field = `[...document.querySelectorAll('label')].find(l => l.firstElementChild?.textContent === 'Line height')?.querySelector('input')`;
      const said = `[...document.querySelectorAll('[aria-live="polite"]')].map(region => region.textContent).join(' | ')`;
      try {
        await clickOn(page, `[...document.querySelectorAll('nav button')].find(b => b.textContent.startsWith('Typography'))`, 'Typography');
        assert.ok(await page.waitFor(`!!(${field})`, 5000), 'no line height field');
        await page.evaluate(`(() => { const input = ${field}; input.focus(); input.select(); })()`);
        await page.type('10');
        await page.press('Enter');
        assert.ok(await until(() => saved() === 4, 10000), `saved ${saved()}`);
        assert.ok(await page.waitFor(`(${said}).includes('Changed to 4. Line height can’t go higher.')`, 3000), `said: ${await page.evaluate(said)}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });

    it('starting a scrub commits the number typed into another field first', T, async () => {
      const { root, url } = await ctx.openNew('scrub-commit', (c, dir) => {
        copyFixture('design-system', dir);
        const file = path.join(dir, 'project', 'tokens.json');
        const tokens = JSON.parse(fs.readFileSync(file, 'utf8'));
        tokens.shadow = { tokens: [{ name: 'shadow-sm', value: '0 1px 2px #00000033', usage: 'Cards.' }] };
        fs.writeFileSync(file, JSON.stringify(tokens));
      });
      const file = path.join(root, 'project', 'tokens.json');
      const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).shadow.tokens[0].value;
      const page = await (await ctx.browser()).load(url, { ready: `document.querySelector('button[aria-label^="Edit shadow-sm"]')` });
      const blur = `document.querySelector('input[aria-label="Shadow 1 blur"]')`;
      const spread = `document.querySelector('[data-scrub-for="' + document.querySelector('input[aria-label="Shadow 1 spread"]').id + '"]')`;
      try {
        await page.evaluate(`document.querySelector('button[aria-label^="Edit shadow-sm"]').scrollIntoView({ block: 'center' })`);
        await clickOn(page, `document.querySelector('button[aria-label^="Edit shadow-sm"]')`, 'the shadow');
        assert.ok(await page.waitFor(blur, 5000), 'no shadow editor');
        await page.evaluate(`(() => { const input = ${blur}; input.focus(); input.select(); })()`);
        await page.type('9');
        const at = await page.evaluate(`(() => { const r = ${spread}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
        await page.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', buttons: 1, clickCount: 1 });
        for (let step = 1; step <= 5; step++) await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + step * 4, y: at.y, button: 'left', buttons: 1 });
        await page.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x + 20, y: at.y, button: 'left', buttons: 0, clickCount: 1 });
        assert.ok(await until(() => /^0(?:px)? 1px 9px [1-9]\d*px /.test(saved()), 10000), `saved ${saved()}`);
        assert.deepEqual(page.problems, []);
      } finally {
        await page.close();
      }
    });
  },
});

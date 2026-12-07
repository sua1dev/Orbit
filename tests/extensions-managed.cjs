'use strict';
// All extension code, browsing data and native dialog answers are disposable fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { _electron: electron } = require('playwright');
const { zip } = require('./extension-fixture.cjs');
const root = path.resolve(__dirname, '..');
const server = http.createServer((_request, response) => response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }).end('<!doctype html><title>Extension fixture</title><h1>Local fixture</h1>'));
let app, ui, origin, profile, fixture;
const errors = [];
async function eventually(read, test, label) { for (let i = 0; i < 100; i++) { const next = await read(); if (test(next)) return next; await new Promise(resolve => setTimeout(resolve, 70)); } throw Error(label); }
const state = () => ui.evaluate(() => window.browser.getState());
const action = (name, payload = {}) => ui.evaluate(([name, payload]) => window.browser.action(name, payload), [name, payload]);
async function launch() {
  const env = { ...process.env, ORBIT_PROFILE: profile, ORBIT_TEST_MODE: '1' }; delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({ args: [root], env }); ui = await app.firstWindow(); ui.on('pageerror', error => errors.push(error.message));
  await ui.waitForFunction(() => window.browser && document.querySelector('#workspaceSurface .pane'));
}
async function dialogs(openPath = null, response = 1) {
  await app.evaluate(({ dialog }, { openPath, response }) => {
    globalThis.extensionApprovals = [];
    dialog.showOpenDialog = async () => ({ canceled: !openPath, filePaths: openPath ? [openPath] : [] });
    dialog.showMessageBox = async (_window, options) => { globalThis.extensionApprovals.push(options); return { response }; };
  }, { openPath, response });
}
async function marker(urlPath, page = ui) {
  await page.evaluate(input => window.browser.action('navigate', { input }), origin + urlPath);
  const snapshot = await page.evaluate(() => window.browser.getState()), space = snapshot.activeSpaceId;
  const id = await eventually(() => app.evaluate(({ webContents, session }, { url, space, privateMode }) => webContents.getAllWebContents().find(contents => contents.getURL() === url && !contents.isLoading() && (privateMode || contents.session === session.fromPartition('persist:orbit-' + space)))?.id, { url: origin + urlPath, space, privateMode: snapshot.incognito }), Boolean, 'guest did not load');
  return app.evaluate(({ webContents }, id) => webContents.fromId(id).executeJavaScript('document.documentElement.dataset.extensionManaged'), id);
}
async function close() { if (app) { const current = app; app = null; await current.close(); } }
(async () => {
  fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'yuwol-managed-runtime-')); profile = path.join(fixture, 'profile');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); origin = 'http://127.0.0.1:' + server.address().port;
  const folder = path.join(fixture, 'source'); await fs.mkdir(folder);
  const extensionName = 'Managed runtime fixture';
  const manifest = { manifest_version: 3, name: '__MSG_appName__', default_locale: 'en', version: '1.0.0', content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['content.js'], run_at: 'document_end' }] };
  const messages = JSON.stringify({ appName: { message: extensionName } });
  const code = 'document.documentElement.dataset.extensionManaged="approved-copy";';
  await fs.writeFile(path.join(folder, 'manifest.json'), JSON.stringify(manifest)); await fs.writeFile(path.join(folder, 'content.js'), code);
  await fs.mkdir(path.join(folder, '_locales', 'en'), { recursive: true }); await fs.writeFile(path.join(folder, '_locales', 'en', 'messages.json'), messages);
  const archive = path.join(fixture, 'extension.zip'); await fs.writeFile(archive, zip([{ name: 'manifest.json', content: JSON.stringify(manifest) }, { name: 'content.js', content: code }, { name: '_locales/en/messages.json', content: messages }]));
  try {
    await launch(); const spaceId = (await state()).activeSpaceId;
    await dialogs(); await action('loadExtension', { path: folder }); assert.deepEqual((await state()).extensions, []);
    await dialogs(folder, 0); await action('loadExtension'); assert.deepEqual((await state()).extensions, []);
    assert.deepEqual(await fs.readdir(path.join(profile, 'managed-extensions')), []);
    await dialogs(archive); await action('installExtensionZip');
    let extension = (await state()).extensions.find(entry => entry.name === extensionName); assert.ok(extension?.enabled);
    const consent = await app.evaluate(() => globalThis.extensionApprovals[0]); assert.match(consent.detail, /127\.0\.0\.1/); assert.ok(consent.message.includes(extensionName));
    await assert.rejects(action('installExtensionZip'), /이미 설치/); assert.equal((await state()).extensions.length, 1);
    assert.equal((await fs.readdir(path.join(profile, 'managed-extensions'))).length, 1);
    assert.equal(await marker('/approved'), 'approved-copy');
    await close(); await launch(); extension = (await state()).extensions.find(entry => entry.id === extension.id); assert.ok(extension.enabled);
    assert.equal(await marker('/restarted'), 'approved-copy');
    await action('toggleExtension', { id: extension.id, enabled: false }); assert.equal(await marker('/disabled'), undefined);
    await close(); await launch(); assert.equal((await state()).extensions.find(entry => entry.id === extension.id).enabled, false);
    assert.equal(await marker('/still-disabled'), undefined);
    await action('toggleExtension', { id: extension.id, enabled: true }); assert.equal(await marker('/enabled'), 'approved-copy');
    await action('createSpace', { name: 'Other extension fixture' }); assert.deepEqual((await state()).extensions, []); assert.equal(await marker('/other-space'), undefined);
    await action('switchSpace', { id: spaceId }); assert.equal((await state()).extensions.length, 1);
    await dialogs(null, 1);
    const beforeFailedDelete = await state(), indexTemporary = path.join(profile, 'managed-extensions.json.tmp');
    await fs.mkdir(indexTemporary);
    await assert.rejects(action('deleteSpace', { id: spaceId }));
    const afterFailedDelete = await state();
    assert.deepEqual(afterFailedDelete.spaces, beforeFailedDelete.spaces);
    assert.deepEqual(afterFailedDelete.tabs.map(({ id, url, spaceId }) => ({ id, url, spaceId })), beforeFailedDelete.tabs.map(({ id, url, spaceId }) => ({ id, url, spaceId })));
    assert.equal(afterFailedDelete.activeSpaceId, beforeFailedDelete.activeSpaceId); assert.equal(afterFailedDelete.activeTabId, beforeFailedDelete.activeTabId);
    assert.equal(afterFailedDelete.extensions.find(entry => entry.id === extension.id).enabled, true);
    await fs.rmdir(indexTemporary); assert.equal(await marker('/after-failed-delete'), 'approved-copy');
    const next = app.waitForEvent('window'); await action('newIncognitoWindow'); const privateUI = await next; await privateUI.waitForFunction(() => window.browser);
    assert.deepEqual((await privateUI.evaluate(() => window.browser.getState())).extensions, []); assert.equal(await marker('/private', privateUI), undefined);
    await assert.rejects(privateUI.evaluate(() => window.browser.action('loadExtension')), /일반 창/); await privateUI.close();
    await action('removeExtension', { id: extension.id }); assert.deepEqual((await state()).extensions, []); assert.equal(await marker('/removed'), undefined);
    await close(); await launch(); assert.deepEqual((await state()).extensions, []);
    assert.deepEqual(errors, []);
    console.log('PASS folder consent/cancel, ZIP installation, actual content script, restart, disable persistence, enable, space/private isolation and removal');
  } finally { await close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await fs.rm(fixture, { recursive: true, force: true }); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });

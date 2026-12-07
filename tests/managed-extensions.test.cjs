'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createManagedExtensions, extractZip, safeName, limits } = require('../lib/managed-extensions.cjs');
const { zip } = require('./extension-fixture.cjs');
const { extensionDisplayName, permissionDisclosure } = require('../lib/extension-consent.cjs');
const manifest = { manifest_version: 3, name: 'Fixture', version: '1.0.0', content_scripts: [{ matches: ['https://example.com/*'], js: ['content.js'] }] };
async function fixture(t) { const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yuwol-extensions-')); t.after(() => fs.rm(dir, { recursive: true, force: true })); return dir; }
function sessions() {
  const bySpace = new Map();
  return space => {
    if (!bySpace.has(space)) {
      const loaded = new Map();
      bySpace.set(space, { extensions: { loadExtension: async directory => { const id = createHash('sha256').update(directory).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16))); loaded.set(id, directory); return { id, name: manifest.name, version: manifest.version }; }, removeExtension: id => loaded.delete(id), getAllExtensions: () => [...loaded.keys()] } });
    }
    return bySpace.get(space);
  };
}
test('ZIP extraction rejects Windows escapes, aliases, encryption, links, bombs and duplicate paths', async t => {
  const dir = await fixture(t);
  for (const name of ['../outside', '/absolute', 'C:/outside', 'a\\b', 'AUX.txt', 'folder./file', 'file:stream', 'x/../../escape']) assert.throws(() => safeName(name), name);
  const bad = [[{ name: '../escape', content: 'x' }], [{ name: 'secret', content: 'x', encrypted: true }], [{ name: 'link', content: '../escape', symlink: true }], [{ name: 'a', content: '' }, { name: 'A', content: '' }], [{ name: 'large', content: 'x', size: limits.file + 1 }], [{ name: 'bomb', content: Buffer.alloc(2 * 1024 * 1024), deflate: true }]];
  for (let i = 0; i < bad.length; i++) {
    const file = path.join(dir, i + '.zip'), target = path.join(dir, 'out' + i); await fs.writeFile(file, zip(bad[i])); await fs.mkdir(target);
    await assert.rejects(extractZip(file, target), undefined, 'malformed archive ' + i);
  }
  await assert.rejects(fs.access(path.join(dir, 'escape')));
});
test('Folder install owns its copy, restores by space, persists disable, rejects tampering and removes only its directory', async t => {
  const dir = await fixture(t), source = path.join(dir, 'source'), user = path.join(dir, 'profile'), sessionFor = sessions(); await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'manifest.json'), JSON.stringify(manifest)); await fs.writeFile(path.join(source, 'content.js'), 'original');
  const manager = createManagedExtensions(user, sessionFor), prepared = await manager.prepare(source); const extension = await manager.install({ ...prepared, spaceId: 'personal' });
  const duplicate = await manager.prepare(source); await assert.rejects(manager.install({ ...duplicate, spaceId: 'personal' }), /이미 설치/); await manager.discard(duplicate.directory);
  assert.equal(manager.snapshot('personal').length, 1); assert.equal(sessionFor('personal').extensions.getAllExtensions().length, 1);
  await fs.writeFile(path.join(source, 'content.js'), 'changed source');
  assert.equal(await fs.readFile(path.join(prepared.directory, 'content.js'), 'utf8'), 'original');
  let restored = createManagedExtensions(user, sessionFor); await restored.restore(new Set(['personal', 'other']));
  assert.equal(restored.snapshot('personal')[0].enabled, true); assert.deepEqual(restored.snapshot('other'), []);
  await restored.setEnabled('personal', extension.id, false); assert.deepEqual(sessionFor('personal').extensions.getAllExtensions(), []);
  restored = createManagedExtensions(user, sessionFor); await restored.restore(new Set(['personal'])); assert.equal(restored.snapshot('personal')[0].enabled, false);
  await restored.setEnabled('personal', extension.id, true); assert.equal(sessionFor('personal').extensions.getAllExtensions().length, 1);
  await fs.writeFile(path.join(prepared.directory, 'content.js'), 'tampered');
  sessionFor('personal').extensions.removeExtension(extension.id);
  restored = createManagedExtensions(user, sessionFor); await restored.restore(new Set(['personal']));
  assert.equal(restored.snapshot('personal')[0].enabled, false); assert.match(restored.snapshot('personal')[0].error, /변경/);
  await assert.rejects(restored.setEnabled('personal', extension.id, true), /변경/);
  await assert.rejects(restored.discard(source), /밖/);
  assert.equal(await restored.discardOwned(source), false);
  await restored.remove('personal', extension.id); assert.deepEqual(restored.snapshot('personal'), []); assert.equal(await fs.readFile(path.join(source, 'content.js'), 'utf8'), 'changed source');
  await assert.rejects(fs.access(prepared.directory));
});
test('A ZIP with one top directory installs and restores its manifest location; malformed imports are cleaned', async t => {
  const dir = await fixture(t), user = path.join(dir, 'profile'), filename = path.join(dir, 'fixture.zip'), sessionFor = sessions();
  await fs.writeFile(filename, zip([{ name: 'project/manifest.json', content: JSON.stringify(manifest) }, { name: 'project/content.js', content: 'fixture' }]));
  const manager = createManagedExtensions(user, sessionFor), prepared = await manager.prepare(filename, 'zip');
  await manager.install({ ...prepared, spaceId: 'one' });
  const restored = createManagedExtensions(user, sessionFor); await restored.restore(new Set(['one'])); assert.equal(restored.snapshot('one')[0].enabled, true);
  const before = await fs.readdir(manager.root); await fs.writeFile(filename, zip([{ name: 'readme', content: 'missing manifest' }]));
  await assert.rejects(manager.prepare(filename, 'zip')); assert.deepEqual(await fs.readdir(manager.root), before);
});
test('Failed persistence rolls back toggles and removal without deleting the approved files', async t => {
  const dir = await fixture(t), source = path.join(dir, 'source'), user = path.join(dir, 'profile'), sessionFor = sessions(); await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'manifest.json'), JSON.stringify(manifest)); await fs.writeFile(path.join(source, 'content.js'), 'approved');
  const manager = createManagedExtensions(user, sessionFor), prepared = await manager.prepare(source), extension = await manager.install({ ...prepared, spaceId: 'one' });
  await fs.mkdir(path.join(user, 'managed-extensions.json.tmp'));
  await assert.rejects(manager.setEnabled('one', extension.id, false)); assert.equal(manager.snapshot('one')[0].enabled, true); assert.equal(sessionFor('one').extensions.getAllExtensions().length, 1);
  await assert.rejects(manager.remove('one', extension.id)); assert.equal(manager.snapshot('one').length, 1); assert.equal(sessionFor('one').extensions.getAllExtensions().length, 1);
  await assert.rejects(manager.removeSpace('one')); assert.equal(manager.snapshot('one').length, 1); assert.equal(sessionFor('one').extensions.getAllExtensions().length, 1);
  assert.equal(await fs.readFile(path.join(prepared.directory, 'content.js'), 'utf8'), 'approved');
  await fs.rmdir(path.join(user, 'managed-extensions.json.tmp'));
  assert.equal(await manager.discardOwned(path.join(prepared.directory, 'nested')), true); await assert.rejects(fs.access(prepared.directory));
});
test('Consent checks every permission before truncating and discloses omitted counts', () => {
  const summary = permissionDisclosure({ permissions: Array.from({ length: 55 }, (_, i) => 'permission' + i), content_scripts: [{ matches: ['<all_urls>'] }] });
  assert.match(summary, /모든 웹사이트/); assert.match(summary, /총 56개/); assert.match(summary, /15개 표시/); assert.match(summary, /41개 생략/); assert.ok(summary.length < 4000);
  assert.match(permissionDisclosure({ host_permissions: ['https://*/*'] }), /모든 웹사이트/);
  assert.match(permissionDisclosure({ host_permissions: ['https://*.example.com/*'] }), /하위 도메인/);
  assert.match(permissionDisclosure({ permissions: ['file:///*'] }), /허용하지 않습니다/);
});
test('Consent resolves localized names with a bounded safe locale path', async t => {
  const dir = await fixture(t), locale = path.join(dir, '_locales', 'en'); await fs.mkdir(locale, { recursive: true });
  await fs.writeFile(path.join(locale, 'messages.json'), JSON.stringify({ AppName: { message: 'Localized fixture' } }));
  assert.equal(await extensionDisplayName(dir, { name: '__MSG_appName__', default_locale: 'en' }), 'Localized fixture');
  assert.match(await extensionDisplayName(dir, { name: '__MSG_appName__', default_locale: '../../' }), /번역을 읽지 못한/);
  assert.equal(await extensionDisplayName(dir, { name: 'Plain fixture' }), 'Plain fixture');
});

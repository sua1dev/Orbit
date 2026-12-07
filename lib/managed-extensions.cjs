'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const yauzl = require('yauzl');
const { resolveExtensionDirectory } = require('./extension-path.cjs');

const limits = Object.freeze({ files: 3000, total: 128 * 1024 * 1024, file: 32 * 1024 * 1024, zip: 64 * 1024 * 1024, depth: 20 });
const folderPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const idPattern = /^[a-p]{32}$/;
const spacePattern = /^[a-zA-Z0-9-]{1,100}$/;

function safeName(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || value.startsWith('/') || value.length > 220) throw Error('안전하지 않은 확장 파일 경로입니다.');
  const parts = value.replace(/\/$/, '').split('/');
  if (parts.length > limits.depth || parts.some(part => !part || part === '.' || part === '..' || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) throw Error('안전하지 않은 확장 파일 경로입니다.');
  return parts.join('/');
}
function budget() {
  let count = 0, total = 0;
  return size => {
    if (!Number.isSafeInteger(size) || size < 0 || size > limits.file || ++count > limits.files || (total += size) > limits.total) throw Error('확장 프로그램의 파일 수 또는 크기 제한을 초과했습니다.');
  };
}
async function transfer(input, filename, max) {
  let size = 0;
  const bound = new Transform({ transform(chunk, _encoding, callback) {
    size += chunk.length;
    callback(size > max ? Error('확장 파일의 크기가 변경되었거나 제한을 초과했습니다.') : null, chunk);
  } });
  await pipeline(input, bound, createWriteStream(filename, { flags: 'wx' }));
  if (size !== max) throw Error('확장 파일 크기가 일치하지 않습니다.');
}
async function walk(directory) {
  const charge = budget(), files = [];
  const visit = async (base, prefix = '') => {
    const entries = await fs.readdir(base, { withFileTypes: true });
    for (const entry of entries) {
      const relative = safeName(prefix + entry.name), filename = path.join(base, entry.name), stat = await fs.lstat(filename);
      if (stat.isSymbolicLink() || !stat.isFile() && !stat.isDirectory()) throw Error('링크나 특수 파일은 확장 프로그램에 포함할 수 없습니다.');
      charge(stat.isDirectory() ? 0 : stat.size);
      if (stat.isDirectory()) await visit(filename, relative + '/');
      else files.push({ relative, filename, size: stat.size });
    }
  };
  await visit(directory);
  return files.sort((a, b) => a.relative.localeCompare(b.relative));
}
async function fingerprint(directory) {
  const hash = createHash('sha256');
  for (const file of await walk(directory)) {
    hash.update(file.relative + '\0' + file.size + '\0');
    let size = 0;
    for await (const chunk of createReadStream(file.filename)) {
      size += chunk.length;
      if (size > file.size) throw Error('확장 파일이 변경되었습니다.');
      hash.update(chunk);
    }
    if (size !== file.size) throw Error('확장 파일이 변경되었습니다.');
  }
  return hash.digest('hex');
}
async function copyFolder(source, target) {
  for (const file of await walk(source)) {
    const output = path.join(target, file.relative);
    await fs.mkdir(path.dirname(output), { recursive: true });
    await transfer(createReadStream(file.filename), output, file.size);
  }
}
async function extractZip(filename, target) {
  if ((await fs.stat(filename)).size > limits.zip) throw Error('ZIP 파일은 64MB 이하여야 합니다.');
  const zip = await new Promise((resolve, reject) => yauzl.open(filename, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true }, (error, value) => error ? reject(error) : resolve(value)));
  const charge = budget(), seen = new Set();
  try {
    await new Promise((resolve, reject) => {
      let failed = false;
      const fail = error => { if (!failed) { failed = true; zip.close(); reject(error); } };
      zip.on('error', fail);
      zip.on('end', resolve);
      zip.on('entry', entry => {
        (async () => {
          const relative = safeName(entry.fileName), key = relative.toLowerCase();
          if (seen.has(key)) throw Error('ZIP에 중복된 파일 경로가 있습니다.');
          seen.add(key);
          if (entry.generalPurposeBitFlag & 1) throw Error('암호화된 ZIP은 설치할 수 없습니다.');
          const type = (entry.externalFileAttributes >>> 16) & 0o170000;
          if (type && type !== 0o100000 && type !== 0o040000) throw Error('ZIP에 링크나 특수 파일이 포함되어 있습니다.');
          charge(entry.uncompressedSize);
          if (entry.uncompressedSize > 1024 * 1024 && entry.uncompressedSize > Math.max(1, entry.compressedSize) * 300) throw Error('ZIP 압축 비율이 너무 높습니다.');
          const output = path.join(target, relative);
          if (entry.fileName.endsWith('/')) await fs.mkdir(output, { recursive: true });
          else {
            await fs.mkdir(path.dirname(output), { recursive: true });
            const input = await new Promise((done, no) => zip.openReadStream(entry, (error, value) => error ? no(error) : done(value)));
            await transfer(input, output, entry.uncompressedSize);
          }
          if (!failed) zip.readEntry();
        })().catch(fail);
      });
      zip.readEntry();
    });
  } finally { zip.close(); }
}

function createManagedExtensions(userData, sessionFor) {
  const root = path.resolve(userData, 'managed-extensions');
  const index = path.resolve(userData, 'managed-extensions.json');
  const records = new Map();
  let queue = Promise.resolve();
  const enqueue = operation => { const result = queue.then(operation); queue = result.catch(() => {}); return result; };
  const directory = record => path.join(root, record.folder);
  async function save() {
    await fs.mkdir(userData, { recursive: true });
    await fs.writeFile(index + '.tmp', JSON.stringify([...records.values()].map(({ error: _error, ...record }) => record), null, 2));
    await fs.rename(index + '.tmp', index);
  }
  function snapshot(spaceId) { return [...records.values()].filter(record => record.spaceId === spaceId).map(({ folder: _folder, digest: _digest, ...record }) => ({ ...record })); }
  async function discard(target) {
    const relative = path.relative(root, path.resolve(target));
    if (!folderPattern.test(relative)) throw Error('관리 폴더 밖의 파일은 삭제하지 않습니다.');
    await fs.rm(path.join(root, relative), { recursive: true, force: true });
  }
  async function discardOwned(target) {
    if (typeof target !== 'string') return false;
    const relative = path.relative(root, path.resolve(target));
    if (!relative || path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) return false;
    const folder = relative.split(path.sep)[0];
    if (!folderPattern.test(folder)) return false;
    await discard(path.join(root, folder));
    return true;
  }
  async function prepare(selected, kind = 'folder') {
    await fs.mkdir(root, { recursive: true });
    const folder = randomUUID(), target = path.join(root, folder);
    await fs.mkdir(target);
    try {
      if (kind === 'zip') {
        await extractZip(selected, target);
        // Archive authors commonly put all files inside a single project folder.
        let entry = await resolveExtensionDirectory(target).catch(() => null);
        if (!entry) {
          const children = await fs.readdir(target, { withFileTypes: true });
          if (children.length !== 1 || !children[0].isDirectory()) throw Error('ZIP 안에서 manifest.json을 찾지 못했습니다.');
          entry = await resolveExtensionDirectory(path.join(target, children[0].name));
        }
        return { folder, directory: entry.directory, manifest: entry.manifest, digest: await fingerprint(target) };
      }
      const source = await resolveExtensionDirectory(selected);
      await copyFolder(source.directory, target);
      const entry = await resolveExtensionDirectory(target);
      return { folder, directory: entry.directory, manifest: entry.manifest, digest: await fingerprint(target) };
    } catch (error) { await discard(target); throw error; }
  }
  const activate = async record => {
    const base = directory(record);
    if ((await fs.lstat(base)).isSymbolicLink()) throw Error('관리 폴더가 링크로 변경되어 실행을 중단했습니다.');
    if (await fingerprint(base) !== record.digest) throw Error('확장 파일이 변경되어 실행을 중단했습니다. 제거 후 다시 설치하세요.');
    const entry = await resolveExtensionDirectory(path.join(base, record.subdir || ''));
    const extension = await sessionFor(record.spaceId).extensions.loadExtension(entry.directory, { allowFileAccess: false });
    if (record.id && record.id !== extension.id) { sessionFor(record.spaceId).extensions.removeExtension(extension.id); throw Error('확장 ID가 변경되었습니다. 다시 설치하세요.'); }
    record.id = extension.id;
    if (typeof extension.name === 'string' && extension.name.trim()) record.name = extension.name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, 100);
    record.error = null;
    return extension;
  };
  return {
    root, prepare, discard, discardOwned, snapshot,
    install: prepared => enqueue(async () => {
      if ([...records.values()].some(record => record.spaceId === prepared.spaceId && record.digest === prepared.digest)) throw Error('이미 설치된 확장 프로그램입니다. 기존 항목에서 사용 여부를 변경하세요.');
      if (!spacePattern.test(prepared.spaceId) || records.size >= 100) throw Error('확장 프로그램 설치 한도를 초과했습니다.');
      const record = { folder: prepared.folder, subdir: path.relative(path.join(root, prepared.folder), prepared.directory), spaceId: prepared.spaceId, digest: prepared.digest,
        name: String(prepared.manifest.name || '확장 프로그램').slice(0, 100), version: String(prepared.manifest.version || '').slice(0, 40), enabled: true };
      const extension = await activate(record);
      const key = record.spaceId + ':' + record.id, previous = records.get(key);
      records.set(key, record);
      try { await save(); } catch (error) {
        records.delete(key); sessionFor(record.spaceId).extensions.removeExtension(record.id);
        if (previous) { records.set(key, previous); if (previous.enabled) await activate(previous); }
        throw error;
      }
      if (previous && previous.folder !== record.folder) await discard(directory(previous)).catch(error => console.error('Old extension copy was retained:', error.message));
      return extension;
    }),
    restore: validSpaces => enqueue(async () => {
      try {
        if ((await fs.stat(index)).size > 1024 * 1024) return;
        const entries = JSON.parse(await fs.readFile(index, 'utf8'));
        if (!Array.isArray(entries)) return;
        for (const entry of entries.slice(0, 100)) {
          if (!entry || !validSpaces.has(entry.spaceId) || !idPattern.test(entry.id) || !folderPattern.test(entry.folder) || !/^[a-f0-9]{64}$/.test(entry.digest) || typeof entry.subdir !== 'string') continue;
          const base = directory(entry), target = path.resolve(base, entry.subdir), relative = path.relative(base, target);
          if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) continue;
          const record = { id: entry.id, folder: entry.folder, subdir: relative, spaceId: entry.spaceId, digest: entry.digest, name: String(entry.name || '확장 프로그램').slice(0, 100), version: String(entry.version || '').slice(0, 40), enabled: entry.enabled !== false };
          records.set(record.spaceId + ':' + record.id, record);
          if (record.enabled) try { await activate(record); } catch (error) { record.enabled = false; record.error = error.message; }
        }
      } catch (error) { if (error.code !== 'ENOENT') console.error('Extension list could not be restored:', error.message); }
    }),
    setEnabled: (spaceId, id, enabled) => enqueue(async () => {
      const record = records.get(spaceId + ':' + id);
      if (!record) throw Error('설치된 확장 프로그램을 찾지 못했습니다.');
      const previous = record.enabled;
      if (enabled) await activate(record);
      else sessionFor(spaceId).extensions.removeExtension(id);
      record.enabled = enabled;
      try { await save(); } catch (error) {
        record.enabled = previous;
        if (previous) await activate(record).catch(failure => { record.enabled = false; record.error = failure.message; });
        else sessionFor(spaceId).extensions.removeExtension(id);
        throw error;
      }
    }),
    remove: (spaceId, id) => enqueue(async () => {
      const key = spaceId + ':' + id, record = records.get(key);
      if (!record) return;
      sessionFor(spaceId).extensions.removeExtension(id);
      records.delete(key);
      try { await save(); } catch (error) {
        records.set(key, record);
        if (record.enabled) await activate(record).catch(failure => { record.enabled = false; record.error = failure.message; });
        throw error;
      }
      await discard(directory(record)).catch(error => console.error('Removed extension copy was retained:', error.message));
    }),
    removeSpace: spaceId => enqueue(async () => {
      const removed = [...records.values()].filter(record => record.spaceId === spaceId);
      for (const record of removed) { sessionFor(spaceId).extensions.removeExtension(record.id); records.delete(spaceId + ':' + record.id); }
      try { await save(); } catch (error) {
        for (const record of removed) {
          records.set(spaceId + ':' + record.id, record);
          if (record.enabled) await activate(record).catch(failure => { record.enabled = false; record.error = failure.message; });
        }
        throw error;
      }
      for (const record of removed) await discard(directory(record)).catch(error => console.error('Removed space extension copy was retained:', error.message));
    }),
  };
}

module.exports = { createManagedExtensions, extractZip, safeName, fingerprint, limits };

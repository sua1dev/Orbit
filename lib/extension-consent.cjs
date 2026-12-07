'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const clean = (value, limit) => String(value || '').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, limit);
async function extensionDisplayName(directory, manifest) {
  const raw = typeof manifest.name === 'string' ? manifest.name : '';
  const localized = /^__MSG_([a-zA-Z0-9_@]+)__$/i.exec(raw);
  if (!localized) return clean(raw, 100) || '확장 프로그램';
  if (typeof manifest.default_locale === 'string' && /^[a-zA-Z0-9_-]{1,35}$/.test(manifest.default_locale)) {
    try {
      const filename = path.join(directory, '_locales', manifest.default_locale, 'messages.json');
      const stat = await fs.lstat(filename);
      if (stat.isFile() && !stat.isSymbolicLink() && stat.size <= 1024 * 1024) {
        const messages = JSON.parse(await fs.readFile(filename, 'utf8'));
        const key = Object.keys(messages).find(key => key.toLowerCase() === localized[1].toLowerCase());
        const message = messages[key]?.message;
        if (typeof message === 'string' && message.trim()) return clean(message, 100);
      }
    } catch {}
  }
  return '이름 번역을 읽지 못한 확장 프로그램 (' + clean(localized[1], 50) + ')';
}
function permissionDisclosure(manifest) {
  const content = (Array.isArray(manifest.content_scripts) ? manifest.content_scripts : []).flatMap(script => Array.isArray(script?.matches) ? script.matches : []);
  const permissions = [...new Set([...(Array.isArray(manifest.permissions) ? manifest.permissions : []), ...(Array.isArray(manifest.host_permissions) ? manifest.host_permissions : []), ...content].filter(value => typeof value === 'string').map(value => value.trim()))];
  const broad = permissions.some(value => value === '<all_urls>' || /^(?:\*|https?|ftp|wss?):\/\/\*(?:\/|$)/i.test(value));
  const subdomains = permissions.some(value => /:\/\/\*\./.test(value));
  const displayed = permissions.slice(0, 15).map(value => clean(value, 100));
  const result = [];
  if (broad) result.push('주의: 모든 웹사이트에 대한 광범위한 접근 권한을 요청합니다.');
  else if (subdomains) result.push('여러 하위 도메인에 대한 사이트 접근 권한을 요청합니다.');
  if (permissions.some(value => /^file:\/\//i.test(value))) result.push('로컬 파일 접근 요청이 포함되어 있습니다. Yuwol에서는 허용하지 않습니다.');
  result.push(`요청 권한·사이트 범위: 총 ${permissions.length}개`);
  if (displayed.length) result.push(displayed.join(', ')); else result.push('명시된 권한 없음');
  if (permissions.length > displayed.length) result.push(`전체 ${permissions.length}개 중 ${displayed.length}개 표시 · 나머지 ${permissions.length - displayed.length}개 생략. 광범위한 사이트 접근 여부는 전체 목록을 검사했습니다.`);
  if (permissions.slice(0, 15).some(value => value.length > 100)) result.push('긴 권한 주소는 앞부분 100자만 표시합니다.');
  return result.join('\n');
}
module.exports = { extensionDisplayName, permissionDisclosure };

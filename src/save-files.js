import { strFromU8, strToU8, unzlibSync, zlibSync } from 'fflate';
import { recordResult } from './campaign-progress.js';

export const slotCount = 3;
export const maxNameLength = 18;
const cookieLifetime = 60 * 60 * 24 * 365;
const maxParts = 20;
const maxRecordBytes = 256_000;

function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(3)), (part) => part.toString(16)).join('-');
}

function parseFile(raw) {
  if (!raw) return null;
  try {
    const json = raw.startsWith('~')
      ? strFromU8(unzlibSync(strToU8(atob(raw.slice(1)), true), { out: new Uint8Array(maxRecordBytes) }))
      : decodeURIComponent(raw);
    const file = JSON.parse(json);
    if (typeof file?.id === 'string' && typeof file.name === 'string' &&
        file.name.trim() && file.name.length <= maxNameLength &&
        Number.isSafeInteger(file.score) && Number.isSafeInteger(file.best) &&
        file.best >= Math.max(0, file.score)) return file;
  } catch {
    // A malformed file only affects its own slot.
  }
  return null;
}

function encodeFile(file) {
  const bytes = strToU8(JSON.stringify(file));
  if (bytes.length > maxRecordBytes) throw new RangeError('Save file exceeds checkpoint capacity.');
  if (!file.checkpoint) return encodeURIComponent(strFromU8(bytes));
  return '~' + btoa(strFromU8(zlibSync(bytes, { level: 3 }), true));
}

export function createSaveFiles(document) {
  const sessionFiles = new Map();
  const base = new URL('.', document.baseURI);
  const path = base.pathname.replace(/%[0-9a-f]{2}/gi, (escape) => escape.toUpperCase());
  const pathKey = encodeURIComponent(path);
  const secure = base.protocol === 'https:' ? '; Secure' : '';
  const attributes = `; Path=${path}; SameSite=Lax${secure}`;
  const keyFor = (index) => `ornament_save_v2_${pathKey}_${index + 1}`;
  const partSize = Math.max(1, 3900 - attributes.length - keyFor(0).length - 60);

  function cookies() {
    try {
      return new Map(document.cookie.split(';').filter(Boolean).map((part) => {
        const field = part.trim();
        const split = field.indexOf('=');
        return [field.slice(0, split), field.slice(split + 1)];
      }));
    } catch {
      return new Map();
    }
  }

  function put(key, value) {
    document.cookie = `${key}=${value}; Max-Age=${value ? cookieLifetime : 0}${attributes}`;
  }

  function partKeys(key, raw) {
    const manifest = /^@([a-f0-9-]+):(\d+)$/.exec(raw ?? '');
    const count = Number(manifest?.[2]);
    return count > 0 && count <= maxParts
      ? Array.from({ length: count }, (_, index) => `${key}.${manifest[1]}.${index}`)
      : [];
  }

  function storedFile(index, jar) {
    const key = keyFor(index);
    const raw = jar.get(key);
    if (!raw?.startsWith('@')) return parseFile(raw);
    const keys = partKeys(key, raw);
    return keys.length && keys.every((part) => jar.has(part))
      ? parseFile(keys.map((part) => jar.get(part)).join(''))
      : null;
  }

  function read(index) {
    if (sessionFiles.has(index)) return sessionFiles.get(index);
    return storedFile(index, cookies());
  }

  function write(index, file) {
    const key = keyFor(index);
    const previous = cookies().get(key);
    const parts = [];
    let committed = false;
    try {
      let value = file ? encodeFile(file) : '';
      if (value.length > partSize) {
        const count = Math.ceil(value.length / partSize);
        if (count > maxParts) throw new RangeError('Save file exceeds cookie capacity.');
        const manifest = `@${newId()}:${count}`;
        parts.push(...partKeys(key, manifest));
        parts.forEach((part, index) => put(part, value.slice(index * partSize, (index + 1) * partSize)));
        const staged = cookies();
        if (parts.map((part) => staged.get(part)).join('') !== value) throw new Error('Checkpoint cookies unavailable.');
        value = manifest;
      }
      // Publish the new file only after all its parts are readable.
      put(key, value);
      committed = (cookies().get(key) ?? '') === value;
    } catch {
      // Keep changes available for this page session if cookies are unavailable.
    }
    try {
      for (const part of committed ? partKeys(key, previous) : parts) put(part, '');
    } catch {
      // Unreferenced parts expire with the ordinary cookie lifetime.
    }
    if (committed) sessionFiles.delete(index);
    else sessionFiles.set(index, file);
  }

  return {
    read,
    get hasSessionFiles() { return sessionFiles.size > 0; },
    isSessionFile: (index) => sessionFiles.has(index),
    create(index, name) {
      name = name.trim();
      if (!name || name.length > maxNameLength || read(index)) return null;
      const file = { id: newId(), name, score: 0, best: 0 };
      write(index, file);
      return file;
    },
    saveCheckpoint(index, id, score, checkpoint) {
      const file = read(index);
      if (file?.id !== id || !Number.isSafeInteger(score)) return;
      if (file.score === score && JSON.stringify(file.checkpoint) === JSON.stringify(checkpoint)) return;
      write(index, { ...file, score, best: Math.max(file.best, score), checkpoint });
    },
    saveResult(index, id, levelId, result) {
      const file = read(index);
      if (file?.id !== id) return;
      const campaign = recordResult(file.campaign, levelId, result);
      if (campaign === file.campaign) return;
      write(index, { ...file, campaign });
      return { previous: file.campaign?.[levelId], record: campaign[levelId] };
    },
    erase(index, id) {
      if (read(index)?.id === id) write(index, null);
    },
  };
}

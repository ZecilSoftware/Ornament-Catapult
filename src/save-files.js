export const slotCount = 3;
export const maxNameLength = 18;
const cookieLifetime = 60 * 60 * 24 * 365;

function parseFile(raw) {
  try {
    const file = JSON.parse(decodeURIComponent(raw));
    if (typeof file?.id === 'string' && typeof file.name === 'string' &&
        file.name.trim() && file.name.length <= maxNameLength &&
        Number.isSafeInteger(file.score) && Number.isSafeInteger(file.best) &&
        file.best >= Math.max(0, file.score)) return file;
  } catch {
    // A malformed file only affects its own slot.
  }
  return null;
}

export function createSaveFiles(document) {
  const sessionFiles = new Map();
  const path = new URL('.', document.baseURI).pathname;
  const secure = new URL(document.baseURI).protocol === 'https:' ? '; Secure' : '';
  const keyFor = (index) => `ornament_save_v1_${index + 1}=`;

  function cookieValue(index) {
    const key = keyFor(index);
    try {
      return document.cookie.split(';').map((part) => part.trim())
        .find((part) => part.startsWith(key))?.slice(key.length) ?? '';
    } catch {
      return '';
    }
  }

  function read(index) {
    if (sessionFiles.has(index)) return sessionFiles.get(index);
    return parseFile(cookieValue(index));
  }

  function write(index, file) {
    const value = file ? encodeURIComponent(JSON.stringify(file)) : '';
    try {
      document.cookie = keyFor(index) + value +
        `; Max-Age=${file ? cookieLifetime : 0}; Path=${path}; SameSite=Lax${secure}`;
      if (cookieValue(index) === value) {
        sessionFiles.delete(index);
        return;
      }
    } catch {
      // Keep changes available for this page session if cookies are unavailable.
    }
    sessionFiles.set(index, file);
  }

  return {
    read,
    get hasSessionFiles() { return sessionFiles.size > 0; },
    isSessionFile: (index) => sessionFiles.has(index),
    create(index, name) {
      name = name.trim();
      if (!name || name.length > maxNameLength || read(index)) return null;
      const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join('-');
      const file = { id, name, score: 0, best: 0 };
      write(index, file);
      return file;
    },
    saveScore(index, id, score) {
      const file = read(index);
      if (file?.id !== id || file.score === score || !Number.isSafeInteger(score)) return;
      write(index, { ...file, score, best: Math.max(file.best, score) });
    },
    erase(index, id) {
      if (read(index)?.id === id) write(index, null);
    },
  };
}

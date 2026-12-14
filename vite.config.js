import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { defineConfig } from 'vite';

const workerTemplate = new URL('./src/service-worker.js', import.meta.url);
const musicModule = 'virtual:music-library';

async function listPublicFiles(publicDir) {
  return (await readdir(publicDir, { withFileTypes: true, recursive: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(publicDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

function appPublicAssets() {
  let publicDir;

  return {
    name: 'ornament-catapult-public-assets',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    resolveId(id) {
      if (id === musicModule) return '\0' + musicModule;
    },
    async load(id) {
      if (id !== '\0' + musicModule) return;
      const files = await listPublicFiles(publicDir);
      const tracks = files.filter((file) => /^audio\/music\/[^/]+\.mp3$/i.test(file));
      return `export default ${JSON.stringify(tracks)};`;
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const worker = await readFile(workerTemplate, 'utf8');
        const publicFiles = await listPublicFiles(publicDir);
        const files = [...Object.keys(bundle), ...publicFiles].sort();
        const hash = createHash('sha256').update(worker).update(JSON.stringify(files));
        for (const file of files) {
          const output = bundle[file];
          hash.update(output ? output.code ?? output.source : await readFile(join(publicDir, file)));
        }

        const release = hash.digest('hex').slice(0, 16);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `const release = ${JSON.stringify(release)};\nconst files = ${JSON.stringify(files)};\n\n${worker}`,
        });
      },
    },
  };
}

export default defineConfig({ plugins: [appPublicAssets()] });

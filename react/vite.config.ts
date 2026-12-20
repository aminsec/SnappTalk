import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const GZIP_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.svg',
  '.xml',
  '.txt',
  '.wasm',
]);
const GZIP_MIN_BYTES = 1024;

function gzipStatic(): Plugin {
  let outDir = '';

  return {
    name: 'gzip-static',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const compressDirectory = (directory: string) => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          const fullPath = path.join(directory, entry.name);

          if (entry.isDirectory()) {
            compressDirectory(fullPath);
            continue;
          }

          if (
            !GZIP_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) ||
            fs.statSync(fullPath).size < GZIP_MIN_BYTES
          ) {
            continue;
          }

          const gzipped = zlib.gzipSync(fs.readFileSync(fullPath), {
            level: zlib.constants.Z_BEST_COMPRESSION,
          });
          fs.writeFileSync(`${fullPath}.gz`, gzipped);
        }
      };

      compressDirectory(outDir);
    },
  };
}

function emojiJsxRuntimePlugin(): Plugin {
  return {
    name: 'emoji-jsx-runtime',
    config(config) {
      config.optimizeDeps ??= {};
      config.optimizeDeps.include = (config.optimizeDeps.include ?? []).filter(
        (dependency) =>
          dependency !== 'react/jsx-runtime' &&
          dependency !== 'react/jsx-dev-runtime'
      );
      config.optimizeDeps.exclude = Array.from(
        new Set([
          ...(config.optimizeDeps.exclude ?? []),
          'react/jsx-runtime',
          'react/jsx-dev-runtime',
        ])
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), emojiJsxRuntimePlugin(), gzipStatic()],
  server: {
    port: 1010,
    host: '0.0.0.0',
    allowedHosts: ['mongox'],
  },
  resolve: {
    alias: [
      {
        find: /^react\/jsx-runtime$/,
        replacement: path.resolve(__dirname, './src/shared/utils/emojiJsxRuntime.ts'),
      },
      {
        find: /^react\/jsx-dev-runtime$/,
        replacement: path.resolve(__dirname, './src/shared/utils/emojiJsxRuntime.ts'),
      },
      {
        find: '@',
        replacement: path.resolve(__dirname, './src'),
      },
    ],
  },
});


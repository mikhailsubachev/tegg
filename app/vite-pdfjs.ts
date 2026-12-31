// D-3606 (docs/contracts/ms6-trash-media.md §13): pdf.js's data files, as the bundle's `/pdfjs/`: the character maps, the
// stand-in fonts and the picture decoders as plain JavaScript (the CSP allows no WebAssembly). pdf.js asks for them by
// name when a PDF needs one, so they keep their names.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

function dataFiles(): Map<string, string> {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const files = new Map<string, string>([['pdfjs/LICENSE', join(root, 'LICENSE')]]);
  for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
    for (const name of readdirSync(join(root, dir))) {
      if (dir === 'wasm' && !name.endsWith('_nowasm_fallback.js') && !/^LICENSE_.*(JBIG2|OPENJPEG)$/.test(name)) continue;
      files.set(`pdfjs/${dir}/${name}`, join(root, dir, name));
    }
  }
  return files;
}

export function pdfjsData(): Plugin {
  return {
    name: 'tegg-pdfjs-data',
    generateBundle() {
      for (const [fileName, file] of dataFiles()) this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
    },
    configureServer(server) {
      const files = dataFiles();
      server.middlewares.use((req, res, next) => {
        const file = files.get(decodeURIComponent((req.url ?? '').split('?')[0]).slice(1));
        if (!file) { next(); return; }
        res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
        res.end(readFileSync(file));
      });
    },
  };
}

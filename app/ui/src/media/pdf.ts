// D-3606 (docs/contracts/ms6-trash-media.md §13): opening a vault PDF with pdf.js. Only `PdfPages` imports it, so pdf.js
// loads with the first PDF page. The `legacy` build is the one for the web views of macOS 14 and older Android phones.
import { PDFWorker, getDocument, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { mediaUrl } from '../ipc/media';

export type PdfFailure = 'failed' | 'locked';

/** Opens the vault's file `path`; rejects with a `PdfFailure`. Aborting `signal` closes it and
 *  ends its worker, also after it was opened. */
export async function openPdf(path: string, signal: AbortSignal): Promise<PDFDocumentProxy> {
  let end = () => {};
  try {
    const r = await fetch(mediaUrl(path), { signal });
    if (!r.ok) throw new Error(`the file can't be read: ${r.status}`);
    const data = new Uint8Array(await r.arrayBuffer());
    signal.throwIfAborted();
    const port = new Worker(new URL('./pdfWorker.ts', import.meta.url), { type: 'module' });
    const worker = PDFWorker.create({ port });
    const at = (dir: string) => new URL(`/pdfjs/${dir}/`, location.href).href;
    // No WebAssembly: the CSP doesn't allow it (`script-src`), so the decoders are the JavaScript ones.
    const task = getDocument({ data, worker, useWasm: false, cMapUrl: at('cmaps'), cMapPacked: true, standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm') });
    // pdf.js doesn't notice when a worker it was given can't start (an old web view): it would wait for ever.
    const broken = new Promise<never>((_, no) => { port.addEventListener('error', () => no(new Error("pdf.js's worker can't run")), { once: true }); });
    end = () => { void task.destroy().catch(() => {}).finally(() => { worker.destroy(); port.terminate(); }); };
    signal.addEventListener('abort', end, { once: true });
    return await Promise.race([task.promise, broken]);
  } catch (e) {
    end();
    throw (e as Error)?.name === 'PasswordException' ? 'locked' : 'failed';
  }
}

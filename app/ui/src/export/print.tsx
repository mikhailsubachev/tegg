// Slice EX-1 (docs/contracts/v1-export.md §5, §6.3; FR-EXP-02…FR-EXP-05): the page the PDF is printed from, in a window that is
// never shown. It gets the note as built by the main window, draws it, breaks its pages and says when it is ready. It imports
// nothing of the app that reads or writes the vault, and calls only its own two commands (NFR-SEC-03). Without frames in a hidden
// window, nothing here may wait for `requestAnimationFrame`.
import { exportBlocks, type ExportDoc } from '@tegg/doc';
import { invoke } from '@tauri-apps/api/core';
import { applyTheme } from '../theme/apply';
import { breakPages } from './breaks';
import { drawPage, fitTables, settleImages } from './draw';
import './print.css';

type PageInput = { doc: ExportDoc; properties: boolean; page: 'a4' | 'letter' };
/** The text area in px: the paper less 20 mm on each side (257 mm and 239.4 mm high). */
const HEIGHT = { a4: (257 / 25.4) * 96, letter: (239.4 / 25.4) * 96 };

async function show(): Promise<void> {
  const { doc, properties, page } = await invoke<PageInput>('export_page_get');
  if (document.readyState !== 'complete') await new Promise((r) => { window.addEventListener('load', r, { once: true }); });
  applyTheme('light');
  const main = document.querySelector('main')!;
  main.dataset.page = page;
  document.title = doc.title;
  const area = { w: main.getBoundingClientRect().width, h: HEIGHT[page] - 4 };
  drawPage(main, exportBlocks(doc), properties ? doc.properties : [], area);
  await Promise.all([document.fonts.ready, settleImages(main)]);
  fitTables(main);
  breakPages(main, HEIGHT[page]);
  main.dataset.ready = '';
}

show().then(
  () => invoke('export_page_ready', { ok: true }),
  (e) => {
    console.error('export page', e);
    return invoke('export_page_ready', { ok: false });
  },
).catch(() => {});

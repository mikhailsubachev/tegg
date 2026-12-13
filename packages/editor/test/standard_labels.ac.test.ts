// Slice SM-1, L1: the @tegg/editor side of callout and mindmap labels, and of notes saved by Google Docs
// (docs/acceptance/standard-markdown.md FR-FMT-14 AC-9, AC-10; contract docs/contracts/standard-markdown.md §6, §7), with
// real ProseMirror transactions and the save path through the real @tegg/doc. The byte transforms of `@tegg/doc` are in
// packages/doc/test/standard_labels.ac.test.ts. Written from the ACs and the contract only (D-61): until SM-1 a label is
// a quote or a paragraph, so every test fails on an assertion. The map harness is that of mindmap_mm2.ac.test.ts.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { TextSelection } from '@tiptap/pm/state';
import { editorModule, NOW, newId, readFixture, type TeggEditor } from './helpers';

const HEAD = '---\nid: 01JBSM00000000000000000E01\ntype: page\ntitle: Výlet\nmodified: 2026-12-01T09:00:00+01:00\n---\n';
const touched = (text: string) => text.replace(/^modified: .*$/m, `modified: ${NOW}`);

type Edit = {
  setText(path: number[], markdown: string): boolean;
  insert(at: number[] | null, where: 'sibling' | 'child', markdown: string): number[] | null;
  remove(path: number[]): number[] | null;
  move(path: number[], dir: 'up' | 'down' | 'in' | 'out'): number[] | null;
  undo(): boolean;
};
type Ctl = { layout?: () => 'right' | 'spider'; edit?: Edit | null };
type Ed = TeggEditor & {
  text(): string;
  commands: TeggEditor['commands'] & { setCalloutType(t: string): boolean; mindmapLayout(l: 'right' | 'spider'): boolean; mindmapView(v: 'map' | 'list'): boolean };
};
async function openWith(text: string): Promise<{ ed: Ed; ctls: Ctl[] }> {
  const ctls: Ctl[] = [];
  const views = new Map<string, 'map' | 'list'>();
  const ui = {
    resolve: () => ({ kind: 'note' as const, path: 'Pages/Čajovna.md', type: 'page', title: 'Čajovna' }),
    unresolved: (t: string) => `No note named ${t}`, sourceBlock: 'Source block', hint: 'Type / for commands',
    placeholder: (kind: string, value: string) => ({ name: `${kind} ${value}`, text: value }),
    onLink: () => {}, onTag: () => {}, onExternal: () => {},
    mindmap: (_dom: HTMLElement, ctl: Ctl) => { ctls.push(ctl); return { update: () => {}, focusTree: () => {}, destroy: () => {}, focusedNode: () => undefined }; },
    mindmapState: { get: (k: string) => views.get(k), set: (k: string, v: 'map' | 'list') => { views.set(k, v); } },
  };
  const m = await editorModule();
  return { ed: (m.createEditor as any)({ text, now: () => NOW, newId, ui }) as Ed, ctls };
}
function caretAfter(ed: Ed, needle: string) {
  let pos = -1;
  ed.view.state.doc.descendants((n: any, p: number) => {
    const i = pos < 0 && n.isText ? (n.text as string).indexOf(needle) : -1;
    if (i >= 0) pos = p + i + needle.length;
    return pos < 0;
  });
  assert.ok(pos >= 0, `the editor's text holds ${JSON.stringify(needle)}`);
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, pos)));
}
const typeText = (ed: Ed, t: string) => ed.view.dispatch(ed.view.state.tr.insertText(t));
const node = (ed: Ed, k = 0) => { const n = ed.view.state.doc.child(k); return [n.type.name, n.attrs.form, n.attrs.calloutType]; };
/** The save after `act` differs from the file only by `modified` and by `from` → `to`. */
async function check(text: string, act: (ed: Ed, ctls: Ctl[]) => unknown, from: string, to: string, what: string): Promise<void> {
  assert.equal(text.split(from).length, 2, `setup: ${what}: the text holds ${JSON.stringify(from)} once`);
  const { ed, ctls } = await openWith(text);
  assert.deepEqual(node(ed).slice(0, 2), ['callout', 'label'], `${what}: the block is a callout node in label form`);
  assert.notEqual(act(ed, ctls), false, `${what}: the action runs`);
  assert.equal(await ed.save(), touched(text.replace(from, () => to)), what);
}

// ------------------------------------------------------------------------------------------------ AC-9: callouts

// Odd spacing on purpose: what isn't edited keeps its bytes.
const CALLOUT = `${HEAD}> **Note: Jízdenky do [Brna](./Brno.md)**  \n> Koupit do *pátku*.\n>\n>  -  první\n>  -  druhý\n\nKonec  \n`;

test('fr_fmt_14_ac9_edited_labels_keep_their_form', async () => {
  await check(CALLOUT, (ed) => { caretAfter(ed, 'Jízdenky'); typeText(ed, ' a místa'); }, 'Note: Jízdenky do', 'Note: Jízdenky a místa do', 'a word in the title: only the first line');
  await check(CALLOUT, (ed) => { caretAfter(ed, 'Koupit'); typeText(ed, ' lístky'); }, '> Koupit do', '> Koupit lístky do', 'a word in the body: only that block');
  await check(CALLOUT, (ed) => { caretAfter(ed, 'Koupit'); return ed.commands.setCalloutType('tip'); }, '> **Note: ', '> **Tip: ', 'another type: the word changes, the title stays');
});

test('fr_fmt_14_ac9_a_label_without_a_title', async () => {
  const text = `${HEAD}> **Warning**\n> Pozor.\n`;
  await check(text, (ed) => { caretAfter(ed, 'Pozor'); typeText(ed, ' led'); }, 'Pozor.', 'Pozor led.', 'the label stays without a title');
  await check(text, (ed) => { caretAfter(ed, 'Pozor'); return ed.commands.setCalloutType('danger'); }, '**Warning**', '**Danger**', 'another type');
  await check(text, (ed) => {
    let at = -1;
    ed.view.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'calloutTitle') at = p + 1; return at < 0; });
    assert.ok(at > 0, 'the callout has a title line');
    ed.view.dispatch(ed.view.state.tr.insertText('Led', at));
  }, '**Warning**', '**Warning: Led**', 'a first title');
});

test('fr_fmt_14_ac9_undo_and_an_untouched_note', async () => {
  const { ed } = await openWith(CALLOUT);
  assert.deepEqual(node(ed), ['callout', 'label', 'note'], 'a label loads as the callout node');
  assert.equal(await ed.save(), null, 'loading writes nothing');
  caretAfter(ed, 'Jízdenky');
  typeText(ed, 'x');
  assert.equal(ed.commands.undo(), true);
  assert.equal(await ed.save(), null, 'an undone edit writes nothing');
  const old = await openWith(`${HEAD}> [!note] A\n> b\n`);
  assert.deepEqual(node(old.ed), ['callout', 'obsidian', 'note'], 'the old form stays what it is');
});

// ------------------------------------------------------------------------------------------------ AC-9: mindmaps

const MAP = `${HEAD}**Mindmap: spider**  \n\n- Brno\n  - Hrad\n  - Trh\n    - [[Čajovna]]\n\nKonec  \n`;
const editOf = (ctls: Ctl[]): Edit => {
  const e = ctls[ctls.length - 1]?.edit;
  assert.ok(e, 'the app is asked to draw an editable map');
  return e!;
};

test('fr_fmt_14_ac9_map_actions_change_only_the_list', async () => {
  const rows: [string, (e: Edit) => unknown, string, string][] = [
    ['a changed node', (e) => e.setText([0, 0], 'Hrad Špilberk'), '  - Hrad\n', '  - Hrad Špilberk\n'],
    ['a new node', (e) => e.insert([0, 1], 'sibling', 'Muzeum') !== null, '    - [[Čajovna]]\n', '    - [[Čajovna]]\n  - Muzeum\n'],
    ['a moved node', (e) => e.move([0, 0], 'down') !== null, '  - Hrad\n  - Trh\n    - [[Čajovna]]\n', '  - Trh\n    - [[Čajovna]]\n  - Hrad\n'],
    ['a removed node', (e) => e.remove([0, 0]) !== null, '  - Hrad\n', ''],
  ];
  for (const [what, act, from, to] of rows) await check(MAP, (_ed, ctls) => act(editOf(ctls)), from, to, what);
});

test('fr_fmt_14_ac9_the_layout_changes_only_the_label', async () => {
  const set = (l: 'right' | 'spider') => (ed: Ed) => { caretAfter(ed, 'Brno'); return ed.commands.mindmapLayout(l); };
  await check(MAP, set('right'), '**Mindmap: spider**', '**Mindmap**', 'spider to right');
  await check(MAP.replace('**Mindmap: spider**', '**Mindmap**'), set('spider'), '**Mindmap**', '**Mindmap: spider**', 'right to spider');
  const { ctls } = await openWith(MAP);
  assert.equal(ctls[0]?.layout?.(), 'spider', 'the map is drawn in the layout of its label');
});

test('fr_fmt_14_ac9_an_emptied_map_keeps_its_label', async () => {
  await check(`${HEAD}**Mindmap**\n\n- Brno\n\nKonec\n`, (ed) => {
    const range: number[] = [];
    ed.view.state.doc.child(0).forEach((n: any, off: number) => { if (n.type.name !== 'calloutTitle') range.push(1 + off, 1 + off + n.nodeSize); });
    assert.equal(range.length, 2, 'the map node holds its list');
    ed.view.dispatch(ed.view.state.tr.delete(range[0], range[1]));
  }, '- Brno\n', '-\n', 'the label, an empty line and one empty item (D-3166)');
});

test('fr_fmt_14_ac9_unwrapping_removes_the_label', async () => {
  await check(`${HEAD}**Mindmap**\n\n- Brno\n  - Hrad\n\nKonec\n`, (ed) => { caretAfter(ed, 'Hrad'); return ed.commands.turnInto('bulletList'); }, '**Mindmap**\n\n- Brno', '- Brno', 'the list without its label');
});

// ------------------------------------------------------------------------------------------------ AC-10: the first edit

test('fr_fmt_14_ac10_the_first_edit_saves_the_cleaned_note', async () => {
  const { undocs } = await import('@tegg/doc');
  for (const name of ['standard-forms', 'standard-forms-2', 'header-values']) {
    const golden = readFixture(`tests/fixtures/format/standard/undocs/${name}.md`);
    const text = undocs(readFixture(`tests/fixtures/format/google-docs/${name}.docs.md`));
    assert.equal(text, golden, `${name}: the editor gets the cleaned text`);
    const { ed } = await openWith(text);
    assert.equal(await ed.save(), null, `${name}: opening writes nothing`);
    caretAfter(ed, ' EDITED');
    typeText(ed, ' doma');
    const out = await ed.save();
    assert.ok(out !== null, `${name}: the edit is saved`);
    // `modified` may be added or changed; every other byte is the cleaned note's, with the edit in it.
    const noModified = (t: string) => t.replace(/^modified: .*\n/m, '');
    assert.equal(noModified(out), noModified(golden).replace(/ EDITED$/, ' EDITED doma'), `${name}: the cleaned note and the edit`);
  }
});

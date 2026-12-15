// Slice SM-2, L1: the @tegg/editor side of writing standard Markdown (docs/acceptance/standard-markdown-writing.md SM3,
// FR-FMT-14 AC-17, AC-18, AC-19, AC-24; contract docs/contracts/standard-markdown-writing.md §3, §4; D-3205), with real
// ProseMirror transactions and the save path through the real @tegg/doc. The bytes of one link are in
// packages/doc/test/standard_write.ac.test.ts, the app's panels and the capture window are L5. Written from the ACs and
// the contract only (D-61): until SM-2 the editor doesn't ask `ui.standardTarget`, so each test fails on an assertion.
//
// Reading: §4 gives the editor `standardTarget`, whose answer is a path from the vault root, but not the note's own path,
// which a written path starts from. These tests pass it as `ui.source()`; a `LinkChoice` has it as `fromPath` too.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { TextSelection } from '@tiptap/pm/state';
import { caret, editorModule, NOW, newId, type, type LinkChoice, type TeggEditor } from './helpers';

const HEAD = '---\nid: 01JBSW00000000000000000E01\ntype: page\ntitle: Zdroj\nvztah: "[[Čajovna]]"\nmodified: 2026-12-01T09:00:00+01:00\n---\n';
const SOURCE = 'Pages/Zdroj.md';
const touched = (text: string) => text.replace(/^modified: .*$/m, `modified: ${NOW}`);

type Target = { path: string; title: string; kind: 'note' | 'day' | 'file' };
const TARGETS: Record<string, Target | null> = {
  'Čajovna': { path: 'Pages/Čajovna.md', title: 'Čajovna', kind: 'note' },
  'Koupit lístky': { path: 'Tasks/Koupit lístky.md', title: 'Koupit lístky', kind: 'note' },
  'Dvojník': { path: 'Quick Notes/Dvojník.md', title: 'Dvojník', kind: 'note' },
  'C tips': { path: 'Pages/C tips.md', title: 'C# tips', kind: 'note' },
  '2026-10-16': { path: 'Daily/2026-10-16.md', title: '2026-10-16', kind: 'day' },
  'záhon.png': { path: '_attachments/záhon.png', title: 'Záhon', kind: 'file' },
  'smlouva.pdf': { path: '_attachments/smlouva.pdf', title: 'Smlouva', kind: 'file' },
  'Ještě nenapsaná': null,
};
/** Answers for a name, a path, and a path without `.md`: the contract leaves open which of them a chosen object is asked with. */
const known = (written: string) => {
  const name = written.normalize('NFC').replace(/\.md$/i, '');
  return name in TARGETS ? TARGETS[name] : TARGETS[name.slice(name.lastIndexOf('/') + 1)];
};
type Ed = TeggEditor & {
  refreshUi(): void;
  commands: TeggEditor['commands'] & {
    replaceWithLink(from: number, to: number, c: LinkChoice): boolean;
    insertObjectLink(from: number, to: number, c: LinkChoice): boolean;
    slashInsert(from: number, to: number, kind: string): boolean;
    mindmapLayout(l: 'right' | 'spider'): boolean;
  };
};
async function openAt(text: string, o: { source?: string; target?: (w: string, embed: boolean) => Target | null | undefined } = {}): Promise<Ed> {
  const ui = {
    resolve: (t: string) => (known(t) ? { kind: 'note' as const, path: known(t)!.path, type: 'page', title: known(t)!.title } : undefined),
    unresolved: (t: string) => `No note named ${t}`, sourceBlock: 'Source block', hint: 'Type / for commands',
    placeholder: (kind: string, value: string) => ({ name: `${kind} ${value}`, text: value }),
    onLink: () => {}, onTag: () => {}, onExternal: () => {},
    standardTarget: o.target ?? known, source: () => o.source ?? SOURCE,
  };
  const m = await editorModule();
  return (m.createEditor as any)({ text, now: () => NOW, newId, ui }) as Ed;
}
const choice = (path: string, title: string, more: Partial<LinkChoice> = {}): LinkChoice => ({ path, title, fromPath: SOURCE, stemResolves: true, ...more });
const at = (ed: Ed) => ed.view.state.selection.from as number;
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
/** What a save writes for the body `was` after `act`. */
async function body(was: string, act: (ed: Ed) => unknown, o: Parameters<typeof openAt>[1] = {}): Promise<string> {
  const ed = await openAt(HEAD + was, o);
  assert.notEqual(act(ed), false, 'the action runs');
  const out = (await ed.save()) ?? HEAD + was;
  assert.equal(out.slice(0, out.indexOf('\n---\n')), touched(HEAD).slice(0, touched(HEAD).indexOf('\n---\n')), 'the old header keeps its layout (D-3206)');
  return out.slice(HEAD.length);
}

// ------------------------------------------------------------------------------------------------ AC-17

test('fr_fmt_14_ac17_a_chosen_object_is_a_standard_link', async () => {
  const rows: [string, (ed: Ed) => unknown, string][] = [
    ['Link to…', (ed) => ed.commands.insertLink(choice('Pages/Čajovna.md', 'Čajovna')), '[Čajovna](./Čajovna.md)'],
    ['a title other than the file name', (ed) => ed.commands.insertLink(choice('Pages/C tips.md', 'C# tips')), '[C# tips](./C%20tips.md)'],
    ['found by an alias', (ed) => ed.commands.insertLink(choice('Pages/Čajovna.md', 'Čajovna', { viaAlias: 'U řeky' })), '[U řeky](./Čajovna.md)'],
    ['a name that doesn\'t resolve by itself', (ed) => ed.commands.insertLink(choice('Quick Notes/Dvojník.md', 'Dvojník', { stemResolves: false })), '[Dvojník](../Quick%20Notes/Dvojník.md)'],
    ['a day', (ed) => ed.commands.insertLink(choice('Daily/2026-10-16.md', '2026-10-16')), '[2026-10-16](../Daily/2026-10-16.md)'],
    ['the `[[` panel', (ed) => { type(ed, '[[kou'); return ed.commands.replaceWithLink(at(ed) - 5, at(ed), choice('Tasks/Koupit lístky.md', 'Koupit lístky')); }, '[Koupit lístky](../Tasks/Koupit%20lístky.md)'],
    ['a new object from `/` or `+`', (ed) => { type(ed, '+kou'); return ed.commands.insertObjectLink(at(ed) - 4, at(ed), choice('Tasks/Koupit lístky.md', 'Koupit lístky')); }, '[Koupit lístky](../Tasks/Koupit%20lístky.md)'],
  ];
  const bad: unknown[] = [];
  for (const [what, act, want] of rows) {
    const got = await body('Viz \n', (ed) => { caret(ed, 0); type(ed, ' '); return act(ed); });
    if (got !== `Viz ${want}\n`) bad.push({ what, want: `Viz ${want}\n`, got });
  }
  assert.deepEqual(bad, []);
});

test('fr_fmt_14_ac17_a_typed_or_pasted_wikilink_is_saved_as_a_standard_link', async () => {
  const typed = async (t: string) => body('Viz\n', (ed) => { caret(ed, 0); type(ed, ` ${t} dnes`); });
  assert.equal(await typed('[[Čajovna]]'), 'Viz [Čajovna](./Čajovna.md) dnes\n', 'typed in full');
  assert.equal(await typed('[[Koupit lístky#Co s sebou|nákup]]'), 'Viz [nákup](../Tasks/Koupit%20lístky.md#Co%20s%20sebou) dnes\n', 'with a heading and a text');
  assert.equal(await body('Viz\n', (ed) => { caret(ed, 0); return ed.commands.pasteText(' [[Čajovna]] a ![[záhon.png|80]]'); }), 'Viz [Čajovna](./Čajovna.md) a ![Záhon|80](../_attachments/záhon.png)\n', 'pasted inside a line');
  assert.equal(
    await body('Viz\n', (ed) => { caret(ed, 0); return ed.commands.pasteText('\n\n> [!note] Nové\n> [[Čajovna]]\n\nKonec.'); }),
    'Viz\n\n> **Note: Nové**  \n> [Čajovna](./Čajovna.md)\n\nKonec.\n', 'pasted blocks');
});

test('fr_fmt_14_ac17_new_media', async () => {
  const m = (await editorModule()) as any;
  const got = await body('Úvod.\n', (ed) => { caret(ed, 0); return m.insertEmbeds(ed.view, ['záhon.png', 'smlouva.pdf']); });
  assert.equal(got, 'Úvod.\n\n![Záhon](../_attachments/záhon.png)\n\n[smlouva.pdf](../_attachments/smlouva.pdf)\n', 'a pasted, dropped or picked image and PDF');
});

test('fr_fmt_14_ac17_new_callouts_and_mindmaps', async () => {
  assert.equal(await body('Pozor.\n', (ed) => { caret(ed, 0); return ed.commands.turnInto('callout', { calloutType: 'warning' }); }), '> **Warning: Pozor.**  \n', 'a paragraph turned into a callout: its text is the title');
  assert.equal(
    await body('Úvod /callout\n', (ed) => { caret(ed, 0); if (!ed.commands.slashInsert(at(ed) - 8, at(ed), 'callout')) return false; type(ed, 'Pozor'); }),
    'Úvod\n\n> **Note: Pozor**  \n', '/callout, the caret is in the title');
  assert.equal(await body('- Brno\n  - Hrad\n\nKonec.\n', (ed) => { caret(ed, 0); return ed.commands.turnInto('mindmap'); }), '**Mindmap**\n\n- Brno\n  - Hrad\n\nKonec.\n', 'a list wrapped in a mindmap');
  assert.equal(
    await body('Úvod /mindmap\n', (ed) => { caret(ed, 0); if (!ed.commands.slashInsert(at(ed) - 8, at(ed), 'mindmap')) return false; type(ed, 'Brno'); }),
    'Úvod\n\n**Mindmap**\n\n- Brno\n', '/mindmap');
});

// ------------------------------------------------------------------------------------------------ AC-18

const OLD = [
  'Text s [[Čajovna]], [[Koupit lístky|nákupem]] a ![[záhon.png|80]] uvnitř.', '![[záhon.png|400]]', '![[smlouva.pdf]]', '![[Čajovna|card]]',
  '> [!note] Nadpis\n> Tělo s [[Čajovna]].\n>\n> - bod', '> [!tip]- Složené\n> Skryté.', '## Plán [[2026-10-16]]', '- první [[Čajovna]]\n- [ ] úkol',
  '| Kde | Foto |\n| --- | --- |\n| buňka [[Čajovna\\|u řeky]] | ![[záhon.png\\|200]] |', '> [!mindmap|spider]\n> - Brno\n>   - Hrad [[Čajovna]]', 'Konec ==zvýrazněný==.',
].join('\n\n') + '\n';

test('fr_fmt_14_ac18_editing_keeps_the_old_form', async () => {
  for (const word of ['Text', 'uvnitř', 'Nadpis', 'Tělo', 'bod', 'Skryté', 'Plán', 'první', 'úkol', 'buňka', 'Hrad', 'Konec']) {
    assert.equal(OLD.split(word).length, 2, `setup: ${word} once`);
    const got = await body(OLD, (ed) => { caretAfter(ed, word); ed.view.dispatch(ed.view.state.tr.insertText('ek')); });
    assert.equal(got, OLD.replace(word, `${word}ek`), `a letter after ${word}: nothing else changes`);
  }
  // The layout of an old mindmap changes in its old form, and a link added beside old ones is the only new one.
  assert.equal(await body(OLD, (ed) => { caretAfter(ed, 'Hrad'); return ed.commands.mindmapLayout('right'); }), OLD.replace('[!mindmap|spider]', '[!mindmap]'), 'the layout of an old map');
  for (const word of ['Text', 'Tělo', 'bod', 'první', 'Hrad', 'Skryté']) {
    const got = await body(OLD, (ed) => { caretAfter(ed, word); type(ed, ' '); return ed.commands.insertLink(choice('Pages/C tips.md', 'C# tips')); });
    assert.equal(got, OLD.replace(word, `${word} [C# tips](./C%20tips.md)`), `a link added after ${word}: the old ones beside it stay`);
  }
});

// ------------------------------------------------------------------------------------------------ AC-19

test('fr_fmt_14_ac19_unresolved_links_keep_their_form', async () => {
  const typed = (ed: Ed) => { caret(ed, 0); type(ed, ' [[Ještě nenapsaná]] a [[Čajovna]]'); };
  const want = 'Viz [[Ještě nenapsaná]] a [Čajovna](./Čajovna.md)\n';
  assert.equal(await body('Viz\n', typed), want, 'no such note: `[[…]]`');
  assert.equal(await body('Viz\n', typed, { target: (w) => (known(w) ? known(w) : undefined) }), want, 'not known yet: `[[…]]`');
  // It stays so when the note appears, also when its block is edited then.
  let made = false;
  const ed = await openAt(`${HEAD}Viz\n`, { target: (w) => (w === 'Ještě nenapsaná' && made ? { path: 'Pages/Ještě nenapsaná.md', title: 'Ještě nenapsaná', kind: 'note' } : known(w)) });
  typed(ed);
  const first = await ed.save();
  ed.markSaved(first!);
  made = true;
  ed.refreshUi();
  assert.equal(await ed.save(), null, 'nothing is written when the note appears');
  caretAfter(ed, 'Viz');
  type(ed, ' dnes');
  assert.equal((await ed.save())!.slice(HEAD.length), want.replace('Viz', 'Viz dnes'));
});

// ------------------------------------------------------------------------------------------------ AC-24

/** A clipboard event as the browser sends it: jsdom has no DataTransfer. */
function clipboard(kind: 'copy' | 'cut' | 'paste', data: Map<string, string>): Event {
  const ev = new Event(kind, { bubbles: true, cancelable: true });
  const clipboardData = { getData: (t: string) => data.get(t === 'Text' ? 'text/plain' : t) ?? '', setData: (t: string, v: string) => { data.set(t, v); }, clearData: () => data.clear(), types: [...data.keys()], files: [], items: [] };
  Object.defineProperty(ev, 'clipboardData', { value: clipboardData });
  return ev;
}

test('fr_fmt_14_ac24_moved_text_keeps_its_targets', async () => {
  const text = 'Viz [Plán](./Plán.md#Cesta) a ![Záhon|80](../../_attachments/záhon.png) a [[Čajovna]].';
  for (const kind of ['copy', 'cut'] as const) {
    const from = await openAt(`${HEAD}${text}\n\nKonec.\n`, { source: 'Projekty/Brno/Zdroj.md' });
    const doc = from.view.state.doc;
    from.view.dispatch(from.view.state.tr.setSelection(TextSelection.create(doc, 1, doc.child(0).nodeSize - 1)));
    const data = new Map<string, string>();
    from.view.dom.dispatchEvent(clipboard(kind, data));
    assert.ok((data.get('text/html') ?? '').includes('data-tegg-source'), `${kind}: the clipboard's HTML names the note it came from (§3)`);
    assert.equal(data.get('text/plain')?.trim(), text, `${kind}: another program gets the Markdown as in the file`);
    const got = await body('Úvod:\n', (ed) => { caret(ed, 0); type(ed, ' '); ed.view.dom.dispatchEvent(clipboard('paste', data)); }, { source: 'Tasks/Cíl.md' });
    assert.equal(got, 'Úvod: Viz [Plán](../Projekty/Brno/Plán.md#Cesta) a ![Záhon|80](../_attachments/záhon.png) a [Čajovna](../Pages/Čajovna.md).\n', `${kind} and paste in a note of another folder; the pasted \`[[Čajovna]]\` is added text (D-3205)`);
  }
});

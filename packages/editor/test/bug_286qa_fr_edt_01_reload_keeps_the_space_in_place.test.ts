// QA review of PR 286 (FR-EDT-01 AC-19, NFR-REL-02, T1): the space kept over a reload went in at the caret's old offset, which
// also counts a list's nesting. After an item above was indented or outdented elsewhere it landed inside a word or in the
// next item, and leaving the note saved it. A block written in another style elsewhere was rewritten without an edit.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { editorModule, NOW, newId } from './helpers';

const HEAD = '---\nid: 01JBAN3000000000000000Q009\ntype: page\ntitle: Výlet\n---\n';
async function open(body: string) {
  const m = await editorModule();
  return (m.createEditor as any)({ text: HEAD + body, now: () => NOW, newId });
}
/** Types `text` at the end of the text block that ends in `after`. */
function typeAfter(ed: any, after: string, text: string) {
  let at = -1;
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isTextblock && n.textContent.endsWith(after)) at = p + 1 + n.content.size; return true; });
  assert.ok(at > 0, `a text block ends in ${after}`);
  const Sel = Object.getPrototypeOf(ed.view.state.selection).constructor as any;
  ed.view.dispatch(ed.view.state.tr.setSelection(Sel.create(ed.view.state.doc, at)));
  ed.view.dispatch(ed.view.state.tr.insertText(text));
}
const lines = (ed: any) => { const out: string[] = []; ed.view.state.doc.descendants((n: any) => { if (n.isTextblock) out.push(n.textContent); return true; }); return out; };
const before = (ed: any) => { const $h = ed.view.state.selection.$head; return $h.parent.textContent.slice(0, $h.parentOffset); };

const LISTS = [
  { what: 'an item above is indented', from: '- jedna\n- dva\n- volat\n- čtyři\n', to: '- jedna\n  - dva\n- volat mámě\n- čtyři\n' },
  { what: 'an item above is outdented', from: '- jedna\n  - dva\n- volat\n- čtyři\n', to: '- jedna\n- dva\n- volat mámě\n- čtyři\n' },
];
for (const [i, c] of LISTS.entries()) {
  test(`bug_286qa_fr_edt_01_the_space_stays_after_its_word_${i + 1}`, async () => {
    const ed = await open(c.from);
    typeAfter(ed, 'volat', ' mámě ');
    const saved = await ed.save();
    if (saved) ed.markSaved(saved);
    ed.reload(HEAD + c.to);
    assert.deepEqual(lines(ed).map((x) => x.trimEnd()), ['jedna', 'dva', 'volat mámě', 'čtyři'], `${c.what}: no word is changed`);
    assert.equal(before(ed).trimEnd(), 'volat mámě', `${c.what}: the caret stays after its word`);
    assert.equal(await ed.save(), null, `${c.what}: nothing to save without an edit`);
  });
}

test('bug_286qa_fr_syn_06_a_kept_space_rewrites_nothing', async () => {
  const ed = await open('První.\n\nDruhý\n');
  typeAfter(ed, 'Druhý', ' den ');
  const saved = await ed.save();
  if (saved) ed.markSaved(saved);
  ed.reload(`${HEAD}První.\n\nDruhý _den_\n`);
  assert.equal(before(ed).trimEnd(), 'Druhý den', 'the caret stays after its word');
  assert.equal(await ed.save(), null, 'the other version keeps its bytes');
});

test('bug_286qa_fr_edt_01_the_space_is_kept_when_another_block_changed', async () => {
  const ed = await open('První.\n\nDruhý\n');
  typeAfter(ed, 'Druhý', ' den ');
  const saved = await ed.save();
  if (saved) ed.markSaved(saved);
  ed.reload(`${HEAD}První z Macu.\n\nDruhý den\n`);
  assert.deepEqual(lines(ed), ['První z Macu.', 'Druhý den ']);
  assert.equal(before(ed), 'Druhý den ');
  assert.equal(await ed.save(), null);
});

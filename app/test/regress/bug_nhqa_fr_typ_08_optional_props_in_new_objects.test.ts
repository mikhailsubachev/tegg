// QA review of slice NH part three (qa/reviews/slice-nh-build.md F2, F7): with Aliases and Source among a type's
// attributes, a new object still has `tags` before `source` (D-470), and a Source re-added as a Select is pre-filled.
import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { prefill } from '../../ui/src/queries/model';
import { typeDto } from '../types-helpers';

const type = typeDto('projekt') as any;
let template: string | null = null;
vi.mock('../../ui/src/ipc/client', () => {
  return { ipc: { typeGet: async () => type, typeTemplate: async () => (template === null ? null : { text: template }) } };
});

const keysOf = (text: string) => [...text.split('---\n')[1].matchAll(/^([^\s:#-][^:]*):/gm)].map((m) => m[1]).filter((k) => ['tags', 'source', 'aliases', 'nálada'].includes(k));

test('bug_nhqa_fr_typ_08_tags_come_before_source', async () => {
  const { prepareObject } = await import('../../ui/src/types/create');
  const p = await prepareObject('projekt');
  assert.deepEqual(type.attributes.slice(-2).map((a: any) => a.key), ['aliases', 'source'], 'setup: the effective attributes');
  assert.deepEqual(keysOf(p.render('Cesta', '2026-12-14T10:00:00+01:00', [['source', '[[Porada]]'], ['tags', ['práce']]])), ['tags', 'source'], 'D-470: tags, then source');
  template = '---\ntype: projekt\nnálada: dobrá\naliases: [Alfa]\n---\n';
  const q = await prepareObject('projekt');
  assert.deepEqual(keysOf(q.render('Cesta', '2026-12-14T10:00:00+01:00')), ['nálada', 'aliases'], 'a template\'s own keys keep their order');
  template = null;
});

test('bug_nhqa_fr_qry_08_a_select_source_is_prefilled', () => {
  const def = { types: ['projekt'], match: 'all', filters: [{ kind: 'filter', key: 'source', op: 'is', value: 'Web', src: null }] } as any;
  const select = { ...type, attributes: type.attributes.map((a: any) => (a.key === 'source' ? { ...a, type: 'select', options: [{ label: 'Web', color: null }] } : a)) };
  assert.deepEqual(prefill(def, null, [select])?.values, [['source', 'Web']], 'Source as a Select');
  assert.deepEqual(prefill(def, null, [type])?.values, [], 'the plain one isn\'t');
});

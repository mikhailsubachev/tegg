// TS-I AC-7: the Test reviewer agent definition (D-3497, test-strategy §6.1, TS-I8). Static check of the real
// repository's `.claude/agents/test-reviewer.md`, black box against tools/qa/CONTRACT.md §10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './helpers.ts';

const FILE = path.join(REPO_ROOT, '.claude', 'agents', 'test-reviewer.md');

function agent(): { front: Record<string, string>; body: string } {
  assert.ok(fs.existsSync(FILE), `${FILE} must exist`);
  const text = fs.readFileSync(FILE, 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  assert.ok(m, `${FILE} must start with YAML frontmatter`);
  const front: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) front[kv[1]] = kv[2].trim();
  }
  return { front, body: m[2] };
}

/** A sentence that forbids reading or opening the implementation, e.g. "Do not read the implementation …". */
const FORBIDS_IMPLEMENTATION = /\b(do not|don't|never|must not)\s+(read|open)[^.]*implementation/i;

test('ts_i_ac7_test_reviewer_has_name_and_description', () => {
  const { front } = agent();
  assert.equal(front.name, 'test-reviewer', 'test-reviewer.md: name');
  assert.ok((front.description ?? '').length > 0, 'test-reviewer.md: description must be non-empty');
});

test('ts_i_ac7_test_reviewer_has_read_only_tools', () => {
  const tools = (agent().front.tools ?? '').split(',').map((s) => s.trim()).filter(Boolean).sort();
  assert.deepEqual(tools, ['Glob', 'Grep', 'Read'], 'test-reviewer.md: tools must be exactly Read, Grep, Glob');
});

test('ts_i_ac7_test_reviewer_forbids_reading_implementation', () => {
  const lines = agent().body.split('\n').filter((l) => FORBIDS_IMPLEMENTATION.test(l));
  assert.ok(lines.length > 0, 'test-reviewer.md body must forbid reading the implementation of the feature under test');
});

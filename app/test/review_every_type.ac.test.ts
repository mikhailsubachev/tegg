// One Inbox membership rule for every type, L1: the UI's twin of the core's rule (docs/contracts/ms5-capture.md §18.1:
// `app/ui/src/review.ts` `inboxMember(o: { path; hasFrontmatter; review })`: `review` exactly the string `unreviewed`
// after NFC and trimming, whatever the type; templates and `.trash/` never; and `reviewable` without the Quick/Daily
// clause, reading `typeReview === 'on'` only). docs/acceptance/inbox.md FR-INB-01 AC-17 (the twin gives the same set as the
// core on the inbox fixture with the backfill's done mark set: R61's 13 without Q4 and Q5; runtime copies of a Quick Note
// and a Daily Note with `Unreviewed`, `""` or no `review` aren't members, `"unreviewed"` is). Fixture:
// tests/fixtures/vaults/inbox/ read from disk. Written from the ACs and the contract only (D-61). The module loads inside
// the tests; a thrown error is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

type Mod = Record<string, any>;
async function review(): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ '../ui/src/review.ts')) as Mod; } catch { m = null; }
  assert.ok(m, 'ui/src/review.ts loads');
  assert.equal(typeof m!.inboxMember, 'function', 'review.ts exports inboxMember (ms5-capture §18.1)');
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String(e)}`); }
}

const REPO = resolve(import.meta.dirname, '../..');
const FX = join(REPO, 'tests/fixtures/vaults/inbox');
/** Every `.md` of the inbox fixture with its frontmatter (null: none or invalid). */
function notes(): { path: string; hasFrontmatter: boolean; review: unknown; type: string | null }[] {
  const out: { path: string; hasFrontmatter: boolean; review: unknown; type: string | null }[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      const rel = relative(FX, p).normalize('NFC');
      if (!rel.endsWith('.md') || rel === 'README.md') continue;
      const text = readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
      const m = /^---\n([\s\S]*?)\n---(\n|$)/.exec(text);
      let fm: any = null;
      try { fm = m ? parseYaml(m[1]) : null; } catch { fm = null; }
      out.push({ path: rel, hasFrontmatter: !!fm, review: fm?.review, type: fm?.type ?? null });
    }
  };
  walk(FX);
  return out;
}
const ELEVEN = ['Quick Notes/Koupit mléko.md', 'Quick Notes/Nápad na článek.md', 'Quick Notes/Žluťoučký kůň.md', 'Quick Notes/Bez offsetu.md', 'Quick Notes/Bez data.md',
  'Daily/2026-10-13.md', 'Daily/2026-10-07.md', 'Nápady/Aplikace na čaj.md', 'Pages/Zachycená stránka.md', 'Tasks/Zavolat instalatérovi.md', 'Schůzky/Porada týmu.md'].map((p) => p.normalize('NFC'));

test('fr_inb_01_ac17_membership_is_the_same_for_every_type', async () => {
  const m = await review();
  const member = (o: { path: string; hasFrontmatter: boolean; review: unknown }) => call(`inboxMember(${o.path})`, () => m.inboxMember(o)) === true;
  const got = notes().filter(member).map((o) => o.path).sort();
  assert.deepEqual(got, [...ELEVEN].sort(), 'the fixture: R61\'s 13 without Q4 (no review) and Q5 (maybe); never Q3, D2, N2, P2, Holý, DQ, DP, templates, Smazaná');
  for (const [path, value, want] of [
    ['Quick Notes/Kopie.md', 'Unreviewed', false], ['Quick Notes/Kopie.md', '', false], ['Quick Notes/Kopie.md', undefined, false], ['Quick Notes/Kopie.md', 'unreviewed', true],
    ['Daily/2026-09-01.md', 'Unreviewed', false], ['Daily/2026-09-01.md', '', false], ['Daily/2026-09-01.md', undefined, false], ['Daily/2026-09-01.md', 'unreviewed', true],
    ['Pages/Mezery.md', ' unreviewed ', true], ['Pages/Rozložené.md', 'unreviewed'.normalize('NFD'), true], ['Pages/Seznam.md', ['unreviewed'], false], ['Pages/Pravda.md', true, false],
    ['_templates/Quick Note/Quick Note.md', 'unreviewed', false], ['.trash/Quick Notes/Smazaná.md', 'unreviewed', false],
  ] as [string, unknown, boolean][]) {
    assert.equal(member({ path, hasFrontmatter: true, review: value }), want, `${path} with review ${JSON.stringify(value)}: ${want ? '' : 'not '}a member`);
  }
  assert.equal(member({ path: 'Quick Notes/Holý.md', hasFrontmatter: false, review: 'unreviewed' }), false, 'a file without frontmatter is never a member');
  // `reviewable` drops its Quick/Daily clause (D-591 for every type).
  assert.equal(typeof m.reviewable, 'function', 'the module exports reviewable');
  assert.equal(call('reviewable', () => m.reviewable({ path: 'Quick Notes/Kopie.md', type: 'quick-note', hasFrontmatter: true, review: undefined, typeReview: 'off' })), false, 'a Quick Note without a value while its review is off: no control');
  assert.equal(call('reviewable', () => m.reviewable({ path: 'Daily/2026-09-01.md', type: 'daily-note', hasFrontmatter: true, review: undefined, typeReview: 'off' })), false, 'a Daily Note likewise');
});

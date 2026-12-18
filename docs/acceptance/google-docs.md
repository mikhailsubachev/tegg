# Acceptance Criteria: Notes edited in Google Docs (slice GD)

See [README](README.md) for conventions. New requirement **FR-FMT-13**. Since October 2026, Drive opens a `.md` file in Google Docs and saves it back as `.md`. One typed word there rewrites the whole file: the frontmatter's lines are joined, and links, tags, embeds and callouts are escaped. Tegg then loses the note's type, ID and properties and shows its links as text.

**Status: cancelled, 2026-12-13 (D-3208): never built. The vault conversion (slice SM-3) replaces it, and lists the notes Google Docs already broke.** Before that: draft, on hold, 2026-12-12 (D-3101: Tegg switches to standard Markdown, which Google Docs keeps; this repair then matters for old-form notes and is cut down after slice SM-2, AP-2529 in `docs/archive/plans/sm-standard-markdown-plan.md`; AP-2500…AP-2512 need no answer now). Decided by the owner: D-3100 (Tegg reads such a note as repaired at once and writes the repair only on `Repair` or with the first edit). Open: AP-2500…AP-2512 at the end; a criterion that names one follows its recommendation until decided.

**Sources.** Captured output in `tests/fixtures/format/google-docs/` (its README says how it was made); `docs/markdown-dialect.md`; D-294 (Tegg rewrites nothing on its own), D-54, D-55, D-82 (new bytes come from `@tegg/doc` only), FR-SYN-02, -03, -06, NFR-REL-02, -03.

**Out of scope.** Writing frontmatter in another form (tried: it doesn't survive either, see the fixtures' README). Repairing many notes at once (AP-2508). Google Docs' own `.gdoc` files (D-2710). Other editors that rewrite Markdown.

**Terms.**
- **Docs version**: the file's bytes as Google Docs saved them.
- **Base**: the last text of the same note (same `id`) that Tegg read and that wasn't a Docs version.
- **Repaired text**: what this slice makes from the Docs version, and from the base if there is one.

**Risk tiers.** T1 (data loss): an edit made in Docs that the repair drops, a block deleted in Docs that comes back, a write nobody asked for, a write over a newer version. T2 (silently wrong data): a value under the wrong property, a normal note taken for a Docs version.

**Layers.** L1: Vitest in `packages/doc`, Rust tests in `crates/`. L5: Playwright with the fake core; L5p the same at 412 × 915 with `__TEGG_PLATFORM__ = 'android'`. manual: the owner, with a real Drive folder.

---

## Reference tables

### GD1. Recognising a Docs version

A file is a Docs version when all of these hold; any other file is read exactly as today.

1. After an optional BOM, line 1 is `---` and line 2 is empty.
2. Line 3, without a leading `## `, starts with `id: `, a 26-character ULID, and ` type: `.
3. The header rebuilt by GD2 is valid YAML with that `id` and a non-empty `type`.

Tegg never writes an empty line 2 or two keys on one line, so no file it writes can match.

### GD2. Rebuilding the header

- The header ends at the first `---` line after line 3. In the `## ` form Docs drops that line, and the header is line 3 only.
- Docs' added backslashes are removed. The text is then cut before each ` <key>:` that is outside quotes, where `<key>` is a reserved key (FR-TYP-15) or a property of the note's type (longest name first). A key is cut once.
- Without a base, a `: ` outside quotes that is left inside a value means an unknown key. A plain YAML value can't hold `: `, so this is certain, but where the key's name starts isn't. The header then counts as not rebuilt (AP-2512).
- `- ` lines belong to the key before them. A list item is cut at keys in the same way, so `- můj-štítek related: "[[My page]]"` gives the item `můj-štítek` and the key `related`.
- With a base, each key is compared with the base's key **as Docs would have written it**. Equal: the base's bytes are used, in the base's order. Different: the Docs value is used. A key missing from the Docs version is missing from the result.

### GD3. What Docs rewrites in the body

"Repair without a base" is what Tegg can do from the Docs version alone.

| Written before | Docs writes | Repair without a base |
| --- | --- | --- |
| `[[A\|b]]`, `![[A]]`, `#tag`, `==h==` | `\[\[A\\|b\]\]`, `\!\[\[A\]\]`, `\#tag`, `\==h==` | Restored |
| Other punctuation in text (`a_b`, `<`, `+`, `1.`) | Escaped | Escaped only where the dialect needs it |
| `_em_` | `*em*` | Stays `*em*` (same meaning) |
| A bare URL or e-mail address | `[url](url)`, `[address](mailto:address)` | Written bare (dialect §5) |
| `[note](My%20page.md)` | `[note](http://My%20page.md)` | Left as Docs wrote it (AP-2506) |
| A soft line break | A space | Not recoverable |
| `> [!type] Title` and body lines | One line, title and body joined | The joined text is the title |
| A callout or quote with several parts | One quote per part, empty lines between | Quotes after a callout's head line are joined to it, up to the next head line or other block (AP-2507) |
| Empty lines between lists | Removed; two trailing spaces on items | Trailing spaces removed |
| `\| --- \|` | `\| :---- \|` | Left |
| Fences with a language Docs knows or not | Unchanged; `&nbsp;` paragraphs around some | `&nbsp;` paragraphs removed |
| `$x^2$` | `${x}^{2}$` | Left |
| A footnote definition | Moved to the end | Left at the end |
| The final newline | Removed | Added |

---

## FR-FMT-13 Notes rewritten by Google Docs

### Reading

- **AC-1** **Recognised, and nothing else is (GD1; T2).** Given the fixtures, `whole-note.docs.md` and `inline-no-tags.docs.md` are recognised. Not recognised, and read byte for byte as today: every `*.before.md`, `blocks.docs.md`, `fences.docs.md` and `math-html-footnote.docs.md` without a base (no header, AP-2505), every file of `tests/fixtures/format/roundtrip/` and of `tests/fixtures/vaults/`, and any text a property test makes by writing a generated note with `@tegg/doc`. *(L1)* Test: `fr_fmt_13_ac1_only_docs_versions_are_recognised`
- **AC-2** **The header without a base (GD2; T2).** `whole-note.docs.md` gives the same keys and values as `whole-note.before.md` when the Page type has a property `related`, with `tags` = `jira`, `můj-štítek` and `related` = `[[My page]]`. `inline-no-tags.docs.md` gives the same data as its `before`. A quoted title that holds ` type: ` or ` due: ` stays one value. *(L1)* Test: `fr_fmt_13_ac2_header_rebuilt_without_a_base`
- **AC-3** **The body without a base (GD3).** The repaired `whole-note` has the same block kinds in the same order as its `before` (the mindmap is a mindmap, with layout `spider`), and the same link targets, embeds and tags. *(L1)* Test: `fr_fmt_13_ac3_body_repaired_without_a_base`
- **AC-4** **With a base, unedited blocks are the base's bytes.** For `whole-note` the repaired text differs from `before` only by ` EDITED` in the last paragraph. The same holds for `inline-no-tags`, including its hard breaks and the link `[note](My%20page.md)`. *(L1)* Test: `fr_fmt_13_ac4_unedited_blocks_keep_the_base_bytes`
- **AC-5** **No edit made in Docs is lost (T1).** A block counts as unedited only if it equals the base block **as Docs would have written it** (GD3), compared exactly. Given a base and a Docs version that differs from the plain rewrite in one place, the repaired text holds that change. Cases: a changed word; `a-b` to `a+b`; bold added; a bullet turned into a number; a ticked checklist item; a URL changed behind the same text; a new, a deleted and a moved paragraph; one of two equal paragraphs deleted. A property test makes random single edits and checks the same. *(L1)* Test: `fr_fmt_13_ac5_every_docs_edit_survives`
- **AC-6** **A property changed in Docs is kept (T1).** With a base, `review: unreviewed` changed to `review: reviewed` in the Docs version gives `reviewed`; all other properties keep the base's bytes. A property deleted in Docs stays deleted. *(L1)* Test: `fr_fmt_13_ac6_property_edits_survive`
- **AC-7** **When it can't be rebuilt (NFR-REL-03; T1).** If the header can't be rebuilt (GD2), as with `whole-note.docs.md` without a base when the type has no `related`, the file isn't a Docs version: it opens in the source view with today's warning and is never written. *(L1, L5)* Test: `fr_fmt_13_ac7_unrepairable_header_stays_as_today`
- **AC-8** **Everywhere the same.** While a note is a Docs version, search, type pages, queries, tags, backlinks, tasks and the graph show it as they show its repaired text. The index and the editor give the same properties, links and tags. The source view shows the file's real bytes. *(L1, L5)* Test: `fr_fmt_13_ac8_index_and_editor_read_the_repaired_note`

### The base

- **AC-9** **Kept before it is replaced (AP-2500; T1).** When a known note changes to a Docs version, its last good text is stored machine-locally before the index takes the new one, also when the change happened while Tegg was closed. A second Docs save doesn't replace it. Rebuilding the index doesn't delete it. It is removed once the note is no longer a Docs version. Nothing is written to the vault (FR-STO-07). *(L1)* Test: `fr_fmt_13_ac9_base_is_kept_until_repaired`

### Writing

- **AC-10** **Nothing is written until asked (D-3100; FR-SYN-06; T1).** Opening, scrolling, searching, showing on a board, and quitting leave a Docs version's bytes, inode and mtime unchanged. *(L1, L5)* Test: `fr_fmt_13_ac10_no_write_before_repair_or_edit`
- **AC-11** **`Repair` (D-3100).** An open Docs version shows a non-modal banner: `Google Docs changed this note's formatting` with `Repair` and, without a base, `Some line breaks can't be restored`. `Repair` writes the repaired text once, atomically (FR-SYN-02), and the banner goes. `modified` doesn't change (AP-2503). It is a command in the palette (FR-UX-03) with its strings in the catalog (NFR-OTH-02). On the phone the banner and its 48 px button do the same. *(L5, L5p)* Test: `fr_fmt_13_ac11_repair_writes_once`
- **AC-12** **The first edit repairs (D-3100; T1).** Typing in the note, changing a property, or moving its card on a board writes the repaired text with that edit, in one write; `modified` is updated as for any edit. *(L5, L5p)* Test: `fr_fmt_13_ac12_first_edit_writes_the_repaired_note`
- **AC-13** **Undo (AP-2502).** After `Repair`, Undo writes the Docs version's bytes back exactly, and the banner returns. *(L5)* Test: `fr_fmt_13_ac13_repair_can_be_undone`
- **AC-14** **Docs saves again (NFR-REL-02; T1).** If the file changed between the read and the repair's write, nothing is written and the new version is read. If both a Tegg edit and a Docs save are pending, the merge dialog shows the two **repaired** texts. After a repair, a further Docs save is recognised again with the repaired text as its base. *(L1, L5)* Test: `fr_fmt_13_ac14_newer_docs_save_is_never_overwritten`
- **AC-15** **Jobs skip it (AP-2504; T1).** A bulk job (rename links, tag rename, type change) leaves Docs versions untouched and lists them in its report as `Edited in Google Docs: repair first`. *(L1)* Test: `fr_fmt_13_ac15_jobs_skip_docs_versions`

### New callouts

- **AC-16** **An empty line after a callout's title (AP-2509).** A callout created in Tegg with a title and a body is written `> [!note] Title`, `>`, `> body`. Existing callouts aren't changed, and an edited one keeps its form. Both forms read as the same title and body. A mindmap callout without a title is written as today. *(L1)* Test: `fr_fmt_13_ac16_new_callouts_separate_title_and_body`

### Real Drive

- **AC-17** **[manual]** On the owner's Mac and phone: edit a synthetic note in Google Docs, see it whole in Tegg with the banner, repair it, and see the repaired file in Drive. Then repair one **while it is still open in Docs**, and record what Docs does (AP-2510). Recorded in `qa/manual/gd.md`.

---

## Open points for the owner

| # | Issue | Recommendation | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2500 | **Where the base lives.** The index holds each note's text, but replaces it as soon as it reads the Docs version, and the index must stay disposable (AR-01). | **A small machine-local folder of its own, only for notes waiting for repair.** Without it the repair still works, with GD3's losses. | Only the index; a rebuild loses the base | AC-9 |
| AP-2501 | **A note this device never saw before Docs rewrote it** (a new phone, a new vault). | **Repair without a base, and say so in the banner.** | Don't repair; show it as today | AC-2, AC-3, AC-11 |
| AP-2502 | **Undoing a repair.** Version history isn't built; Drive keeps its own versions. | **Undo while the note stays open; after that, Drive's history.** | Keep the Docs version 30 days on this Mac | AC-13 |
| AP-2503 | **`modified` on `Repair`.** D-55 changes it only when content changes. | **Not changed by `Repair`;** changed as usual by an edit. | Set it to the file's time, as the note was edited in Docs | AC-11 |
| AP-2504 | **Bulk jobs.** Repairing inside a job writes a repair nobody looked at; skipping can leave an old link in that note. | **Skip and list it in the report.** | Repair as part of the job, after its backup zip | AC-15 |
| AP-2505 | **Notes that don't start with `id:` and `type:`** (from Obsidian, or with no header). GD1 can't tell them from text someone wrote. | **Leave them as today in this slice.** | Recognise them when a base exists and its Docs form matches | AC-1 |
| AP-2506 | **`http://My%20page.md`.** Docs breaks relative links; Tegg itself writes wikilinks. | **Leave it without a base;** a host ending in `.md` could be a real address. | Turn it back into a relative link if that file exists | GD3 |
| AP-2507 | **Where a callout ends.** Docs splits it into separate quotes, so a real quote right after a callout looks the same. | **Without a base, join them;** with a base, follow the base. | Never join; mindmaps stay broken without a base | GD3, AC-3 |
| AP-2508 | **Many notes at once.** | **Not now:** one note at a time. | A `Repair all` job with a backup zip | Scope |
| AP-2509 | **New callouts get an empty `>` line** between title and body, so Docs can't join them. It is the only change to what Tegg writes. | **Yes, for new callouts only.** Check it once in Obsidian. | Keep today's form; without a base, title and body stay joined | AC-16 |
| AP-2510 | **Repairing while the note is open in Docs.** Not tested. | **Test it by hand before the contract.** If Docs overwrites or forks the file, the banner says to close it there first. | Ship without the check | AC-14, AC-17 |
| AP-2511 | **The banner has no board.** | **Reuse the existing note banner's look, no new board.** | Draw a board first | AC-11 |
| AP-2512 | **A key Tegg doesn't know**, without a base (`title: Výlet Můj klíč: 3`): the key could be `klíč` or `Můj klíč`. | **Don't guess: the note stays as today (source view, warning).** With a base it is repaired. | Take the last word as the key; a title can lose a word silently | GD2, AC-7 |

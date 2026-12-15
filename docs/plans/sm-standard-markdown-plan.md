# Plan: slice SM, Tegg writes standard Markdown

Status: **direction decided** (owner, 2026-12-12: "yes, switch to standard markdown"; D-3101, BRD v1.421). AP-2520…AP-2531 (end of this file) accepted as recommended, "Accept all": D-3102…D-3113, BRD v1.422. ACs for SM-1: `docs/acceptance/standard-markdown.md` (approved; AP-2540…AP-2545 → D-3114…D-3119). SM-2 and SM-3 ship together (D-3160, BRD v1.424). Contract for SM-1: `docs/contracts/standard-markdown.md` (accepted; CP-1…CP-8 → D-3161…D-3168). SM-1 is merged (PR #222). ACs for SM-2 and SM-3: `docs/acceptance/standard-markdown-writing.md` (approved, AP-2560…AP-2570 → D-3193…D-3203); contract `docs/contracts/standard-markdown-writing.md` (accepted, D-3204; simplified by D-3205…D-3208).

Why: the owner edits notes in Google Docs (Drive folder) and other Markdown editors. Tegg writes Obsidian's syntax, which those show as raw text, and Google Docs breaks it on save (D-3100). Standard forms show properly and survived a Docs edit in tests.

## 1. What Tegg writes

| | Until now | From slice SM |
| --- | --- | --- |
| Header | One `key: value` per line | The same, with two spaces at the end of each line that isn't in a list, and an empty line after each list and before the closing `---` |
| Link to a note | `[[my task]]`, `[[my task\|text]]` | `[my task](../Tasks/my%20task.md)`, `[text](../Tasks/my%20task.md)` |
| Link to a heading | `[[A#Plan]]` | `[A](./A.md#Plan)` (AP-2523) |
| Link to a day | `[[2026-10-16]]` | `[2026-10-16](../Daily/2026-10-16.md)` |
| Image | `![[photo.png\|400]]` | `![photo](../_attachments/photo.png)` (width: AP-2524) |
| PDF | `![[file.pdf]]` | `[file.pdf](../_attachments/file.pdf)` alone in its paragraph |
| Embedded note | `![[A]]` | AP-2522 |
| Callout | `> [!note] Title` | `> **Note: Title**`, two spaces, then the body (AP-2520) |
| Mindmap | `> [!mindmap\|spider]` and a list | `**Mindmap: spider**`, an empty line, a list (AP-2521) |
| Highlight | `==text==` | AP-2525 |
| Link in a property | `"[[A]]"` | Unchanged (AP-2526) |
| Tag, query block, math, table, checklist | — | Unchanged |

A link's path always starts with `./` or `../`. Google Docs turns `My%20page.md` into `http://My%20page.md` and `/Tasks/a.md` into `http:///Tasks/a.md`; `./` and `../` paths, images included, come back unchanged.

## 2. What stays

- Tegg **reads** every old form as today. Old text keeps its form until the owner converts the vault (SM-3); editing it doesn't change the form (D-3205, D-3206).
- A vault can hold both forms. Links, backlinks, search, queries and the graph treat them alike.
- A Tegg vault still opens in Obsidian without data loss (NFR-POR-01): it reads standard links and images. What changes there: new callouts are plain quotes and new mindmaps plain lists.

## 3. What the code already does, and what is missing

Checked in the code and with the sample note, before and after a Docs edit.

| Already there | Missing |
| --- | --- |
| The index reads `[text](path.md)` as a link (D-298), and since D-3168 also `./` and `../` paths | |
|  | All writers: the `[[` and `@` panels, new objects, `Link to…`, capture, conversion, media, the importer, query-block links |
| The editor and the read view show it as a link chip with a preview | The chip's editing actions for that form |
| Rename and move rewrite relative links and image paths | `relPath` in `packages/doc/src/transform.ts` omits `./` for the same folder, which Docs then breaks |
|  | Showing standard images: the read view draws only their description as text |
| The sample's header reads correctly even after Docs rewrote it | Reading `\#tag` as a tag; removing Docs' backslashes in header values and keys (`my\_key`, `"\[\[A\]\]"`) |
| `> [!type]` and `[!mindmap]` | The new callout and mindmap labels |

About 310 of the 794 acceptance-test files contain old forms. Most check reading, which stays. Those that check written bytes change under one approved `AC-Test-Change` reason.

## 4. Slices

1. **SM-1, reading.** Every new form is read like its old one: callout and mindmap labels, images, PDFs, `\#tag`, Docs' escapes in the header. Nothing writes the new forms yet. Must be on **both** Mac and phone before SM-2 reaches either.
2. **SM-2, writing.** New notes and new text use section 1; old text keeps its form (D-3205). Includes the `./` fix. Released only together with SM-3 (D-3160).
3. **SM-3, existing notes.** Tegg offers to convert a vault (D-3160):
   - The Mac asks the first time each vault is opened in the new version, and shows how many notes would change. Nothing is written before `Convert`. `Not now` is safe, because old forms stay readable.
   - `Convert` makes a restore point (FR-HIS-04), then rewrites only the notes that hold old forms.
   - The phone never runs it (no bulk jobs there); it gets the converted notes through sync.
   - Kept as they are: embedded notes, highlights, links in properties, foldable callouts (D-3104, D-3107, D-3108, D-3114), and notes Google Docs already damaged (slice GD).
   - For its ACs: how to start it after `Not now` (it must be in the command palette, FR-UX-03), a warning to update the phone and let sync finish first, edits that arrive while it runs, and a stopped run.
4. **GD: cancelled (D-3208).** Converted notes no longer break in Google Docs. Notes it already broke are listed after the conversion.

Each slice: ACs, contract, red tests, build.

## 5. Second Google Docs round (done 2026-12-12, fixture `standard-forms-2`)

- Kept: diacritics in a path, raw or encoded; brackets in a path (raw ones come back as `\(2\)`, still the same path, so SM-2 writes `%282%29`); links to a heading or block; brackets and emoji in link text; image width; PDFs; both mindmap labels; callouts of one paragraph.
- Changed, and undone when reading: backslashes in header values and property names; a web address in a property becomes a Markdown link, which is invalid YAML; `![[A]]`, `==text==` and `#tag` are escaped.
- Split: a callout with a second paragraph or a list becomes several quotes (AP-2541).
- Third probe, `header-values`: Docs drops the backslashes before quotes in a property (`"Book \"Dune\""` becomes invalid YAML) and moves a table out of its callout. Single-quoted values survive.
- Tested 2026-12-13 (`multi-line`): a property written as a `|-` block is destroyed, its lines are joined and the next property is swallowed into it. `"a\nb"` survives (AP-2562).
- Still open: the sample in Obsidian (not installed on this Mac) and VS Code, by hand (FR-FMT-14 AC-16).

## 6. Risks

- **T1:** an edited block converted wrongly and losing text; an old link in an edited paragraph rewritten to the wrong note; a move that leaves a relative path pointing elsewhere. Today `[[A]]` survives a move because it holds no folder; `[A](../Tasks/A.md)` needs every linking note rewritten. More files change on a move, so more uploads.
- **T2:** an ordinary quote that starts with bold text taken for a callout; an ordinary list taken for a mindmap.
- **T1:** the vault conversion (SM-3) rewrites many notes at once. A note edited elsewhere at the same time can become a conflict copy, and every changed note is uploaded again.
- A note moved **outside** Tegg (Finder, Drive) breaks its relative links, where `[[A]]` kept working (AP-2527).

## 7. Decided points (D-3102…D-3113 in order)

| # | Issue | Recommendation | Alternative |
| --- | --- | --- | --- |
| AP-2520 | **Callouts.** A standard form has no type or colour marker. | **`> **Note: Title**`, where the word before the colon is one of Tegg's callout types, in English.** Only a quote that starts this way is a callout. | Keep `[!note]`: Obsidian colours stay; Docs shows and escapes the marker |
| AP-2521 | **Mindmaps.** | **A paragraph that is exactly `**Mindmap**` or `**Mindmap: spider**`, directly followed by a list.** | Keep the `[!mindmap]` callout; Docs splits it in two |
| AP-2522 | **Embedded notes** have no standard form. | **Keep `![[A]]` for embeds only,** and teach Tegg to read Docs' escaped `\!\[\[A\]\]`. Other editors show it as raw text. | Write a plain link alone in its paragraph and show it embedded; then no such link can stay a plain link |
| AP-2523 | **Heading and block links.** Editors differ in how they name heading anchors. | **`./A.md#Plan` with the heading's text, encoded, as Obsidian does.** Block links use `#^id`. | GitHub-style `#plan`; works in more viewers, can be ambiguous |
| AP-2524 | **Image width.** | **`![photo\|400](…)`, Obsidian's form,** only when the user resized it. | Don't store a width |
| AP-2525 | **Highlight** has no standard form. | **Keep `==text==`.** It stays readable, and Tegg reads Docs' `\==`. | Write bold; the highlight is lost for good |
| AP-2526 | **Links in properties.** Obsidian only understands `"[[A]]"` there. | **Keep them, and undo Docs' backslashes when reading.** | Write a path; Obsidian loses the link |
| AP-2527 | **A note moved outside Tegg.** | **If the path doesn't exist, resolve by file name as `[[A]]` does,** and show the link as working. Tegg corrects the path when that block is next edited. | Show it as broken |
| AP-2528 (amended by D-3160) | **Existing notes.** | **Convert a block only when you edit it; offer the whole-vault job later,** once the new forms have been used for a while. | Convert everything at once |
| AP-2529 | **The Docs repair (FR-FMT-13).** Old notes still break when edited in Docs. | **On hold until SM-2, then build the smaller version.** Recognise, read and repair old-form notes; new-form notes only need their escapes undone. | Build it first, as drafted |
| AP-2530 | **Image description.** | **The image object's title, else the file name.** | Empty |
| AP-2531 | **The Capacities importer** writes old forms. | **Switch it in SM-2 with the other writers.** | Leave it; convert later |

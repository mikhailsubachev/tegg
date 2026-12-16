# Acceptance Criteria: Links in properties and tables, file links, no `Properties` toggle

See [README](README.md) for conventions. Owner feedback of 2026-12-16 on 0.18.0, decisions D-3327…D-3332 (BRD v1.490); boards `Main`, `MainProperties`, `MainNoTags` (the panel has no head). Contract: `docs/contracts/ms3-shell.md` §11.1 (`open_external`).

**Status:** written from the owner's feedback and answers, 2026-12-16.

**Scope.** FR-EDT-07 (the panel), FR-TYP-09 and FR-QRY-05 (table cells), FR-EDT-02 (note text), NFR-SEC-01 (what `open_external` accepts).

**Not here.** A `file:` item on an object card stays text (D-2085, D-2113). The editor's link field and pasting a URL on a selection still refuse `file:` (editor.md FR-EDT-05 AC-4, FR-EDT-14 AC-4). E-mail values stay text in the panel and in tables. Links aren't recognised in Number, Select, Multi-select and E-mail values.

**Risk.** T1: a value or a note rewritten because it is drawn as a link. Security: a click in a synced note that runs a program (NFR-SEC-01 AC-9). T2: a link that opens something else than what it shows.

## Reference table

### RL1. URLs drawn as links

| URL | Where | Shown as (Mac) | Click or ⏎ (Mac) | Phone |
| --- | --- | --- | --- | --- |
| `http:`, `https:` | a property value in the panel, the read view's strip, a preview | the URL as written | `open_external` with the URL | the same link, through `android_open_url` |
| `http:`, `https:` | a table cell | `<host>/<last segment>` (D-2085's rule), the URL as the tooltip | the same | the same |
| `file:` (local) | a property value, a table cell | `↗ <last segment>` (percent-decoded, NFC), the decoded path as the tooltip | `open_external` with the URL | `↗ <last segment>`, not a link |
| `file:` (local) | note text: `[text](file:///…)`, `<file:///…>`, a bare `file:///…` | the text as written | the same | as text, not a link |
| any other scheme, `file:` with another host | anywhere | text, never a link (D-145) | nothing | text |

- A `file:` URL is **local** when it is `file:///<absolute path>` or `file://localhost/<absolute path>`.
- A URL inside a longer value (`viz https://example.com/a, strana 2`) is a link and the rest stays text. It ends at whitespace, `<`, `>` or `"`; trailing `.`, `,`, `;`, `:`, `!`, `?`, `'` and an unmatched `)` or `]` don't belong to it.
- Every link has `data-link-kind="external"`. Nothing is fetched (D-43).

## Criteria

### NFR-SEC-01 (adds to AC-1…AC-8)

- **AC-9** **What `open_external` does with `file:` (D-3327; security).** On the Mac:
  - a local `file:` URL of a folder opens the folder in Finder. Any other existing path is only selected in Finder: a file, a script, an executable, a symbolic link, and a folder whose name has an extension (`Nástroj.app`, `v1.2`). Nothing is ever launched;
  - the path is percent-decoded as UTF-8 and found whether the disk has it in NFC or NFD; `?` and `#` parts are dropped;
  - refused as `Unsupported`, opening nothing: another host (`file://server/share`), no absolute path (`file:`, `file:relative`), bytes that aren't UTF-8, a NUL (`%00`);
  - a path that doesn't exist is refused as `NotFound`;
  - `http`, `https` and `mailto` work as before; every other scheme is refused.

  On Android nothing changes: `android_open_url` refuses `file:` (AC-4). *(L4)* Test: `nfr_sec_01_ac9_file_links_never_run_anything`

### FR-EDT-02 (adds to AC-1…AC-27; changes read-view.md AC-10 for `file:`)

- **AC-28** **`file:` links in note text (D-3327, D-3328).** With `[podklady](file:///Users/test/Podklady%20k%20v%C3%BDletu/)`, `<file:///Users/test/mapa.pdf>` and a line `Viz file:///Users/test/Projekty/Jaro%202027/, strana 2.`:
  - on the Mac all three are links, in the editor and in the read view (a read-only note); the third link's text is `file:///Users/test/Projekty/Jaro%202027/`, without the comma. A click calls `open_external` once with the URL as written; the route doesn't change;
  - `[x](file://server/share)`, `[y](javascript:alert(1))` and a URL in inline code or a code block are no links and open nothing;
  - opening the note writes nothing, and an edit of another paragraph keeps these lines byte for byte;
  - on the phone none of them is a link, and a tap calls neither `open_external` nor `android_open_url`;
  - when the path doesn't exist, a `status` message reads `Not found on this Mac: <decoded path>`.

  *(L5; L5p)* Tests: `fr_edt_02_ac28_file_links_in_note_text`, `fr_edt_02_ac28_file_links_are_text_on_the_phone`

### FR-EDT-07 (adds to AC-1…AC-34)

- **AC-35** **URLs in property values are links (D-3329; amends types.md FR-TYP-08 AC-13).** In the panel, out of edit mode, the values of Text, Long text, URL and Source show their URLs as RL1 says; `[[links]]` stay chips beside them. On a note with `source: https://example.com/browse/ABC-1`, a Text value `viz https://example.com/a, strana 2` and a URL value:
  - each has one link with the URL as its name; a click and ⏎ call `open_external` once with that URL; nothing is written;
  - `source: file:///Users/test/Podklady%20k%20v%C3%BDletu/` shows the link `↗ Podklady k výletu`;
  - `javascript:alert(1)` and `file://server/share` stay text;
  - the values of `Other properties`, the read view's strip and a preview's properties show the same links.

  On the phone's Properties tab `http` and `https` are links that go through `android_open_url`; a `file:` URL shows `↗ Podklady k výletu` and is no link. *(L5; L5p)* Tests: `fr_edt_07_ac35_urls_in_property_values_are_links`, `fr_edt_07_ac35_urls_on_the_phones_properties_tab`
- **AC-36** **Still editable (D-3329; T1).** A field showing a link keeps its textbox with the whole value as written. A click beside the link, also when the URL is longer than the field, puts the caret into the field, which then shows the plain text; Tab reaches it too. Typing and ⏎ write the new value in one `note_write`; Esc, or leaving the field without a change, writes nothing. *(L5; L5p)* Tests: `fr_edt_07_ac36_a_linked_value_is_still_editable`, `fr_edt_07_ac36_a_linked_value_is_still_editable_on_the_phone`
- **AC-37** **No `Properties` toggle (D-3332; replaces read-view.md FR-TYP-08 AC-5; amends D-127).** On the Mac the region `Properties` has no button `Properties`: its rows always show, in the editor and in the read view, also when the stored UI state has `propertiesOpen: false` from an earlier version. The command palette doesn't list `Toggle properties`. `Other properties (<n>)` still folds (AC-2). *(L5)* Test: `fr_edt_07_ac37_properties_are_always_open`

### FR-TYP-09 (adds to AC-1…AC-40)

- **AC-41** **A relation to one object that holds a list (D-3330; amends AC-2).** When a relation without `multiple` has a list of links (`project: ["[[A]]", "[[B]]"]`, also a list of one), its table cell shows every link as a chip, as the panel does: a click opens that object and not the row's, a link that doesn't resolve has the broken style, and there is no warning icon and no `[[`. The same on a query page and in a query block. A list with an item that isn't a link stays raw with the warning. Nothing is written. *(L5)* Test: `fr_typ_09_ac41_single_relation_with_a_list_shows_chips`
- **AC-42** **URLs in table cells (D-3331).** In Source, URL, Text and Long text cells a URL is a link as RL1 says: `https://example.com/browse/ABC-1` shows `example.com/ABC-1` with the whole URL as `title`. A click opens it once and doesn't open the row or navigate. Sorting and filtering still use the value as written. *(L5)* Test: `fr_typ_09_ac42_urls_in_table_cells_are_links`

### FR-QRY-05 (adds to AC-1…AC-57)

- **AC-58** **Links in the phone's tables (D-3331; amends android-phone.md AC-50, FR-TYP-09 AC-38).** In a type page's table and a view's table on the phone, relation chips and `http(s)` URLs are links: a tap on a chip opens that object, a tap on a URL goes through `android_open_url`, and neither opens the row's object. A tap anywhere else on the row opens the row's object as before; a `file:` URL is text, so a tap on it opens the row. A link's hit area is at least 40 px high and never reaches another row. Nothing is written. *(L5p)* Test: `fr_qry_05_ac58_links_in_phone_tables`

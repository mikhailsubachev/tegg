# Standard forms: the shared corpus (FR-FMT-14)

Read by `packages/doc/test/standard_*.ac.test.ts` and `crates/tegg-format/tests/ac_standard_markdown.rs`, so that both readers are held to one result (`docs/contracts/standard-markdown.md`). Synthetic, written for this purpose (D-50). Byte-exact: don't open and re-save these files in an editor.

| File | Holds |
| --- | --- |
| `links.md`, `images.md`, `pdfs.md`, `callouts.md`, `mindmaps.md`, `escapes.md` | the input notes |
| `expected.json` | links, tags and block kinds of those notes and of the captured notes in `../google-docs/`; pairs of a labelled form and its old form |
| `undocs-cases.json` | small texts before and after `undocs`, one or more per rule of the contract's §1, and texts without the Docs mark |
| `undocs/<name>.md` | what `undocs` gives for `../google-docs/<name>.docs.md` |

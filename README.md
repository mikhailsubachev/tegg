# Tegg

**A local-first note-taking app for macOS and Android. Every note is a typed object, and every object is a plain Markdown file on your disk.**

I have used most of the note apps out there: Notion, Obsidian, Capacities, Anytype, Joplin, Google Keep, OneNote, AFFiNE, MarkText. Most of them lock your notes into their own format or upload them to their cloud. As a contractor I can't keep client data outside approved places. I also wanted my notes to work with Claude Code. So I built my own app.

Tegg keeps everything in a folder you choose (a *vault*), as standard Markdown files. Claude Code, scripts, sync tools and other Markdown editors work on the same files. I have used it for my daily work since November 2026.

> **Status:** an early, single-user app, built for my own workflow. The [latest version](https://github.com/mikhailsubachev/tegg/releases/latest) is there for the Mac and as an Android APK. The Mac app isn't signed with an Apple Developer ID or notarized yet.

## Features

### Your files, not a database
- **Standard Markdown files** with a YAML header, relative links and ordinary images. Other Markdown editors and Google Docs show these forms and keep them. Obsidian's `[[wikilinks]]`, embeds and callouts are read as well, and `Convert notes to standard Markdown…` rewrites a vault that still has the older forms, with a backup first.
- **A Tegg vault opens in Obsidian** without losing anything. The callouts and mindmaps Tegg writes show there as plain quotes and lists.
- **Opening and saving a note without edits doesn't change a byte.** Markdown, HTML and header keys Tegg doesn't know are kept as they are.
- **Safe writes.** Every file is written atomically (a temporary file, then a rename), and only files that actually changed are written.
- **Changes made outside the app show up within 2 seconds.** Tegg never silently overwrites them. Sync conflicts get their own **Conflicts** page, with both versions side by side.
- **Backups before bulk changes.** Renames, imports and type changes make a restore point first and can be undone. Deleted objects go to **Trash**, a `.trash/` folder in the vault.
- **No telemetry, and no network calls on the Mac.** The phone app talks only to Google Drive, and only if you set up its sync. The search index lives outside the vault and can be rebuilt from the files at any time.

### Objects and types
- **Every note is an object of a type:** Page, Task, Quick Note, Daily Note, Tag, Image, PDF, and your own types such as Meeting, Person, Decision or Project (`Add starter types…` gives you a few).
- **Types define their own properties** (text, long text, number, checkbox, date, date and time, date range, select, multi-select, URL, and relations to other objects), an icon for the type and for each property, what its cards show, and whether new objects need review. Types are YAML files in `.tegg/types/`.
- **One card for every object**, the same on walls, in card embeds (`![[Note|card]]`), in previews and on task cards: title, opening lines, property pills and tags. Icons come from the full Lucide set, with a searchable picker.
- **Change type, move and rename** without breaking links. Moving objects between types, deleting a property or deleting a type runs as a job with a backup and an **Undo**.
- **Views on type pages.** Each type page has tabs of saved views, shown as a **List**, **Table**, **Wall** of cards or **Graph**. Lists, tables and walls can be grouped by a property, by a date (day, week, month or year) or by a linked object, for example notes by project. Lanes can be columns or rows, and there is multi-level sorting, a tag filter and resizable columns.

### Writing
- **A block editor on Markdown:** headings, lists, checklists, quotes, code blocks, tables, callouts and embeds, with a block menu and ⇧⌘↑ / ⇧⌘↓ to move blocks. `Toggle Markdown source` shows the raw file.
- **Tables edited in place,** on the Mac and the phone: insert, move, sort and align rows and columns. Cells can hold formatting, links, lists and headings.
- **Links and backlinks.** Type `[[` to link to any object. The **Backlinks** tab shows who links here. Web addresses in properties and tables are links too, and a `file:///` link shows the file in Finder.
- **Embeds** of other notes, images and PDFs. Images and PDFs are objects too.
- **PDFs open inside Tegg.** A PDF's own page shows its pages, with zoom, on the Mac and on the phone.
- **Object previews.** Hover a link to see the object without leaving the page.
- **Outline.** A rail of short lines on the note's edge shows its headings; hover it or press ⌘J to jump.
- **Mindmaps.** A list under a line with `**Mindmap**` is drawn as a map, in `right` or `spider` layout. Edit it from the keyboard, fold branches, add children with `+` and drag branches around. In other editors it's still a plain list.
- **A `/` menu** for blocks, objects and media, and `+` to create a new object of any type and link it in place.
- **Daily notes** with `Go to Today` and a date picker.
- **Turn into task / Turn into object** for a selected line or block.
- **Export a note** as Markdown (with its images and PDFs), plain text or PDF, on the Mac and on the phone. Embedded notes and query results are written out, and the vault stays as it is.

### Tasks
- **Tasks are objects** with a status, a due date and tags.
- **Kanban** grouped by status or tag. Drag cards, or move them with the keyboard, and reorder the status columns.
- **Schedule** view: overdue and today first, then this week, then later. Both are ordinary views you can change or add to.
- **Filter tasks** by text on both views. A new task is one global shortcut away (⌃⌥T).

### Capture and the Inbox
- **Quick Capture from anywhere in macOS** with ⌃⌥Space: a small window opens in under 300 ms. Type a thought and pick a type and a due date. The app also lives in the menu bar.
- **Review workflow.** For each type you choose whether new objects start as *Unreviewed*. Unreviewed objects land in the **Inbox**, ready for triage: convert, append to another note, link, tag, or mark reviewed, one at a time or in bulk.
- **Built for working with Claude Code.** Claude writes decision logs, meeting notes and daily updates as Markdown files straight into the vault. They show up in the Inbox for review, with no app switching and no import step.

### Finding things
- **Search with typo tolerance.** Results are ranked by title first, then aliases, properties and text. The last word matches as a prefix, and words with a similar spelling are found and marked. Matching ignores diacritics, so `dulezite` finds `důležité`.
- **Related notes.** A `Related` tab lists notes that share the most distinctive words with the open one. Czech and English words are compared by stem, so related notes show up even when nothing links them.
- **Saved queries.** Saved queries (`.tegg/queries/*.yml`) are shown in any of the view displays, on their own page or as a block inside a note.
- **Tags** with colours, a page per tag, and rename and delete across the vault.
- **Pinned items** in the sidebar.

### Graph
- **One note or the whole vault.** The right panel and the full view show what surrounds a note, with depth 1–3. `Graph` in the sidebar shows the whole vault. Up to 1,000 objects are drawn, the most connected first.
- **Made to be readable.** Up to 14 notes stand in a ring, in an order where few lines cross. Larger graphs group linked notes into clusters.
- **Tags are nodes too,** so notes that share a tag are connected. Hide the types you don't need, and size nodes by their links.
- **Hover a node** to light up its links, and click it for a preview. The graph works from the keyboard and with VoiceOver.
- **Any view can be a graph** of its results and the links between them.

### Mac app
- **A native macOS app** (Tauri 2, Apple Silicon, macOS 14+), with a menu bar icon, global shortcuts and two-finger swipe for back and forward.
- **Keyboard first.** Every action is in the command palette (⌘K), and shortcuts are listed under `Keyboard shortcuts`.
- **Four themes:** Light, Cream, Anthracite and Dark, or follow the system with the light and the dark one you pick. Normal or wide page width, and a focus mode.
- **Several vaults**, with a vault switcher and recent vaults.
- **Sync with what you already use.** Tegg has no sync of its own on the Mac: keep the vault in a folder that iCloud Drive, Google Drive or Dropbox syncs.

### Android
- **The same vault on the phone.** An Android app built from the same code reads and edits the same Markdown files: notes, tasks, daily notes, backlinks, search and the graph, in a phone layout with a bottom bar. Views can be sorted there; their columns, grouping and filters are set on the Mac. Types can be created and edited there. In a vault with the built-in Google Drive sync, notes can be renamed there too, and links follow.
- **Share to Tegg.** Share a picture, a PDF, a link or text from another app, or choose Tegg in the menu for selected text. A sheet opens, and `Save` adds it to your vault.
- **Built-in Google Drive sync.** Pick a vault folder in My Drive or under Drive's `Computers`, and Tegg keeps a copy in the app's own storage in sync, also in the background. It talks only to Google's API, nothing else. Or open a folder that another sync app keeps up to date.

### Import
- **Capacities import.** `Import…` takes a Capacities export (a .zip or a folder) through Source, Space, Where, Mapping, Preview and Import steps. Nothing is written before the last step, an existing vault is backed up first, and a failed import is rolled back.

### Not built yet
- **Opening an existing Obsidian vault or Markdown folder.** For now, create a new vault and copy the notes into its folder. Notes without a type count as Pages.
- **Import from Notion and Anytype.**
- **Exporting several notes at once.**

### Performance
Automated benchmarks check these targets on generated vaults of up to 20,000 notes, on an M2 Pro.

| What | Target |
|---|---|
| Cold start to a usable window | < 2 s |
| Open a note | < 150 ms |
| Full-text search | < 200 ms |
| Typing | ≥ 95 % of keystrokes drawn in the next frame |
| Quick Capture window | < 300 ms |
| Graph around a note, up to 150 objects, first picture | < 300 ms p95 |
| Graph of 1,000 objects, first picture | < 3 s p95 |
| Related notes on 20,000 notes | < 100 ms p95 |
| Initial index of a new vault | < 30 s, with the app usable meanwhile |

## Install

1. Download `Tegg-<version>.dmg` from the [latest release](https://github.com/mikhailsubachev/tegg/releases/latest) and drag Tegg to Applications.
2. The app isn't notarized yet, so macOS blocks the first launch. Try to open Tegg once, then go to **System Settings › Privacy & Security** and click **Open Anyway**.
3. Choose `Create new vault`, or `Open existing folder` for a Tegg vault you already have.

Requires macOS 14 or later on Apple Silicon.

On a phone with Android 11 or later, install `Tegg-<version>.apk` from the same release. Allow installs from your browser or file manager when asked.

## Vault layout

```
<vault>/
  Pages/ Tasks/ Quick Notes/ Daily/ Tags/ Images/ PDFs/ <your types>/   one folder per type
  _attachments/        image and PDF files
  _templates/<Type>/   templates
  .tegg/vault.yml      vault settings
  .tegg/types/*.yml    type definitions
  .tegg/queries/*.yml  saved queries
  .tegg/pinned.yml     pinned items
  .trash/              deleted objects
```

A note is an ordinary Markdown file, here `Decisions/Use SQLite for the index.md`:

```markdown
---
id: 01JD3K…
type: decision
title: Use SQLite for the index
created: 2026-11-14T09:12:00+01:00
review: unreviewed
tags:
- architecture

---

We keep the index in SQLite FTS5 outside the vault, so it can always be rebuilt from the files.
Related: [Index design](../Pages/Index%20design.md)
```

## Build from source

You need Node.js, Rust and the Xcode command line tools.

```bash
for d in packages/* app tools/qa; do (cd "$d" && npm ci); done
cd app
npm run app:dev      # run in development
npm run app:build    # build Tegg.app in src-tauri/target/release/bundle/macos/
```

`npm run app:release -- <version> --no-apk` builds a release with a DMG and replaces `/Applications/Tegg.app`. Without `--no-apk` it also builds the Android APK, which needs the Android SDK and a signing key.

## What's in this repository

| Folder | What it holds |
|---|---|
| `app/` | The Mac and Android app: the Tauri shell, the React UI and their tests |
| `crates/` | The Rust core: vault files, index and search, types, bulk changes, import, sync |
| `packages/` | TypeScript packages: Markdown documents, the block editor, type rules |
| `docs/` | Requirements, acceptance criteria, contracts and architecture |
| `tools/` | The `./verify` checks, a generator for test vaults, Android scripts |
| `tests/fixtures/` | Synthetic notes and exports for the tests |
| `qa/` | Review reports and checklists for manual tests |
| `spikes/` | Reports of the first experiments |

## How it's built

- **Stack:** Tauri 2 with a Rust core, a React and TypeScript UI, a TipTap/ProseMirror editor working on source blocks, unified/remark for Markdown, and SQLite FTS5 with a `notify` file watcher for the index.
- **Specification first:**
  - The requirements are in [`docs/Business Requirements.md`](docs/Business%20Requirements.md).
  - Acceptance criteria are in [`docs/acceptance/`](docs/acceptance/). Nearly all of them are automated tests; those that need a person are marked `[manual]`.
  - The architecture is in [`docs/architecture.md`](docs/architecture.md).
- **Tested locally:** one `./verify` script runs the commit, push, merge and release gates: unit, WebKit and real-app tests, plus performance benchmarks. `./verify install` sets up the git hooks.
- **Built with Claude Code.** Separate Claude agents write the acceptance criteria, write the tests before the code, and review each change against the requirements.

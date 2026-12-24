# Slice SH: share to Tegg on Android (2026-12-22)

Status: **accepted by the owner on 2026-12-22 ("Accept all ten"): AP-SH1…AP-SH10 are D-3540…D-3549 in order, and the requirement is FR-CAP-08 (BRD v1.540).** SH-0 is run: go (`spikes/android-share/FINDINGS.md`, 2026-12-23). The design board is done (`MobileShare`, 2026-12-23) and its points are D-3550…D-3560 (§9, BRD v1.541). The acceptance criteria are accepted (`docs/acceptance/android-share.md`; D-3561…D-3581, BRD v1.542). Next: the contract. No product code yet.

The Android facts below (what other apps send, start time, intent behaviour) come from general knowledge and were **not checked on a device**. SH-0 (§7) checks them.

## 1. What is built

Tegg appears in Android's share menu. Sharing text, links, pictures or PDFs opens a **capture sheet** inside Tegg; Save creates the object as desktop Quick Capture does, and returns to the app the owner came from.

This is the Android counterpart of FR-CAP-02 (macOS Share sheet), which covers the Mac only, so it has a requirement of its own, FR-CAP-08.

## 2. What the owner sees

1. In another app: highlight text, or pick pictures, then **Share → Tegg**.
2. Tegg opens with a bottom sheet: title, text, attachments, type (the vault's default, FR-VLT-05), tags, **Save** and **Cancel**.
3. **Save** writes the object, shows `Saved to Tegg` and returns to the other app. **Cancel** or the system back gesture discards and returns.

| Shared | Result |
| --- | --- |
| Text | First line is the title, the rest the body, trailing `#tags` become tags (as `captureParts`, D-539) |
| Link, with or without text | The link stays in the body as text; nothing is fetched (D-43, NFR-SEC-01). A shared page title is the title (AP-SH6) |
| One or more pictures | An Image object for each, embedded in one new object (as desktop capture, D-624) |
| PDF | A PDF object, embedded the same way |
| Anything else | A message that Tegg can't take it; nothing is written |

Pictures follow the built rules: HEIC is stored as it is (AP-533), and a file over 200 MB is refused.

If no vault is set up, or "All files access" is off, the sheet says so and offers to open Tegg. The shared content is kept until it is saved or discarded.

## 3. How it works

### 3.1 Receiving (Kotlin, `tauri-plugin-tegg-android`)

- `.ShareActivity`, which shows nothing, gets the intent filters for `ACTION_SEND` and `ACTION_SEND_MULTIPLE` (`text/plain`, `image/*`, `application/pdf`) and `ACTION_PROCESS_TEXT` (D-3546), and hands the share to `MainActivity` in Tegg's task, so Tegg never runs inside the sending app (android-share §2, §3.1).
- The plugin reads the intent both at start (`load`) and when Tegg is already running (`onNewIntent`, which today handles only the Google sign-in redirect).
- Shared files arrive as `content://` addresses that stop working later, so they are copied at once into app-private storage, with the text beside them. This is the **pending share**. It is machine-local and never in the vault (FR-STO-07).
- An intent already handled must not be taken again (activity recreated, or Tegg reopened from Recents), or a share would be saved twice.

### 3.2 Saving (Rust, existing)

- `Core::capture_create` and the media staging (`stage`, `write_staged`) are in the shared code and reused, so writes stay atomic (FR-SYN-02) and no second Markdown writer appears.
- `capture_context` and `capture_create` are desktop-only commands today. The phone gets its own registration of them, plus commands to read and drop the pending share. File bytes go from disk to staging in Rust and do not pass through the page.
- The save counts as a write for Drive sync (android-phone §2.3), so it uploads like any edit, including after Tegg goes to the background.

### 3.3 The sheet (TypeScript)

- A new phone component on the existing `Sheet`, using `captureParts`, `newObject({ capture: true })` and the tag field of the desktop capture page. The desktop capture page itself is not moved to the phone: it is built around its own window.
- The sheet opens **over** whatever Tegg was showing. The open note stays mounted and is not navigated away from, so unsaved typing is safe (NFR-REL-02).
- Strings are externalized (NFR-OTH-02); light and dark (FR-UX-05); touch targets ≥ 44 pt.

### 3.4 What does not change

No new permission. The file format, the index and the Mac app are untouched.

## 4. Not in this slice

- A separate native popup that saves without starting Tegg (AP-SH2).
- Fetching link titles or preview images (D-43).
- A launcher shortcut, widget or quick-settings tile for an empty capture. It is a natural next step on the same sheet.
- Audio, video and other file types.
- Task fields (due, priority) and quick-add words in the sheet (AP-SH8).
- The macOS share extension (FR-CAP-02) stays as it is.

## 5. Testing

- **Unit and component:** turning a pending share into title, body, tags and attachments; the sheet's states.
- **Rust host tests:** the pending share's read, drop and no-duplicate rules; staged files through `capture_create`.
- **Chromium and WebKit at phone width:** the sheet (AP-2009).
- **Real app (L6, D-382):** on the emulator, with share intents sent by `adb`: cold start, Tegg already open with unsaved typing, several pictures, Cancel, no duplicate after reopening from Recents, and the written files byte for byte. Each run needs the owner's OK first.
- Synthetic content only (D-62).

## 6. Risks

| Risk | What reduces it |
| --- | --- |
| Starting Tegg from a share is too slow | SH-0 measures it on the owner's phone before anything is built; the native popup is the fallback |
| A share is lost if Android kills Tegg | The pending share is on disk before the sheet opens |
| A share is saved twice | §3.1's handled-intent rule, with a real-app test |
| Apps send text and links in different shapes | SH-0 records what the owner's apps send; ACs use those shapes with synthetic text |

## 7. Steps

1. **SH-0, a short spike** (throwaway): the intent filter and a log, on the owner's phone. It records (a) what the browser and the gallery send for highlighted text, a page, one and several pictures, a PDF; (b) the time from tapping Tegg to a usable screen, cold and warm; (c) whether returning to the previous app works after Save.
2. Design board for the sheet, by the owner (D-3548).
3. BRD: FR-CAP-08 and D-3540…D-3549 (done, v1.540).
4. ACs (`docs/acceptance/android-share.md`), then contract (`docs/contracts/android-share.md`).
5. Red tests by `test-author`, reviewed by `test-reviewer`.
6. Build, `qa-reviewer`, release with the APK.

## 8. Decided points

| Point | Question | Decided |
| --- | --- | --- |
| AP-SH1 | Add the requirement? | Yes: FR-CAP-08 "Android share target", priority S |
| AP-SH2 | Sheet inside Tegg, or a native popup that doesn't start the app? | Sheet inside Tegg: one writer, and the note is saved and synced at once. Revisit if SH-0 shows a cold start that is too slow |
| AP-SH3 | Show the sheet, or save immediately on share? | Show the sheet, so a tag or title can be added; Save is one tap |
| AP-SH4 | After Save, stay in Tegg or go back? | Go back to the other app |
| AP-SH5 | Which content? | Text, links, pictures, PDFs |
| AP-SH6 | FR-CAP-02 stores the source URL and app as attributes. The same here? | A shared page title becomes the title. The link stays in the body, and also fills `url` where the type has that attribute (FR-CAP-07). The source app is not recorded |
| AP-SH7 | Also a "Tegg" item in the text selection menu (next to Copy and Share)? | Yes; it opens the same sheet. It passes the text only, without the page link |
| AP-SH8 | Quick-add words and task fields when the type is Task? | Not in this slice; the title is taken as typed |
| AP-SH9 | Who makes the design board? | The owner, as for the other phone screens (AP-2008) |
| AP-SH10 | Text shared with pictures: one object or two? | One: the text is its body, the pictures are embedded below |

## 9. Points from the design board (2026-12-23)

Where this section differs from §2 and §8, this section holds.

| Decision | What |
| --- | --- |
| D-3550 | A shared title that holds a link is not used; the title is the first words of the quote |
| D-3551 | Files that can't be added are named and left out; the rest is saved |
| D-3552 | Pictures and PDFs without a title give an `Untitled` note |
| D-3553 | A second share waits until the first is saved or cancelled |
| D-3554 | Only `Cancel` and Back discard; a tap outside or a swipe down does nothing |
| D-3555 | A file over 200 MB has its own message |
| D-3556 | A long first line is cut at about 80 characters for the title, and kept whole in the body |
| D-3557 | `Save` is disabled when nothing is left to save |
| D-3560 | A share is saved into the vault opened last; the sheet shows its name and offers no choice (replaces D-3558, D-3559) |

D-3561…D-3581 refine this: the pending share records what has been written so a retry reuses it (D-3572), and there is no `Saving 3 of 5` counter (D-3571).

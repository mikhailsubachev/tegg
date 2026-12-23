# SH-0: share to Tegg on Android (plan `docs/plans/android-share-plan.md` §7)

Status: **run by the owner on their phone; recorded 2026-12-23. Go.** SH-0 is complete: the share report is recorded below.

The probe was throwaway code and is not committed: a separate app, `Tegg probe`, with no permissions. It showed the shape of a share (type, lengths, where a link sits, file type and size), never the content.

## Run on the phone

1. Install the APK, share each case below to `Tegg probe`, tap `Save (go back)` each time and note where you land.
2. Tap `Copy report` and send the report back.
3. Uninstall the probe.

| #   | Case                                                         | Result |
| --- | ------------------------------------------------------------ | ------ |
| 1   | Browser: highlighted text, Share                             | ok     |
| 2   | Browser: highlighted text, the selection menu's `Tegg probe` | ok     |
| 3   | Browser: share the page                                      | ok     |
| 4   | Gallery: one picture                                         | ok     |
| 5   | Gallery: several pictures                                    | ok     |
| 6   | A PDF from Files                                             | ok     |
| 7   | Highlighted text in another app you use often                | ok     |

## Start time

The probe can't measure this. Close Tegg from Recents, start it from its icon while recording the screen, and count the seconds until a note can be tapped. Do it three times. This stands in for a start from the share menu.

| Run | Seconds     |
| --- | ----------- |
| 1   | below 1 sec |
| 2   | below 1 sec |
| 3   | below 1 sec |

## Outcome

- All seven cases reached the probe and worked (owner's `ok`), with `Save (go back)` tapped as in step 1. The app landed on was not noted per case.
- Tegg starts in under 1 s from its icon, so the sheet inside Tegg stays (D-3541) and no native popup is needed.
- Not seen: a camera photo (JPEG or HEIC) or a mix of file types in one share. The acceptance criteria cover them with synthetic files.

## Share report (received 2026-12-23)

| Share | Sent by | What arrived |
| --- | --- | --- |
| PDF | Files by Google (`com.google.android.apps.nbu.files`), cold start | `SEND`, `application/pdf`; extras: the stream only. A readable `content` address, `.pdf`, 30,807 bytes |
| Text | referrer unknown, probe already running; the case is not confirmed | `SEND`, `text/plain`; extras: the text only. 205 chars, 1 line, no link, no subject or title, not styled |
| Highlighted text | Chrome (`com.android.chrome`), probe already running | `SEND`, `text/plain`. Text: 115 chars, 2 lines, starts with a quote mark; line 2 is the page link alone, with `#:~:text=`. Subject and title: 35 chars each, both holding a link among other text |
| Selection menu | Chrome, cold start | `PROCESS_TEXT`, `text/plain`; extras: the selected text and its read-only flag. 17 chars, 1 line; no link, subject or title |
| Whole page | Chrome, probe already running | `SEND`, `text/plain`. Text: 47 chars, the page link alone. Subject and title: 44 chars each, the page title, no link |
| One picture | Google Photos (`com.google.android.apps.photos`), probe already running | `SEND`, `image/png`; extras: the stream and the calling package. A readable `content` address, `.png`, 187,654 bytes; no text, subject or title |
| Several pictures | Google Photos, probe already running | `SEND_MULTIPLE`, `image/png`; extras: the streams and the calling package. Two readable `content` addresses, both `.png`, 187,654 and 911,457 bytes; no text |

- Several pictures arrive as one share with a list of files.
- A page share fits D-3545 as it stands: the page title is the title and the link is the body.
- The selection menu gives the words only, as D-3546 says. `Share` is the way to keep the link and page title.
- Chrome sends the highlight with its page link, on a line of its own, and a title in both `SUBJECT` and `TITLE`. By D-3545 that title becomes the note's title and the quote and link its body.
- A shared title can itself hold a link, so the acceptance criteria need a case for it.
- A PDF comes with no title or subject, so its title has to come from the file name.
- The sending app can't be relied on to be known (D-3545 records none).

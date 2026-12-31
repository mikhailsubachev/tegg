# A PDF's pages on its object page (FR-ATT-02, D-3606), 2026-12-31

**Red tests** (`test-reviewer`): three fixes, all taken before the red commit: a zoom step whose middle point can't be centred near the PDF's end, page places compared with rounding, a scroll right after a zoom click. The two questions (the order of `ready` and the first drawing; reading a large canvas on each poll) are answered in the helper.

**Build** (`qa-reviewer`): findings 1–3 and the minor 5 and 6 are fixed.

1. The place in the PDF was lost when the width changed: `bug_d3606_fr_att_02_turning_the_phone_keeps_the_place`.
2. pdf.js kept the pictures of every page visited: a page let go is cleaned up. No test; AC-2 counts drawings only.
3. A worker that can't start left `Opening the PDF…` for ever: `bug_d3606_fr_att_02_a_worker_that_cannot_start_shows_the_message`.
4. One broken page took the whole PDF with it: `bug_d3606_fr_att_02_a_broken_page_leaves_the_others`.

**Also checked by hand:** the bundle under the app's own CSP, in WebKit and Chromium, with text, fax (CCITT) and JPEG 2000 PDFs.

**Open:** the push gate and `app/e2e/pdf_pages.ac.test.ts` need the owner's Mac; not tried on a real phone.

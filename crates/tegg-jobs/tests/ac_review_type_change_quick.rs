//! Type changes into and out of Quick Note follow its review switch (L4): docs/acceptance/types.md FR-TYP-12 AC-17
//! (D-3341, D-3462). With Quick Note's review off, a Page changed to Quick Note gets no `review` key (and loses one it
//! had) in the same write as the type; with it on, `review: unreviewed`; a Quick Note changed to Page loses its entry
//! whatever the switch says. On temporary copies of tests/fixtures/vaults/type-moves/ with the real `@tegg/doc`
//! transformer (`NodeTransformer`, D-82). Interface: docs/contracts/ms4-jobs.md §15.4, §16.2 (`JobOp::TypeMove`
//! unchanged). Written from the ACs and the contract only (D-61). `modified` changes with a type change and is masked.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::time::Duration;

use common::{open_core, read_text, run_job, sandbox, write_raw};
use moves_setup::{fx, masked, moves_vault, type_move, CLANEK};
use review_setup::last_entry;
use tegg_jobs::Phase;

const QN_YML: &str = ".tegg/types/quick-note.yml";

fn without_review(text: &str) -> String {
    text.split_inclusive('\n').filter(|l| !l.starts_with("review:")).collect()
}
fn review_word(text: &str, word: &str) -> String {
    let line = text.lines().find(|l| l.starts_with("review:")).expect("setup: a review line").to_string();
    text.replacen(&format!("\n{line}\n"), &format!("\nreview: {word}\n"), 1)
}

// ------------------------------------------------------------------------------------------------ AC-17

#[test]
fn fr_typ_12_ac17_type_changes_follow_the_switch() {
    let sb = sandbox();
    let root = moves_vault(&sb);
    let qn = read_text(&root, QN_YML).expect("setup: quick-note.yml");
    write_raw(&root, QN_YML, review_word(&qn, "false").as_bytes());
    // A Page with a leftover `review` value.
    let zbytek = "---\nid: 01JB4E0000000000000000R171\ntype: page\ntitle: Zbytek\nreview: unreviewed\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-02T08:00:00+02:00\n---\nText.\n";
    write_raw(&root, "Pages/Zbytek.md", zbytek.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let retype = |t: &str| t.replacen("\ntype: page\n", "\ntype: quick-note\n", 1);
    // Off: Page → Quick Note writes no `review` key, and removes one it had.
    let (_, r) = ok!(run_job(&core, type_move(&[CLANEK], "quick-note", vec![], false)), "Článek › Quick Note (review off)");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(read_text(&root, "Quick Notes/Článek.md").map(|t| masked(&t)), Some(masked(&retype(&fx(CLANEK)))), "no `review` key while Quick Note's review is off");
    let (_, r) = ok!(run_job(&core, type_move(&["Pages/Zbytek.md"], "quick-note", vec![], false)), "Zbytek › Quick Note (review off)");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(read_text(&root, "Quick Notes/Zbytek.md").map(|t| masked(&t)), Some(masked(&retype(&without_review(zbytek)))), "the leftover `review` entry goes in the same write as the type");
    // Quick Note → Page removes the entry whatever the switch says.
    let k = "---\nid: 01JB4E0000000000000000R172\ntype: quick-note\ntitle: Ke stránce\nreview: unreviewed\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-02T08:00:00+02:00\n---\nText.\n";
    write_raw(&root, "Quick Notes/Ke stránce.md", k.as_bytes());
    core.notify_changed(&[tegg_format::nfc("Quick Notes/Ke stránce.md")]);
    let _ = core.wait_idle(Duration::from_secs(10));
    let (_, r) = ok!(run_job(&core, type_move(&["Quick Notes/Ke stránce.md"], "page", vec![], false)), "Ke stránce › Page");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(read_text(&root, "Pages/Ke stránce.md").map(|t| masked(&t)), Some(masked(&without_review(k).replacen("\ntype: quick-note\n", "\ntype: page\n", 1))), "Quick Note › Page: the entry goes");
    drop(core);
    // On: Page → Quick Note gets `review: unreviewed`.
    let sb2 = sandbox();
    let root2 = moves_vault(&sb2);
    write_raw(&root2, QN_YML, review_word(&qn, "true").as_bytes());
    let core = ok!(open_core(&root2, &sb2.dirs, false), "open (on)");
    let (_, r) = ok!(run_job(&core, type_move(&[CLANEK], "quick-note", vec![], false)), "Článek › Quick Note (review on)");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(read_text(&root2, "Quick Notes/Článek.md").map(|t| masked(&t)), Some(masked(&last_entry(&retype(&fx(CLANEK)), "review: unreviewed"))), "with it on, `review: unreviewed` (a Page had no workflow)");
}

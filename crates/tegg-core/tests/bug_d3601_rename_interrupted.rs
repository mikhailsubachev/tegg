//! QA review of D-3601 (qa/reviews/phone-rename-build.md), L4: what an interrupted note rename leaves behind.
//! - M2: the vault closed while the page's worker still had files to transform (a vault switch): the rename ended as if
//!   it were done, its journal went, and the files left kept links to a note that was gone. Now the journal stays and the
//!   next open offers Finish and Undo (FR-LNK-03 AC-17, D-387).
//! - M3: an undo or a redo of a rename that a crash interrupted could not be resolved on the phone.
mod common;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use common::{repo_root, sandbox, wait_until, write_raw, Sandbox};
use tegg_core::{AppDirs, Core, CoreEvent, CoreOptions, OpenExtras};
use tegg_jobs::{JobOp, JobPoint, Phase, ResolveChoice, Transformer};

const NOTE: &str = "Pages/Výlet.md";
const NEW: &str = "Pages/Říp.md";
const LINKS: [&str; 3] = ["Pages/Alfa.md", "Pages/Beta.md", "Pages/Gama.md"];

fn vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Trezor");
    std::fs::create_dir_all(root.join("Pages")).expect("setup");
    write_raw(&root, ".tegg/vault.yml", &std::fs::read(repo_root().join("tests/fixtures/vaults/new-empty/.tegg/vault.yml")).expect("setup"));
    write_raw(&root, NOTE, "---\nid: 01JAND3601000000000000000A\ntype: page\ntitle: Výlet\n---\nPlán.\n".as_bytes());
    for (i, p) in LINKS.iter().enumerate() {
        write_raw(&root, p, format!("---\nid: 01JAND3601000000000000000{}\ntype: page\ntitle: {}\n---\nViz [[Výlet]].\n", i + 1, &p[6..p.len() - 3]).as_bytes());
    }
    root
}
fn text(root: &Path, p: &str) -> String {
    std::fs::read_to_string(root.join(p)).unwrap_or_default()
}
fn node() -> tegg_jobs::testing::NodeTransformer {
    tegg_jobs::testing::NodeTransformer::from_repo(&repo_root()).expect("NodeTransformer (npm run build --prefix packages/doc)")
}
/// The phone's core of a vault with built-in sync.
fn phone(root: &Path, dirs: &AppDirs) -> Core {
    let core = Core::open_ext(root, dirs, CoreOptions { watch: false, sync: None }, OpenExtras { bulk_jobs: false }).expect("open");
    assert!(core.wait_idle(Duration::from_secs(120)), "the index becomes idle");
    core.jobs().allow_note_rename();
    core
}
fn journals(sb: &Sandbox) -> usize {
    let Ok(d) = std::fs::read_dir(sb.dirs.root.join("jobs")) else { return 0 };
    d.flatten().filter_map(|k| std::fs::read_dir(k.path()).ok()).flat_map(|f| f.flatten()).filter(|f| f.path().extension().is_some_and(|x| x == "json")).count()
}
fn linking(root: &Path, stem: &str) -> usize {
    LINKS.iter().filter(|p| text(root, p).contains(&format!("[[{stem}]]"))).count()
}

#[test]
fn bug_d3601_fr_lnk_03_a_vault_closed_during_a_rename_offers_to_finish_it() {
    for choice in [ResolveChoice::Finish, ResolveChoice::Undo] {
        let sb = sandbox();
        let root = vault(&sb);
        let core = phone(&root, &sb.dirs);
        let events = core.events();
        core.jobs().set_ui_ready();
        core.jobs().start_note_rename(NOTE, "Říp", "Výlet").expect("start");
        // The page's worker answers for the note and the first linking note; then the vault is closed.
        let t = node();
        let mut answered = 0;
        while answered < 2 {
            let e = events.recv_timeout(Duration::from_secs(30)).expect("a job:transform");
            if let CoreEvent::JobTransform { request, source, text, ops, .. } = e {
                core.jobs().transform_result(request, t.transform(&source, text.as_bytes(), &ops));
                answered += 1;
            }
        }
        assert!(wait_until(Duration::from_secs(10), || linking(&root, "Říp") == 1).is_some(), "setup: one link is updated");
        drop(core);
        // An unanswered transform times out after 10 s; the old engine then dropped the journal as if all were done.
        // fixed-wait: the journal must outlive the closed vault's job
        assert!(wait_until(Duration::from_secs(25), || journals(&sb) == 0).is_none(), "{choice:?}: the interrupted rename's journal stays");
        assert_eq!(linking(&root, "Výlet"), 2, "{choice:?}: two links are left");

        let core = phone(&root, &sb.dirs);
        core.jobs().set_transformer(Arc::new(node()));
        let i = core.jobs().interrupted();
        assert_eq!(i.iter().map(|x| (x.from.as_str(), x.to.as_str(), x.done, x.total)).collect::<Vec<_>>(), vec![(NOTE, NEW, 2, 4)], "{choice:?}: offered at the next open");
        core.jobs().resolve_interrupted(i[0].job, choice).expect("resolve");
        let (there, gone, stem) = if choice == ResolveChoice::Finish { (NEW, NOTE, "Říp") } else { (NOTE, NEW, "Výlet") };
        assert!(root.join(there).exists() && !root.join(gone).exists(), "{choice:?}: the note is at {there}");
        assert_eq!(linking(&root, stem), 3, "{choice:?}: every link names it");
    }
}

#[test]
fn bug_d3601_fr_lnk_03_an_interrupted_undo_is_resolved_on_the_phone() {
    for choice in [ResolveChoice::Finish, ResolveChoice::Undo] {
        let sb = sandbox();
        let root = vault(&sb);
        let core = phone(&root, &sb.dirs);
        core.jobs().set_transformer(Arc::new(node()));
        let job = core.jobs().start_note_rename(NOTE, "Říp", "Výlet").expect("start");
        assert_eq!(core.jobs().wait(job, Duration::from_secs(60)).map(|r| r.phase), Some(Phase::Done), "setup: renamed");
        let reached = Arc::new(AtomicBool::new(false));
        let r = reached.clone();
        core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
            if matches!(p, JobPoint::AfterRead { path } if path == LINKS[1]) {
                r.store(true, Ordering::SeqCst);
                panic!("simulated SIGKILL in the undo");
            }
        })));
        core.jobs().start(JobOp::Undo { job }).expect("undo");
        assert!(wait_until(Duration::from_secs(30), || reached.load(Ordering::SeqCst)).is_some(), "setup: the undo was reached");
        drop(core);

        let core = phone(&root, &sb.dirs);
        core.jobs().set_transformer(Arc::new(node()));
        let i = core.jobs().interrupted();
        assert_eq!(i.iter().map(|x| x.kind.as_str()).collect::<Vec<_>>(), vec!["undo"], "one interrupted undo");
        let r = core.jobs().resolve_interrupted(i[0].job, choice);
        assert!(r.is_ok(), "{choice:?}: resolved on the phone: {r:?}");
        let (there, stem) = if choice == ResolveChoice::Finish { (NOTE, "Výlet") } else { (NEW, "Říp") };
        assert!(root.join(there).exists(), "{choice:?}: the note is at {there}");
        assert_eq!(linking(&root, stem), 3, "{choice:?}: every link names it");
    }
}

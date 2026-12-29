//! Regression test for the owner's report on 0.23.3 (2026-12-29: "group by Linked to does not work for images"): an image
//! embedded in a project was in `No Projekt`, because only an item's own links made a lane (D-3453) and an Image or PDF
//! object rarely has any. D-3604: an Image or PDF item is also in the lane of each object that embeds it or links to it.
//! FR-QRY-05 AC-86. The TS twin's part is app/test/regress/bug_v0233_fr_qry_05_images_by_linked_type.test.ts.

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, Sandbox};
use tegg_core::queries_q::{QueryEnv, QuerySource};
use tegg_core::{Core, CoreOptions};

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}
fn write(root: &Path, rel: &str, text: &str) {
    let p = root.join(rel);
    std::fs::create_dir_all(p.parent().expect("setup: parent")).expect("setup: create parent");
    std::fs::write(p, text).expect("setup: write");
}
/// A media object (`Images/<name>.md` or `PDFs/<name>.md`) and its file.
fn media(root: &Path, ty: &str, name: &str, body: &str) {
    let (folder, ext) = if ty == "pdf" { ("PDFs", "pdf") } else { ("Images", "png") };
    write(root, &format!("_attachments/{name}.{ext}"), "x");
    write(root, &format!("{folder}/{name}.md"), &format!("---\ntype: {ty}\ntitle: {name}\nfile: \"[[{name}.{ext}]]\"\n---\n{body}"));
}
fn append(root: &Path, rel: &str, body: &str) {
    let old = std::fs::read_to_string(root.join(rel)).expect("setup: read");
    write(root, rel, &format!("{old}\n{body}\n"));
}
fn vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Obrázky");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("linked-grouping"), &root);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"));
    std::fs::remove_file(root.join("README.md")).expect("setup: README");
    for (n, body) in [("dům", ""), ("mapa", ""), ("obojí", "[[Cesta]]\n"), ("vlastní", "[[Cesta]]\n"), ("úkolová", ""), ("šablonová", ""), ("volná", "")] {
        media(&root, "image", n, body);
    }
    media(&root, "pdf", "smlouva", "");
    // Standard image embed twice and a wikilink embed; a link to the Image object itself; the PDF.
    append(&root, "Projekty/Apartmán.md", "![dům](../_attachments/dům.png)\n\n![dům](../_attachments/dům.png)\n\n![[mapa.png]]\n\n![[smlouva.pdf]]");
    append(&root, "Projekty/Cesta.md", "[[Images/mapa]] ![[obojí.png]]");
    append(&root, "Tasks/Objednat čaj.md", "![[úkolová.png]]");
    append(&root, "_templates/Projekt/Projekt.md", "![[šablonová.png]]");
    write(&root, ".tegg/queries/Média.yml", "title: Média\ntypes: [image, pdf]\nsort: [{ by: title, order: asc }]\ngroup_by: { linked: projekt }\nview: list\n");
    write(&root, ".tegg/queries/Projekty.yml", "title: Projekty\ntypes: [projekt]\nsort: [{ by: title, order: asc }]\ngroup_by: { linked: zpráva }\nview: list\n");
    write(&root, ".tegg/queries/Vše.yml", "title: Vše\nsort: [{ by: title, order: asc }]\ngroup_by: { linked: projekt }\nview: list\n");
    root
}
fn open(root: &Path, sb: &Sandbox) -> Core {
    let core = Core::open(root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("setup: open");
    let _ = core.wait_idle(Duration::from_secs(60));
    core
}
fn lanes(core: &Core, query: &str) -> Vec<(String, Vec<String>)> {
    let env = QueryEnv { today: NaiveDate::from_ymd_opt(2026, 12, 21).expect("date"), tz: "Europe/Prague".parse().expect("zone"), week_start: Weekday::Mon, locale: "cs".into() };
    let r = core.query_run(QuerySource::Saved(query.into()), None, &env);
    let g = r.group.as_ref().expect("the run is grouped");
    assert!(g.lanes.iter().all(|l| !l.drop_target), "no lane takes drops (D-3455)");
    g.lanes.iter().map(|l| (l.id.clone(), l.cards.iter().map(|c| r.rows[c.row].title.clone()).collect())).collect()
}
fn want(v: &[(&str, &[&str])]) -> Vec<(String, Vec<String>)> {
    v.iter().map(|(id, t)| (id.to_string(), t.iter().map(|x| x.to_string()).collect())).collect()
}

#[test]
fn bug_v0233_fr_qry_05_ac86_images_and_pdfs_by_the_notes_that_use_them() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb);
    assert_eq!(
        lanes(&core, "Média"),
        want(&[
            ("linked:Projekty/Apartmán.md", &["dům", "mapa", "smlouva"]),
            ("linked:Projekty/Cesta.md", &["mapa", "obojí", "vlastní"]),
            ("none", &["šablonová", "úkolová", "volná"]),
        ]),
        "each image and PDF is once in the lane of every project that uses it or that it links to; one used only by a task or a template is in No Projekt"
    );

    // All types: images by the notes that use them, the others by their own links only.
    let all = lanes(&core, "Vše");
    let lane = |id: &str| all.iter().find(|(l, _)| l == id).map(|(_, t)| t.clone()).unwrap_or_default();
    let apartman = lane("linked:Projekty/Apartmán.md");
    assert!(["dům", "smlouva", "Porada", "Čajovna"].iter().all(|t| apartman.contains(&t.to_string())), "Apartmán: media and notes: {apartman:?}");
    assert!(lane("none").contains(&"Apartmán".to_string()), "Apartmán, which Čajovna links to, is in No Projekt");

    // Live: the embed is removed from Apartmán, and added to Zahrada, which had no lane.
    let a = std::fs::read_to_string(root.join("Projekty/Apartmán.md")).expect("read");
    write(&root, "Projekty/Apartmán.md", &a.replace("![dům](../_attachments/dům.png)", ""));
    append(&root, "Projekty/Zahrada.md", "![dům](../_attachments/dům.png)");
    core.notify_changed(&["Projekty/Apartmán.md".to_string(), "Projekty/Zahrada.md".to_string()]);
    let _ = core.wait_idle(Duration::from_secs(30));
    let ls = lanes(&core, "Média");
    assert_eq!(ls[0], want(&[("linked:Projekty/Apartmán.md", &["mapa", "smlouva"])])[0], "dům left Apartmán");
    assert!(ls.contains(&want(&[("linked:Projekty/Zahrada.md", &["dům"])])[0]), "dům is in Zahrada: {ls:?}");
}

#[test]
fn bug_v0233_fr_qry_05_ac86_other_types_group_by_their_own_links_only() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb);
    // Nabídka and Faktura link to projects; no project links to a Zpráva.
    assert_eq!(lanes(&core, "Projekty"), want(&[("none", &["Apartmán", "Cesta", "Čajovna", "Zahrada"])]), "a project isn't in the lane of a message that links to it (D-3453)");
}

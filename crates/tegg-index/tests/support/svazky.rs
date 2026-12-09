//! The Svazky generator of the views-graph overlay (tests/fixtures/vaults/views-graph/README.md "The Svazky generator"),
//! the Rust twin of `tests/fixtures/vaults/views-graph/make-svazky.mjs` (docs/contracts/v1-views.md §59.1): N books
//! `Books/Svazek NNN.md`, the same bytes. Setup code: no assertions about the criteria here.
#![allow(dead_code)]

use std::path::Path;

/// `001`…`999` with 3 digits, `1000`… with 4.
pub fn svazek_no(n: usize) -> String {
    if n <= 999 {
        format!("{n:03}")
    } else {
        n.to_string()
    }
}
fn id_of(n: usize) -> String {
    if n <= 999 {
        format!("01JB5V00000000000000001{n:03}")
    } else {
        format!("01JB5V00000000000000002{:03}", n % 1000)
    }
}
fn body(n: usize) -> String {
    match n {
        1 => (2..=41).map(|k| format!("[[Svazek {}]]", svazek_no(k))).collect::<Vec<_>>().join(" "),
        2..=41 => format!("[[Svazek {}]]", svazek_no(n + 40)),
        42..=81 => "Konec.".into(),
        82..=150 => "[[Svazek 001]]".into(),
        _ => "Bez odkazů.".into(),
    }
}
/// `Books/Svazek NNN.md`.
pub fn svazek(n: usize) -> String {
    format!("Books/Svazek {}.md", svazek_no(n))
}
/// (vault path, text) of Svazek 1…n, in order.
pub fn svazky_files(n: usize) -> Vec<(String, String)> {
    (1..=n)
        .map(|k| {
            let t = format!("Svazek {}", svazek_no(k));
            (
                svazek(k),
                format!("---\nid: {}\ntype: book\ntitle: {t}\nstatus: To read\ntags: [svazek]\ncreated: 2026-11-01T09:00:00+01:00\nmodified: 2026-11-01T09:00:00+01:00\n---\n{}\n", id_of(k), body(k)),
            )
        })
        .collect()
}
/// Writes Svazek 1…n into `vault` (a temporary copy).
pub fn make_svazky(vault: &Path, n: usize) {
    for (rel, text) in svazky_files(n) {
        let p = vault.join(&rel);
        if let Some(d) = p.parent() {
            std::fs::create_dir_all(d).expect("setup: Books");
        }
        std::fs::write(&p, text.as_bytes()).expect("setup: svazek");
    }
}

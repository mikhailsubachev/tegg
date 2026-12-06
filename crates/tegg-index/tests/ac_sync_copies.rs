//! Slice AND-4, L4 (every platform, the Mac host included): docs/acceptance/android-sync.md FR-SYN-04 AC-17 "Every
//! pair the engine makes is listed" (AP-2214, AP-2231; T2), the pattern part, through docs/contracts/android-sync.md
//! §7.3: `copy_bases` gains `^(.+?) \(conflict \d{4}-\d{2}-\d{2} \d{2}-\d{2}\)(?: \(\d+\))?$`, so a file named
//! `<stem> (conflict <YYYY-MM-DD HH-mm>).md` with ≥ 90 % equal lines and no shared `id` is a possible copy of
//! `<stem>.md` (FR-SYN-04 AC-2's hint list gains Tegg's own pattern). Written from the ACs and the contract only (D-61).

use tegg_index::{ConflictKind, Index};
use tegg_vault::FileVersion;

fn version(bytes: &[u8]) -> FileVersion {
    let mut hash = [0u8; 32];
    for (i, b) in bytes.iter().enumerate() {
        hash[i % 32] ^= *b;
    }
    FileVersion { mtime_ns: 1_790_000_000_000_000_000, size: bytes.len() as u64, hash }
}

/// A note with its own `id` and 20 body lines; `changed` lines differ.
fn note(id: &str, title: &str, changed: &[usize]) -> String {
    let mut s = format!("---\nid: {id}\ntype: page\ntitle: {title}\n---\n");
    for i in 0..20 {
        if changed.contains(&i) {
            s.push_str(&format!("Řádek {i} změněný na telefonu.\n"));
        } else {
            s.push_str(&format!("Řádek {i} poznámky {title}.\n"));
        }
    }
    s
}

#[test]
fn fr_syn_04_ac17_tegg_conflict_copies_are_possible_copies() {
    let dir = match tempfile::tempdir() {
        Ok(d) => d,
        Err(e) => panic!("setup: tempdir: {e}"),
    };
    let mut idx = match Index::open(&dir.path().join("index.sqlite")) {
        Ok(i) => i,
        Err(e) => panic!("setup: Index::open: {e:?}"),
    };
    let up = |idx: &mut Index, path: &str, text: &str| {
        let r = idx.upsert(path, text.as_bytes(), &version(text.as_bytes()));
        assert!(r.is_ok(), "upsert {path}: {:?}", r.err());
    };
    // Tegg's copies: own ids, 1 of 25 lines different (≥ 90 % equal).
    up(&mut idx, "Pages/Výlet.md", &note("01JB0S4000000000000000A001", "Výlet", &[]));
    up(&mut idx, "Pages/Výlet (conflict 2026-10-14 12-00).md", &note("01JB0S4000000000000000A002", "Výlet", &[4]));
    up(&mut idx, "Pages/Výlet (conflict 2026-10-14 12-00) (2).md", &note("01JB0S4000000000000000A003", "Výlet", &[9]));
    up(&mut idx, "Pages/Čtení.md", &note("01JB0S4000000000000000A004", "Čtení", &[]));
    up(&mut idx, "Pages/Čtení (conflict 2026-12-31 23-59).md", &note("01JB0S4000000000000000A005", "Čtení", &[0]));
    // Not Tegg's pattern, or too different: not listed.
    up(&mut idx, "Pages/Řeka.md", &note("01JB0S4000000000000000A006", "Řeka", &[]));
    up(&mut idx, "Pages/Řeka (conflict 2026-10-14 12-00).md", &note("01JB0S4000000000000000A007", "Řeka", &[0, 2, 4, 6, 8, 10, 12, 14]));
    up(&mut idx, "Pages/Most.md", &note("01JB0S4000000000000000A008", "Most", &[]));
    up(&mut idx, "Pages/Most (conflict 2026-10-14).md", &note("01JB0S4000000000000000A009", "Most", &[3]));
    up(&mut idx, "Pages/Most (konflikt 2026-10-14 12-00).md", &note("01JB0S4000000000000000A010", "Most", &[3]));

    let rows = idx.conflicts();
    let mut got: Vec<(String, Vec<String>)> = rows
        .iter()
        .filter(|c| c.kind == ConflictKind::PossibleCopy)
        .map(|c| {
            let mut o = c.others.clone();
            o.sort();
            (c.primary.clone(), o)
        })
        .collect();
    got.sort();
    assert_eq!(
        got,
        vec![
            ("Pages/Výlet.md".to_string(), vec!["Pages/Výlet (conflict 2026-10-14 12-00) (2).md".to_string(), "Pages/Výlet (conflict 2026-10-14 12-00).md".to_string()]),
            ("Pages/Čtení.md".to_string(), vec!["Pages/Čtení (conflict 2026-12-31 23-59).md".to_string()]),
        ],
        "Tegg's `(conflict <stamp>)` copies with ≥ 90 % equal lines are possible copies of <stem>.md; other rows: {rows:?}"
    );
    let stray: Vec<_> = rows.iter().filter(|c| c.primary.contains("Řeka") || c.primary.contains("Most") || c.others.iter().any(|o| o.contains("Řeka") || o.contains("Most"))).collect();
    assert!(stray.is_empty(), "under 90 % equal lines, or not the pattern (no time, another word): not listed: {stray:?}");
}

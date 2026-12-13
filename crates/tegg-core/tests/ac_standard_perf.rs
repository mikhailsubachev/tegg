//! Slice SM-1, nightly: docs/acceptance/standard-markdown.md FR-FMT-14 AC-15: the 5,000-note reference vault written in the
//! new forms meets today's targets (NFR-PERF-02 the full index, NFR-PERF-04 search, and the core's part of opening a note,
//! NFR-PERF-01; D-59). gen-vault writes the old forms, so this file converts a private copy: wikilinks and embeds in the
//! bodies become `./` and `../` links and images, percent-encoded. The app's own open time is measured by the app perf
//! steps, not here. The test is in the module `nfr_perf_standard`, so the push step's `--skip nfr_perf_` leaves it out; it
//! belongs in the nightly step `core-perf-ac`. Written from the AC and the contract only (D-61).

mod common;

mod nfr_perf_standard {
    use std::collections::HashMap;
    use std::path::Path;
    use std::time::{Duration, Instant, SystemTime};

    use crate::common::{indexable_notes, p95, reference_vault, reference_vault_copy, sandbox, target, Sandbox};
    use tegg_core::{Core, CoreOptions, SearchQuery};

    fn encode(path: &str) -> String {
        path.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~/".contains(&b) { char::from(b).to_string() } else { format!("%{b:02X}") }).collect()
    }

    /// `[[name]]`, `[[name|text]]`, `[[name#heading]]` and `![[file]]` of a body as standard links and images. A name two
    /// notes share, or none has, stays a wikilink.
    fn convert(body: &str, folder: &str, notes: &HashMap<String, Option<String>>) -> (String, usize) {
        let (mut out, mut rest, mut n) = (String::with_capacity(body.len()), body, 0);
        while let Some(i) = rest.find("[[") {
            let Some(len) = rest[i..].find("]]") else { break };
            let inner = &rest[i + 2..i + len];
            let embed = rest[..i].ends_with('!');
            let (target, alias) = inner.split_once('|').unwrap_or((inner, ""));
            let (name, heading) = target.split_once('#').unwrap_or((target, ""));
            let path = if embed && name.ends_with(".png") { Some(format!("_attachments/{name}")) } else { notes.get(name).cloned().flatten() };
            out.push_str(&rest[..i]);
            match path {
                Some(p) => {
                    let (dir, file) = p.rsplit_once('/').unwrap_or(("", &p));
                    let url = if dir == folder { format!("./{file}") } else { format!("{}{p}", if folder.is_empty() { "./".into() } else { "../".repeat(folder.split('/').count()) }) };
                    let text = if alias.is_empty() { name } else { alias };
                    out.push_str(&format!("[{text}]({}{})", encode(&url), if heading.is_empty() { String::new() } else { format!("#{}", encode(heading)) }));
                    n += 1;
                }
                None => out.push_str(&rest[i..i + len + 2]),
            }
            rest = &rest[i + len + 2..];
        }
        out.push_str(rest);
        (out, n)
    }

    fn convert_vault(root: &Path) -> usize {
        let paths = indexable_notes(root);
        let mut names: HashMap<String, Option<String>> = HashMap::new();
        for p in &paths {
            let stem = p.rsplit('/').next().unwrap_or(p).trim_end_matches(".md").to_string();
            names.entry(stem).and_modify(|v| *v = None).or_insert_with(|| Some(p.clone()));
        }
        let mut links = 0;
        for p in &paths {
            let text = std::fs::read_to_string(root.join(p)).expect("setup: read a note");
            let body = text.strip_prefix("---\n").and_then(|t| t.find("\n---\n")).map_or(0, |i| i + 9);
            let folder = p.rsplit_once('/').map_or("", |(d, _)| d);
            let (new, n) = convert(&text[body..], folder, &names);
            if n > 0 {
                std::fs::write(root.join(p), format!("{}{new}", &text[..body])).expect("setup: write a note");
            }
            links += n;
        }
        links
    }

    /// gen-vault's Daily Notes have no `date`, so they are no day's notes and `[[2026-01-01]]` leads nowhere, while a link
    /// by path finds the file. Both copies get the date a real Daily Note has.
    fn date_days(root: &Path) {
        for p in indexable_notes(root).iter().filter(|p| p.starts_with("Daily/")) {
            let day = p.trim_start_matches("Daily/").trim_end_matches(".md");
            let text = std::fs::read_to_string(root.join(p)).expect("setup: read a Daily Note");
            let rest = text.strip_prefix("---\n").expect("setup: a Daily Note has a header");
            assert!(!rest.contains("\ndate:"), "setup: {p} has no date yet");
            std::fs::write(root.join(p), format!("---\ndate: {day}\n{rest}")).expect("setup: write a Daily Note");
        }
    }

    fn media(root: &Path) {
        let (from, to) = (reference_vault().join("_attachments"), root.join("_attachments"));
        std::fs::create_dir_all(&to).expect("setup: _attachments");
        for e in std::fs::read_dir(from).expect("setup: _attachments of the reference vault") {
            let e = e.expect("setup: entry");
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy an image");
        }
    }

    fn timed_open(root: &Path, sb: &Sandbox) -> (Core, Duration) {
        let t0 = Instant::now();
        let core = Core::open(root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("setup: Core::open");
        assert!(core.wait_idle(Duration::from_secs(1200)), "indexing ends");
        (core, t0.elapsed())
    }

    #[test]
    fn fr_fmt_14_ac15_new_forms_meet_speed_targets() {
        let (sa, sb) = (sandbox(), sandbox());
        let (old_root, new_root) = (reference_vault_copy(&sa), reference_vault_copy(&sb));
        media(&old_root);
        media(&new_root);
        date_days(&old_root);
        date_days(&new_root);
        let links = convert_vault(&new_root);
        if links < 10_000 {
            panic!("setup: only {links} links converted");
        }
        let (old, t_old) = timed_open(&old_root, &sa);
        let (new, t_new) = timed_open(&new_root, &sb);
        println!("FR-FMT-14 AC-15: {links} links; full index {t_old:?} with the old forms, {t_new:?} with the new");

        // The work is really done: the same links are found in both vaults.
        let paths: Vec<String> = indexable_notes(&new_root);
        let sample: Vec<&String> = paths.iter().filter(|p| p.starts_with("Images/")).step_by(40).chain(paths.iter().step_by(50)).collect();
        let differ: Vec<&String> = sample.iter().filter(|p| new.backlinks(p) != old.backlinks(p)).copied().collect();
        assert!(differ.is_empty(), "{} of {} sampled objects have other backlinks than with the old forms, first {:?}", differ.len(), sample.len(), differ.first());

        let full = target(Duration::from_secs(30), 0.6);
        assert!(t_new < full, "NFR-PERF-02: the full index takes {t_new:?}, the target is {full:?}");

        let mut opens: Vec<Duration> = Vec::new();
        for p in paths.iter().step_by(25) {
            let t0 = Instant::now();
            let read = new.read_note(p, SystemTime::now());
            let panel = new.backlinks_panel(p);
            opens.push(t0.elapsed());
            assert!(read.is_ok(), "{p} is read");
            std::hint::black_box(panel);
        }
        let mut searches: Vec<Duration> = Vec::new();
        for _ in 0..20 {
            for q in ["řeka", "projekt", "attachments", "2026"] {
                let t0 = Instant::now();
                let r = new.search(&SearchQuery::text(q, chrono_tz::Europe::Prague));
                searches.push(t0.elapsed());
                assert!(r.is_ok(), "{q} is searched");
            }
        }
        let (open, search) = (p95(&mut opens), p95(&mut searches));
        println!("FR-FMT-14 AC-15: p95 read and backlinks {open:?}, search {search:?}");
        let limit = target(Duration::from_millis(100), 0.75);
        assert!(open < limit, "opening a note (the core's part): p95 {open:?}, the target is {limit:?}");
        let limit = target(Duration::from_millis(200), 0.75);
        assert!(search < limit, "NFR-PERF-04: search p95 {search:?}, the target is {limit:?}");
    }
}

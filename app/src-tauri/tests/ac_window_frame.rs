//! docs/acceptance/app-shell.md FR-UX-02 AC-27, AC-28, AC-30 (L4): storing, reading and placing the main window's frame,
//! through docs/contracts/ms3-shell.md §12.7 (`tegg_app_lib::winframe`). Expected frames are worked out by hand from the
//! contract. The L6 halves are in app/e2e/window_frame.ac.test.ts. Written from the ACs and the contract only (D-61).

use std::fs;
use std::ops::Deref;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tegg_app_lib::winframe::{load, place, save, Display, Frame, FILE};

// ---------------------------------------------------------------- helpers

struct Tmp(PathBuf);
impl Deref for Tmp {
    type Target = Path;
    fn deref(&self) -> &Path {
        &self.0
    }
}
impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
/// A temporary Application Support root (with diacritics and a space, like a real path may have).
fn root(tag: &str) -> Tmp {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
    let p = std::env::temp_dir().join(format!("tegg-okno-{tag}-{}-{nanos} Příliš žluťoučký", std::process::id()));
    fs::create_dir_all(&p).unwrap();
    Tmp(p)
}
fn names(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    v.sort();
    v
}
const fn f(x: f64, y: f64, width: f64, height: f64) -> Frame {
    Frame { x, y, width, height }
}

/// The main display, 1440 × 900: menu bar 25, Dock 70 (the work area ends at y 830).
const MAIN: Display = Display { bounds: f(0.0, 0.0, 1440.0, 900.0), work: f(0.0, 25.0, 1440.0, 805.0) };
/// 1920 × 1080, right of the main display (x 1440…3360, work y 25…1080).
const RIGHT: Display = Display { bounds: f(1440.0, 0.0, 1920.0, 1080.0), work: f(1440.0, 25.0, 1920.0, 1055.0) };
/// 1920 × 1080, left of the main display and higher (x -1920…0, y -180…900, work from y -155).
const LEFT: Display = Display { bounds: f(-1920.0, -180.0, 1920.0, 1080.0), work: f(-1920.0, -155.0, 1920.0, 1055.0) };
/// A smaller main display, 1280 × 800 (the work area ends at y 730).
const SMALL: Display = Display { bounds: f(0.0, 0.0, 1280.0, 800.0), work: f(0.0, 25.0, 1280.0, 705.0) };
/// Smaller than the minimum window both ways.
const TINY: Display = Display { bounds: f(0.0, 0.0, 640.0, 480.0), work: f(0.0, 25.0, 640.0, 455.0) };

/// (what, saved, displays, expected)
type Case<'a> = (&'a str, Frame, &'a [Display], Frame);
/// Every case, and the placed frame placed once more: it must stay (AC-27: no drift over relaunches).
fn check(cases: &[Case]) {
    let mut wrong = Vec::new();
    for (what, saved, displays, want) in cases {
        let got = place(*saved, displays);
        if got != *want {
            wrong.push(format!("{what}: got {got:?}, want {want:?}"));
        }
        let again = place(*want, displays);
        if again != *want {
            wrong.push(format!("{what}, placed again: got {again:?}, want {want:?}"));
        }
    }
    assert!(wrong.is_empty(), "{} wrong:\n{}", wrong.len(), wrong.join("\n"));
}

// ---------------------------------------------------------------- AC-27: reading

#[test]
fn fr_ux_02_ac27_a_stored_frame_is_read_back_exactly() {
    let dir = root("ac27-read");
    for want in [f(90.0, 70.0, 1000.0, 700.0), f(-1800.5, -100.25, 1200.5, 800.75)] {
        assert!(save(&dir, &want).is_ok(), "stored");
        assert_eq!(load(&dir), Some(want));
    }
    // The file's form, written by hand.
    fs::write(dir.join(FILE), r#"{"x":-20,"y":40.5,"width":900,"height":600}"#).unwrap();
    assert_eq!(load(&dir), Some(f(-20.0, 40.5, 900.0, 600.0)));
}

#[test]
fn fr_ux_02_ac27_missing_broken_or_impossible_values_read_as_no_frame() {
    let good = r#"{"x":10,"y":40,"width":900,"height":600}"#;
    let dir = root("ac27-none");
    assert_eq!(load(&dir), None, "no file");
    assert_eq!(load(&dir.join("není")), None, "no folder");
    fs::write(dir.join(FILE), good).unwrap();
    assert_eq!(load(&dir), Some(f(10.0, 40.0, 900.0, 600.0)), "the good file these are made from");
    let bad: [(&str, &[u8]); 14] = [
        ("empty", b""),
        ("cut off", br#"{"x":10,"y":40,"wid"#),
        ("not JSON", "Příliš žluťoučký kůň".as_bytes()),
        ("not UTF-8", &[0xff, 0xfe, 0x00, 0x7b]),
        ("another shape", br#"{"frame":[10,40,900,600]}"#),
        ("height missing", br#"{"x":10,"y":40,"width":900}"#),
        ("a text", br#"{"x":"10","y":40,"width":900,"height":600}"#),
        ("null", br#"{"x":10,"y":null,"width":900,"height":600}"#),
        ("x not finite", br#"{"x":1e999,"y":40,"width":900,"height":600}"#),
        ("width not finite", br#"{"x":10,"y":40,"width":1e999,"height":600}"#),
        ("width 0", br#"{"x":10,"y":40,"width":0,"height":600}"#),
        ("height 0", br#"{"x":10,"y":40,"width":900,"height":0}"#),
        ("width negative", br#"{"x":10,"y":40,"width":-900,"height":600}"#),
        ("height negative", br#"{"x":10,"y":40,"width":900,"height":-600}"#),
    ];
    for (what, bytes) in bad {
        fs::write(dir.join(FILE), bytes).unwrap();
        assert_eq!(load(&dir), None, "{what}");
    }
    fs::remove_file(dir.join(FILE)).unwrap();
    fs::create_dir(dir.join(FILE)).unwrap();
    assert_eq!(load(&dir), None, "a folder of that name");
}

// ---------------------------------------------------------------- AC-28: placing

#[test]
fn fr_ux_02_ac28_a_wholly_on_the_displays_is_used_exactly() {
    check(&[
        ("on the main display", f(90.0, 70.0, 1000.0, 700.0), &[MAIN], f(90.0, 70.0, 1000.0, 700.0)),
        ("under the menu bar and the Dock", f(100.0, 0.0, 1000.0, 900.0), &[MAIN], f(100.0, 0.0, 1000.0, 900.0)),
        // Wider than either display, so only (a) keeps it.
        ("across two displays", f(200.0, 50.0, 2400.0, 800.0), &[MAIN, RIGHT], f(200.0, 50.0, 2400.0, 800.0)),
        ("negative coordinates", f(-1800.0, -100.0, 1200.0, 800.0), &[MAIN, LEFT], f(-1800.0, -100.0, 1200.0, 800.0)),
        // Its left part hangs below the shorter main display: not wholly on them, wider than each, most of it on RIGHT
        // (1160 × 900 against 1240 × 800).
        ("across two, over a gap", f(200.0, 100.0, 2400.0, 900.0), &[MAIN, RIGHT], f(1440.0, 100.0, 1920.0, 900.0)),
    ]);
}

#[test]
fn fr_ux_02_ac28_b_a_reachable_title_bar_keeps_the_frame() {
    check(&[
        ("right, 100 pt left", f(1340.0, 300.0, 900.0, 600.0), &[MAIN], f(1340.0, 300.0, 900.0, 600.0)),
        ("right, 99 pt left", f(1341.0, 300.0, 900.0, 600.0), &[MAIN], f(540.0, 230.0, 900.0, 600.0)),
        ("left, 100 pt left", f(-800.0, 100.0, 900.0, 600.0), &[MAIN], f(-800.0, 100.0, 900.0, 600.0)),
        ("left, 99 pt left", f(-801.0, 100.0, 900.0, 600.0), &[MAIN], f(0.0, 100.0, 900.0, 600.0)),
        ("bottom, 20 pt above the Dock", f(200.0, 810.0, 900.0, 600.0), &[MAIN], f(200.0, 810.0, 900.0, 600.0)),
        ("bottom, 19 pt above the Dock", f(200.0, 811.0, 900.0, 600.0), &[MAIN], f(200.0, 230.0, 900.0, 600.0)),
        ("title bar behind the menu bar", f(200.0, -10.0, 900.0, 600.0), &[MAIN], f(200.0, 25.0, 900.0, 600.0)),
        ("off a second display", f(-2000.0, -100.0, 1200.0, 800.0), &[MAIN, LEFT], f(-2000.0, -100.0, 1200.0, 800.0)),
        // Too wide for MAIN, but RIGHT shows its title bar and is wide enough.
        ("the second display fits it", f(1000.0, 100.0, 1800.0, 850.0), &[MAIN, RIGHT], f(1000.0, 100.0, 1800.0, 850.0)),
    ]);
}

#[test]
fn fr_ux_02_ac28_c_a_display_that_is_gone_centres_on_the_main_one() {
    check(&[
        // x (1440 - 1000) / 2, y 25 + (805 - 705) / 2
        ("gone to the right", f(2000.0, 100.0, 1000.0, 705.0), &[MAIN], f(220.0, 75.0, 1000.0, 705.0)),
        ("gone to the left", f(-1800.0, -100.0, 1000.0, 705.0), &[MAIN], f(220.0, 75.0, 1000.0, 705.0)),
        ("only touches the edge", f(1440.0, 0.0, 1000.0, 705.0), &[MAIN], f(220.0, 75.0, 1000.0, 705.0)),
        ("another display is left", f(2000.0, 100.0, 1000.0, 705.0), &[MAIN, LEFT], f(220.0, 75.0, 1000.0, 705.0)),
        ("larger than the main display", f(3000.0, -1500.0, 1800.0, 1000.0), &[MAIN], f(0.0, 25.0, 1440.0, 805.0)),
    ]);
}

#[test]
fn fr_ux_02_ac28_d_any_other_frame_is_moved_and_made_smaller() {
    check(&[
        ("too wide", f(100.0, 100.0, 1600.0, 700.0), &[MAIN], f(0.0, 100.0, 1440.0, 700.0)),
        ("too high", f(100.0, 100.0, 1000.0, 1000.0), &[MAIN], f(100.0, 25.0, 1000.0, 805.0)),
        ("the main display is smaller now", f(300.0, 60.0, 1400.0, 900.0), &[SMALL], f(0.0, 25.0, 1280.0, 705.0)),
        ("smaller now, title bar out of reach", f(1200.0, 200.0, 900.0, 600.0), &[SMALL], f(380.0, 130.0, 900.0, 600.0)),
        // 15 pt of it show, 900 wide on LEFT and 100 wide on MAIN.
        ("most of it on the second display", f(-900.0, 885.0, 1000.0, 600.0), &[MAIN, LEFT], f(-1000.0, 300.0, 1000.0, 600.0)),
    ]);
}

#[test]
fn fr_ux_02_ac28_never_smaller_than_800_by_500() {
    check(&[
        ("both", f(100.0, 100.0, 300.0, 200.0), &[MAIN], f(100.0, 100.0, 800.0, 500.0)),
        ("only the width", f(100.0, 100.0, 300.0, 600.0), &[MAIN], f(100.0, 100.0, 800.0, 600.0)),
        ("only the height", f(100.0, 100.0, 900.0, 200.0), &[MAIN], f(100.0, 100.0, 900.0, 500.0)),
        // Raised first: 40 pt of the title bar would show.
        ("raised, then moved", f(1400.0, 500.0, 300.0, 200.0), &[MAIN], f(640.0, 330.0, 800.0, 500.0)),
        // x (1440 - 800) / 2, y 25 + (805 - 505) / 2
        ("raised, then centred", f(5000.0, 5000.0, 300.0, 505.0), &[MAIN], f(320.0, 175.0, 800.0, 505.0)),
    ]);
}

#[test]
fn fr_ux_02_ac28_no_displays_and_a_tiny_work_area() {
    check(&[
        ("no displays", f(5000.0, -3000.0, 900.0, 600.0), &[], f(5000.0, -3000.0, 900.0, 600.0)),
        ("no displays, too small", f(5000.0, -3000.0, 300.0, 200.0), &[], f(5000.0, -3000.0, 800.0, 500.0)),
        ("tiny, on it", f(100.0, 100.0, 1000.0, 700.0), &[TINY], f(0.0, 25.0, 800.0, 500.0)),
        ("tiny, raised to the minimum", f(100.0, 100.0, 300.0, 200.0), &[TINY], f(0.0, 25.0, 800.0, 500.0)),
        ("tiny, from a display that is gone", f(5000.0, 100.0, 1000.0, 700.0), &[TINY], f(0.0, 25.0, 800.0, 500.0)),
    ]);
}

// ---------------------------------------------------------------- AC-30: writing

#[test]
fn fr_ux_02_ac30_the_frame_is_one_json_file_in_the_root() {
    let dir = root("ac30-file");
    assert_eq!(save(&dir, &f(90.0, 70.5, 1000.0, 700.0)).ok(), Some(true), "the first save writes");
    assert_eq!(names(&dir), ["window-state.json"], "only this file, no temporary file left");
    let got: serde_json::Value = serde_json::from_slice(&fs::read(dir.join("window-state.json")).unwrap()).unwrap();
    assert_eq!(got, serde_json::json!({ "x": 90.0, "y": 70.5, "width": 1000.0, "height": 700.0 }));
}

#[test]
fn fr_ux_02_ac30_an_unchanged_frame_is_not_written_again() {
    let dir = root("ac30-same");
    let frame = f(90.25, 70.0, 1000.0, 700.0);
    let file = dir.join(FILE);
    assert_eq!(save(&dir, &frame).ok(), Some(true), "the first save writes");
    assert!(file.is_file(), "the first save made the file");
    // An old mtime: a write would show whatever the clock's resolution is.
    let old = UNIX_EPOCH + Duration::from_secs(1_700_000_000);
    fs::File::options().write(true).open(&file).unwrap().set_modified(old).unwrap();
    let (bytes, ino) = (fs::read(&file).unwrap(), fs::metadata(&file).unwrap().ino());
    assert_eq!(save(&dir, &frame).ok(), Some(false), "the same frame isn't written");
    let after = fs::metadata(&file).unwrap();
    assert_eq!((after.modified().unwrap(), after.ino()), (old, ino), "mtime and inode unchanged");
    assert_eq!(fs::read(&file).unwrap(), bytes);
    assert_eq!(save(&dir, &f(91.25, 70.0, 1000.0, 700.0)).ok(), Some(true), "a changed frame is written");
    assert_eq!(load(&dir), Some(f(91.25, 70.0, 1000.0, 700.0)));
}

#[test]
fn fr_ux_02_ac30_a_changed_frame_replaces_the_file_atomically() {
    let dir = root("ac30-atomic");
    let file = dir.join(FILE);
    for before in [&br#"{"x":1,"y":30,"width":900,"height":600}"#[..], b"{broken"] {
        fs::write(&file, before).unwrap();
        // A second name for the old file: writing in place would change it, a rename over `file` leaves it alone.
        let kept = dir.join("původní.json");
        fs::hard_link(&file, &kept).unwrap();
        assert_eq!(save(&dir, &f(90.0, 70.0, 1000.0, 700.0)).ok(), Some(true), "written");
        assert_eq!(fs::read(&kept).unwrap(), before, "the old file wasn't written in place");
        assert_eq!(load(&dir), Some(f(90.0, 70.0, 1000.0, 700.0)));
        fs::remove_file(&kept).unwrap();
        assert_eq!(names(&dir), [FILE], "no temporary file left");
    }
}

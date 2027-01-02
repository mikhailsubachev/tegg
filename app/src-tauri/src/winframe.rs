//! docs/contracts/ms3-shell.md §12.7 (D-3618; FR-UX-02 AC-27…AC-30): the main window's size and position.
//! The functions are pure apart from the one file; `desktop` connects them to the window.

use std::io;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub const FILE: &str = "window-state.json";
pub const DEFAULT_SIZE: (f64, f64) = (1280.0, 800.0);
pub const MIN_SIZE: (f64, f64) = (800.0, 500.0);

/// Points, from the top left of the main display; y grows downwards.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// `bounds`: the whole display; `work`: without the menu bar and the Dock.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Display {
    pub bounds: Frame,
    pub work: Frame,
}

/// The part of the title bar that has to be reachable for a window to stay where it was, and the bar's height.
const GRAB: (f64, f64) = (100.0, 20.0);
const TITLE_BAR: f64 = 44.0;

/// The size of the part two frames share; 0 × 0 when they don't meet.
fn overlap(a: &Frame, b: &Frame) -> (f64, f64) {
    let w = (a.x + a.width).min(b.x + b.width) - a.x.max(b.x);
    let h = (a.y + a.height).min(b.y + b.height) - a.y.max(b.y);
    if w > 0.0 && h > 0.0 { (w, h) } else { (0.0, 0.0) }
}

fn area((w, h): (f64, f64)) -> f64 {
    w * h
}

/// The stored frame; None when it is missing, unreadable or impossible.
pub fn load(root: &Path) -> Option<Frame> {
    let f: Frame = serde_json::from_slice(&tegg_vault::read_local_file(&root.join(FILE))?).ok()?;
    let usable = [f.x, f.y, f.width, f.height].iter().all(|v| v.is_finite()) && f.width > 0.0 && f.height > 0.0;
    usable.then_some(f)
}

/// Ok(false): the file already holds this frame and isn't written (AC-30).
pub fn save(root: &Path, frame: &Frame) -> io::Result<bool> {
    if load(root).as_ref() == Some(frame) {
        return Ok(false);
    }
    tegg_vault::write_local_file(&root.join(FILE), &serde_json::to_vec(frame)?)?;
    Ok(true)
}

fn limited(f: Frame, work: &Frame) -> Frame {
    Frame { width: f.width.min(work.width).max(MIN_SIZE.0), height: f.height.min(work.height).max(MIN_SIZE.1), ..f }
}

/// `f` centred in `work`, its size limited to it; whole points, so the window is sharp on every display.
fn centred(f: Frame, work: &Frame) -> Frame {
    let f = limited(f, work);
    Frame {
        x: work.x + ((work.width - f.width) / 2.0).round().max(0.0),
        y: work.y + ((work.height - f.height) / 2.0).round().max(0.0),
        ..f
    }
}

/// AC-28: the stored frame, fitted to the displays connected now. `displays[0]` is the main display.
pub fn place(saved: Frame, displays: &[Display]) -> Frame {
    let f = Frame { width: saved.width.max(MIN_SIZE.0), height: saved.height.max(MIN_SIZE.1), ..saved };
    let Some(main) = displays.first() else { return f };
    let shown: f64 = displays.iter().map(|d| area(overlap(&f, &d.bounds))).sum();
    if shown >= f.width * f.height - 1.0 {
        return f;
    }
    let bar = Frame { height: TITLE_BAR, ..f };
    let reachable = displays.iter().any(|d| {
        let (w, h) = overlap(&bar, &d.work);
        w >= GRAB.0 && h >= GRAB.1 && f.width <= d.bounds.width && f.height <= d.bounds.height
    });
    if reachable {
        return f;
    }
    let (mut home, mut most) = (main, 0.0);
    for d in displays {
        let a = area(overlap(&f, &d.bounds));
        if a > most {
            (home, most) = (d, a);
        }
    }
    if most == 0.0 {
        return centred(f, &main.work);
    }
    let (f, work) = (limited(f, &home.work), &home.work);
    Frame {
        x: f.x.min(work.x + work.width - f.width).max(work.x),
        y: f.y.min(work.y + work.height - f.height).max(work.y),
        ..f
    }
}

#[cfg(desktop)]
pub(crate) use desktop::{changed, initial, store};

#[cfg(desktop)]
mod desktop {
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;

    use tauri::{AppHandle, Manager, Monitor};

    use super::{centred, load, place, save, Display, Frame, DEFAULT_SIZE};

    /// A monitor in points. Tauri gives each one in its own pixels, so its own scale turns them back.
    fn display(m: &Monitor) -> Display {
        let s = m.scale_factor();
        let points = |p: &tauri::PhysicalPosition<i32>, z: &tauri::PhysicalSize<u32>| {
            let (p, z) = (p.to_logical::<f64>(s), z.to_logical::<f64>(s));
            Frame { x: p.x, y: p.y, width: z.width, height: z.height }
        };
        Display { bounds: points(m.position(), m.size()), work: points(&m.work_area().position, &m.work_area().size) }
    }

    /// The frame the main window is built with; None (the system's choice) only when no display is known.
    pub(crate) fn initial(app: &AppHandle, root: &Path) -> Option<Frame> {
        let mut displays: Vec<Display> = app.available_monitors().unwrap_or_default().iter().map(display).collect();
        // The main display is the one the coordinates start at.
        displays.sort_by_key(|d| (d.bounds.x, d.bounds.y) != (0.0, 0.0));
        let main = displays.first()?;
        Some(match load(root) {
            Some(saved) => place(saved, &displays),
            None => centred(Frame { x: 0.0, y: 0.0, width: DEFAULT_SIZE.0, height: DEFAULT_SIZE.1 }, &main.work),
        })
    }

    /// Stores the main window's frame, except in full screen (AC-29). Only called on the main thread, so two stores
    /// never cross. A failure is only logged: losing the frame is harmless.
    pub(crate) fn store(app: &AppHandle) {
        let Some(w) = app.get_webview_window("main") else { return };
        if w.is_fullscreen().unwrap_or(true) {
            return;
        }
        let (Ok(s), Ok(p), Ok(z)) = (w.scale_factor(), w.outer_position(), w.inner_size()) else { return };
        let (p, z) = (p.to_logical::<f64>(s), z.to_logical::<f64>(s));
        let frame = Frame { x: p.x, y: p.y, width: z.width, height: z.height };
        if let Err(e) = save(&app.state::<crate::AppState>().dirs.root, &frame) {
            eprintln!("[tegg] could not store the window's frame: {e}");
        }
    }

    /// The main window moved or was resized: one store half a second later, however many events come until then.
    pub(crate) fn changed(app: &AppHandle) {
        static WAITING: AtomicBool = AtomicBool::new(false);
        if WAITING.swap(true, Ordering::SeqCst) {
            return;
        }
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(500));
            WAITING.store(false, Ordering::SeqCst);
            let on_main = app.clone();
            let _ = app.run_on_main_thread(move || store(&on_main));
        });
    }
}

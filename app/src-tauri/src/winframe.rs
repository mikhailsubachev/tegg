//! docs/contracts/ms3-shell.md §12.7 (D-3618; FR-UX-02 AC-27…AC-30): the main window's size and position.
//! A red-commit stub until it is built.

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

pub fn load(_root: &Path) -> Option<Frame> {
    None
}

pub fn save(_root: &Path, _frame: &Frame) -> io::Result<bool> {
    Ok(false)
}

pub fn place(saved: Frame, _displays: &[Display]) -> Frame {
    saved
}

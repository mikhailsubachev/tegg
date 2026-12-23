//! Slice EX-1 (docs/contracts/v1-export.md §5; FR-EXP-02 AC-6…AC-9, FR-EXP-05 AC-1, D-3519): the PDF of a note. A window that
//! is never shown draws the page; once it says it is ready, WKWebView's own print operation saves it, without a dialog.
use std::path::{Path, PathBuf};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tegg_core::export;

use crate::dto::IpcError;
use crate::shellexport::{failed, hold, take};
use crate::{err, test_var};

const LABEL: &str = "export";
const WAIT: Duration = Duration::from_secs(30);
/// For the print operation; a long note takes well under a second.
const PRINT_WAIT: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Paper {
    A4,
    Letter,
}
impl Paper {
    /// In points.
    fn size(self) -> (f64, f64) {
        match self {
            Paper::A4 => (595.28, 841.89),
            Paper::Letter => (612.0, 792.0),
        }
    }
}

/// What the page draws: the note as the main window built it.
#[derive(Clone, Serialize)]
pub(crate) struct PageDto {
    doc: serde_json::Value,
    properties: bool,
    page: Paper,
}
struct Job {
    /// The vault the note is in, whatever is opened later: its images come from there.
    vault: PathBuf,
    input: PageDto,
    ready: Sender<bool>,
}
static JOB: Mutex<Option<Job>> = Mutex::new(None);
/// One PDF at a time.
static TURN: Mutex<()> = Mutex::new(());

fn job() -> MutexGuard<'static, Option<Job>> {
    JOB.lock().unwrap_or_else(|p| p.into_inner())
}

/// The vault that `tegg-media:` reads for the window `label`, with `open` the one that is open.
pub(crate) fn media_root(label: &str, open: Option<PathBuf>) -> Option<PathBuf> {
    if label == LABEL { job().as_ref().map(|j| j.vault.clone()) } else { open }
}

#[tauri::command]
pub(crate) fn export_page_get() -> Result<PageDto, IpcError> {
    job().as_ref().map(|j| j.input.clone()).ok_or_else(|| err("NotFound", "no export runs"))
}

#[tauri::command]
pub(crate) fn export_page_ready(ok: bool) {
    if test_var("TEGG_TEST_EXPORT_NOT_READY").as_deref() == Some("1") {
        return;
    }
    if let Some(j) = job().as_ref() {
        let _ = j.ready.send(ok);
    }
}

/// Saves the note as a PDF at the place `id`, once.
#[tauri::command]
pub(crate) async fn export_pdf(app: AppHandle, id: usize, doc: serde_json::Value, properties: bool, page: Paper) -> Result<(), IpcError> {
    let (vault, path, _) = take(id, true)?;
    tauri::async_runtime::spawn_blocking(move || make(&app, &vault, &path, PageDto { doc, properties, page })).await.map_err(|e| err("Io", e))?
}

fn make(app: &AppHandle, vault: &Path, dest: &Path, input: PageDto) -> Result<(), IpcError> {
    let _turn = TURN.lock().unwrap_or_else(|p| p.into_inner());
    let made = export::beside(vault, dest).map_err(failed)?;
    let title = input.doc.get("title").and_then(|t| t.as_str()).unwrap_or_default().to_string();
    let page = input.page;
    let (ready, answer) = channel();
    *job() = Some(Job { vault: vault.to_path_buf(), input, ready });
    let window = Window::open(app)?;
    let wait = test_var("TEGG_TEST_EXPORT_TIMEOUT_MS").and_then(|v| v.parse().ok()).map_or(WAIT, Duration::from_millis);
    if !matches!(answer.recv_timeout(wait), Ok(true)) {
        return Err(err("Timeout", "the page wasn't ready"));
    }
    hold();
    print(&window.0, &made, &title, page.size()).map_err(|e| err("Io", e))?;
    export::place_pdf(vault, &made, dest).map_err(failed)
}

/// The hidden window, closed in every case.
struct Window(WebviewWindow);
impl Window {
    fn open(app: &AppHandle) -> Result<Window, IpcError> {
        WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("export.html".into()))
            .title("Export")
            .inner_size(800.0, 1000.0)
            .focused(false)
            .skip_taskbar(true)
            .visible(false)
            .build()
            .map(Window)
            .map_err(|e| {
                *job() = None;
                err("Io", e)
            })
    }
}
impl Drop for Window {
    fn drop(&mut self) {
        *job() = None;
        let app = self.0.app_handle().clone();
        let _ = self.0.destroy();
        // The next one needs the label.
        let until = Instant::now() + Duration::from_secs(2);
        while app.get_webview_window(LABEL).is_some() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(10));
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn print(_: &WebviewWindow, _: &Path, _: &str, _: (f64, f64)) -> Result<(), String> {
    Err("not on this system".into())
}

/// Prints the window's page into the file `to`, with margins of 20 mm and no panel; returns when it is written.
#[cfg(target_os = "macos")]
fn print(window: &WebviewWindow, to: &Path, title: &str, paper: (f64, f64)) -> Result<(), String> {
    let (done, finished) = channel::<Result<(), String>>();
    let made = to.to_path_buf();
    let (to, title): (PathBuf, String) = (to.to_path_buf(), title.to_string());
    let failed = done.clone();
    window
        .with_webview(move |w| {
            // SAFETY: Tauri calls this on the main thread with its live WKWebView and NSWindow.
            if let Err(e) = unsafe { mac::print(w.inner(), w.ns_window(), &to, &title, paper, done) } {
                let _ = failed.send(Err(e));
            }
        })
        .map_err(|e| e.to_string())?;
    printed(finished, &made, PRINT_WAIT)
}

/// Waits until the print operation has written `made`. One that fails or takes longer than `wait` leaves no file, also when
/// it ends later.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn printed(finished: Receiver<Result<(), String>>, made: &Path, wait: Duration) -> Result<(), String> {
    let r = finished.recv_timeout(wait);
    if !matches!(r, Ok(Ok(()))) {
        let _ = std::fs::remove_file(made);
    }
    match r {
        Ok(r) => r,
        Err(e) => {
            let made = made.to_path_buf();
            std::thread::spawn(move || {
                if finished.recv().is_ok() {
                    let _ = std::fs::remove_file(made);
                }
            });
            Err(e.to_string())
        }
    }
}

#[cfg(target_os = "macos")]
mod mac {
    use std::cell::{Cell, RefCell};
    use std::ffi::c_void;
    use std::path::Path;
    use std::sync::mpsc::Sender;

    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject, ProtocolObject};
    use objc2::{define_class, msg_send, sel, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::{NSPrintInfo, NSPrintJobSavingURL, NSPrintOperation, NSPrintSaveJob, NSPrintingPaginationMode, NSWindow};
    use objc2_foundation::{NSCopying, NSMutableDictionary, NSSize, NSString, NSURL};
    use objc2_web_kit::WKWebView;

    const MARGIN: f64 = 20.0 / 25.4 * 72.0;

    struct Ivars {
        done: Sender<Result<(), String>>,
        ended: Cell<bool>,
    }
    define_class!(
        // SAFETY: NSObject has no rules for subclasses, and this one has no Drop.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[ivars = Ivars]
        struct Finished;

        impl Finished {
            #[unsafe(method(printOperationDidRun:success:contextInfo:))]
            fn did_run(&self, _op: &NSPrintOperation, ok: bool, _ctx: *mut c_void) {
                self.ivars().ended.set(true);
                let _ = self.ivars().done.send(if ok { Ok(()) } else { Err("the page wasn't printed".into()) });
            }
        }
    );
    thread_local! {
        /// The print operation doesn't keep its delegate: here it stays until the operation has ended, one given up on too.
        static DELEGATES: RefCell<Vec<Retained<Finished>>> = const { RefCell::new(Vec::new()) };
    }

    /// # Safety
    /// On the main thread, with a live WKWebView and its NSWindow.
    pub(super) unsafe fn print(web: *mut c_void, window: *mut c_void, to: &Path, title: &str, (w, h): (f64, f64), done: Sender<Result<(), String>>) -> Result<(), String> {
        let mtm = MainThreadMarker::new().ok_or("not on the main thread")?;
        let web = unsafe { web.cast::<WKWebView>().as_ref() }.ok_or("no web view")?;
        let window = unsafe { window.cast::<NSWindow>().as_ref() }.ok_or("no window")?;
        let url = NSURL::from_file_path(to).ok_or("not a file path")?;

        let info = unsafe { NSPrintInfo::initWithDictionary(NSPrintInfo::alloc(), &NSMutableDictionary::new()) };
        info.setPaperSize(NSSize::new(w, h));
        info.setTopMargin(MARGIN);
        info.setBottomMargin(MARGIN);
        info.setLeftMargin(MARGIN);
        info.setRightMargin(MARGIN);
        info.setHorizontalPagination(NSPrintingPaginationMode::Fit);
        info.setVerticalPagination(NSPrintingPaginationMode::Automatic);
        info.setHorizontallyCentered(false);
        info.setVerticallyCentered(false);
        unsafe {
            info.setJobDisposition(NSPrintSaveJob);
            let key: &ProtocolObject<dyn NSCopying> = ProtocolObject::from_ref(NSPrintJobSavingURL);
            let _: () = msg_send![&info.dictionary(), setObject: &*url, forKey: key];
        }
        let op = unsafe { web.printOperationWithPrintInfo(&info) };
        op.setShowsPrintPanel(false);
        op.setShowsProgressPanel(false);
        op.setCanSpawnSeparateThread(true);
        op.setJobTitle(Some(&NSString::from_str(title)));
        // WebKit's print view starts empty, and an empty one prints nothing.
        if let Some(view) = op.view() {
            view.setFrame(web.bounds());
        }
        let delegate: Retained<Finished> = unsafe { msg_send![super(Finished::alloc(mtm).set_ivars(Ivars { done, ended: Cell::new(false) })), init] };
        DELEGATES.with(|d| {
            let mut d = d.borrow_mut();
            d.retain(|x| !x.ivars().ended.get());
            d.push(delegate.clone());
        });
        let target: &AnyObject = &delegate;
        unsafe { op.runOperationModalForWindow_delegate_didRunSelector_contextInfo(window, Some(target), Some(sel!(printOperationDidRun:success:contextInfo:)), std::ptr::null_mut()) };
        Ok(())
    }
}

/// The QA review of slice EX-1 (qa/reviews/slice-ex-1-build.md; FR-EXP-02 AC-6, AC-8).
#[cfg(test)]
mod bug_ex1_fr_exp_02_review {
    use super::*;

    /// A print operation that never answers held every later export until the app was restarted.
    #[test]
    fn bug_ex1_fr_exp_02_a_print_that_never_ends_is_given_up() {
        let dir = std::env::temp_dir().join(format!("tegg-ex1-print-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("setup: folder");
        let made = dir.join(".tegg-export-1.tmp");
        std::fs::write(&made, b"%PDF-1.3 half").expect("setup: made");
        let (done, finished) = channel::<Result<(), String>>();
        let (tx, answer) = channel();
        let at = made.clone();
        std::thread::spawn(move || tx.send(printed(finished, &at, Duration::from_millis(50))));
        let r = answer.recv_timeout(Duration::from_secs(5)).expect("it ends without the operation's answer");
        assert!(r.is_err(), "no answer is a failure");
        assert!(!made.exists(), "what was written so far is gone");

        // The operation ends after all: its file goes too.
        std::fs::write(&made, b"%PDF-1.3 late").expect("setup: a late file");
        done.send(Ok(())).expect("somebody still waits for the operation");
        let until = Instant::now() + Duration::from_secs(5);
        while made.exists() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(5)); // fixed-wait: between two looks
        }
        assert!(!made.exists(), "a late file is removed");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The images came from the vault that was open when they loaded, not from the note's.
    #[test]
    fn bug_ex1_fr_exp_02_the_pages_images_come_from_the_notes_vault() {
        let (note, open) = (PathBuf::from("/v/Zahrada"), PathBuf::from("/v/Jina"));
        assert_eq!(media_root(LABEL, Some(open.clone())), None, "no export runs");
        let (ready, _answer) = channel();
        *job() = Some(Job { vault: note.clone(), input: PageDto { doc: serde_json::Value::Null, properties: false, page: Paper::A4 }, ready });
        let got = [media_root(LABEL, Some(open.clone())), media_root(LABEL, None), media_root("main", Some(open.clone()))];
        *job() = None;
        assert_eq!(got, [Some(note.clone()), Some(note), Some(open)]);
    }
}

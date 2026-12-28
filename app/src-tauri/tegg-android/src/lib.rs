//! docs/contracts/android-shell.md §6 (D-2018): the Kotlin side of the Android shell; android-sync.md §11 (AND-4): the
//! Google sign-in in a Custom Tab and the token store; android-share.md §6 (slice SH): the toast and the return after a
//! shared capture. On other targets the plugin registers nothing and `TeggAndroid` is never managed.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::Runtime;

#[cfg(target_os = "android")]
mod android {
    use serde::Deserialize;
    use tauri::plugin::PluginHandle;
    use tauri::Runtime;

    /// The Kotlin plugin `app.tegg.android.TeggStoragePlugin`.
    pub struct TeggAndroid<R: Runtime>(pub(crate) PluginHandle<R>);

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    pub struct Access {
        pub granted: bool,
        pub shared_root: String,
    }

    /// android-phone §2.2 (D-2432): the window as the plugin sees it; insets in CSS px.
    #[derive(Deserialize, Clone, Debug)]
    #[serde(rename_all = "camelCase")]
    pub struct WindowState {
        pub insets: Insets,
        pub keyboard: bool,
        pub system_dark: bool,
        pub font_scale: f64,
    }

    #[derive(Deserialize, Clone, Debug)]
    pub struct Insets {
        pub top: f64,
        pub bottom: f64,
        pub left: f64,
        pub right: f64,
    }

    #[derive(Deserialize)]
    struct PathResp {
        path: String,
    }

    #[derive(Deserialize)]
    struct Empty {}

    impl<R: Runtime> TeggAndroid<R> {
        /// `Environment.isExternalStorageManager()` and `getExternalStorageDirectory()`.
        pub fn access(&self) -> Result<Access, String> {
            self.0.run_mobile_plugin::<Access>("access", ()).map_err(|e| e.to_string())
        }
        /// `Context.getFilesDir()` (CP-2 → D-2037).
        pub fn files_dir(&self) -> Result<String, String> {
            self.0.run_mobile_plugin::<PathResp>("filesDir", ()).map(|r| r.path).map_err(|e| e.to_string())
        }
        /// Opens the system's "All files access" page for this app.
        pub fn open_settings(&self) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("openSettings", ()).map(|_| ()).map_err(|e| e.to_string())
        }
        /// android-phone §5.5 (D-2420): `ACTION_VIEW` for an allowed URL. `Err("NoHandler")` when no app takes it.
        pub fn open_url(&self, url: &str) -> Result<(), String> {
            self.0
                .run_mobile_plugin::<Empty>("openUrl", serde_json::json!({ "url": url }))
                .map(|_| ())
                .map_err(|e| if e.to_string().contains("NoHandler") { "NoHandler".into() } else { e.to_string() })
        }
        /// android-edit §6.1 (CP-5 → D-2531): `showSoftInput` / `hideSoftInputFromWindow` for the WebView.
        pub fn ime(&self, show: bool) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("ime", serde_json::json!({ "show": show })).map(|_| ()).map_err(|e| e.to_string())
        }
        /// android-phone §5.2 (D-2432): the bar icons for the resolved theme, then the window state.
        pub fn window(&self, dark: bool) -> Result<WindowState, String> {
            self.0.run_mobile_plugin::<WindowState>("window", serde_json::json!({ "dark": dark })).map_err(|e| e.to_string())
        }
        /// android-sync §8.5 (D-2702): the application id, for the redirect `<id>:/oauth2redirect`.
        pub fn app_id(&self) -> Result<String, String> {
            self.0.run_mobile_plugin::<AppIdResp>("appId", ()).map(|r| r.id).map_err(|e| e.to_string())
        }
        /// android-sync §11.1 (D-2702, CP-4): opens `url` in a Custom Tab and waits for the redirect (`Ok(Some(uri))`)
        /// or for the activity to come back without one (`Ok(None)`, cancelled).
        pub fn sign_in(&self, url: &str) -> Result<Option<String>, String> {
            self.0
                .run_mobile_plugin::<SignInResp>("signIn", serde_json::json!({ "url": url }))
                .map(|r| if r.cancelled { None } else { r.redirect })
                .map_err(|_| "signIn failed".to_string())
        }
        /// android-sync §11.2 (D-2703): the refresh token, encrypted with a Keystore key. Errors never carry the value.
        pub fn token_put(&self, value: &str) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("tokenPut", serde_json::json!({ "value": value })).map(|_| ()).map_err(|_| "tokenPut failed".to_string())
        }
        /// The stored token; `None` when there is none or the key can't open it.
        pub fn token_get(&self) -> Option<String> {
            self.0.run_mobile_plugin::<TokenResp>("tokenGet", ()).ok().and_then(|r| r.value)
        }
        /// Deletes the file and the Keystore key.
        pub fn token_drop(&self) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("tokenDrop", ()).map(|_| ()).map_err(|_| "tokenDrop failed".to_string())
        }
        /// android-sync §24.1 (D-2812): `syncService { action: "start" | "update" | "stop", count? }`. `Ok(false)` when
        /// Android refused to start the service (a run that starts in the background); the run goes on.
        pub fn sync_service(&self, action: &str, count: Option<usize>) -> Result<bool, String> {
            self.0
                .run_mobile_plugin::<ServiceResp>("syncService", serde_json::json!({ "action": action, "count": count.unwrap_or(0) }))
                .map(|r| r.started)
                .map_err(|e| e.to_string())
        }
        /// android-sync §24.1: asks for `POST_NOTIFICATIONS` (Android 13+); returns when the dialog closes, granted or
        /// not.
        pub fn ask_notifications(&self) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("askNotifications", ()).map(|_| ()).map_err(|e| e.to_string())
        }
        /// android-share §6 (D-3543, D-3582): `shareDone { toast, last }`. `toast`: a shared capture was saved; `last`:
        /// no share is left pending, so the app it came from is brought back.
        pub fn share_done(&self, toast: bool, last: bool) -> Result<(), String> {
            self.0
                .run_mobile_plugin::<Empty>("shareDone", serde_json::json!({ "toast": toast, "last": last }))
                .map(|_| ())
                .map_err(|e| e.to_string())
        }
        /// android-export §3 (D-3602): Android's share sheet with the file `path`.
        pub fn export_share(&self, path: &str, mime: &str) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("exportShare", serde_json::json!({ "path": path, "mime": mime })).map(|_| ()).map_err(|e| e.to_string())
        }
        /// Android's file window; `Ok(None)`: cancelled.
        pub fn export_pick(&self, name: &str, mime: &str) -> Result<Option<ExportPicked>, String> {
            self.0
                .run_mobile_plugin::<PickedResp>("exportPick", serde_json::json!({ "name": name, "mime": mime }))
                .map(|r| r.uri.map(|uri| ExportPicked { uri, name: r.name, paths: r.paths, made: r.made }))
                .map_err(|e| e.to_string())
        }
        /// Copies the file `path` into the document; a failure leaves what was there before. `Err("Kept")`: it couldn't, and
        /// the file `keep` has the old bytes.
        pub fn export_copy(&self, path: &str, uri: &str, made: bool, keep: &str) -> Result<(), String> {
            self.0
                .run_mobile_plugin::<Empty>("exportCopy", serde_json::json!({ "path": path, "uri": uri, "made": made, "keep": keep }))
                .map(|_| ())
                .map_err(|e| if e.to_string().contains("Kept") { "Kept".into() } else { e.to_string() })
        }
        /// Deletes a document `export_pick` has just made.
        pub fn export_drop(&self, uri: &str) -> Result<(), String> {
            self.0.run_mobile_plugin::<Empty>("exportDrop", serde_json::json!({ "uri": uri })).map(|_| ()).map_err(|e| e.to_string())
        }
        /// `Err("NoHandler")` when no app shows it.
        pub fn export_open(&self, uri: &str, mime: &str) -> Result<(), String> {
            self.0
                .run_mobile_plugin::<Empty>("exportOpen", serde_json::json!({ "uri": uri, "mime": mime }))
                .map(|_| ())
                .map_err(|e| if e.to_string().contains("NoHandler") { "NoHandler".into() } else { e.to_string() })
        }
        /// Prints the export page for `input` into the file `to`. `Err("Timeout")` when the page wasn't ready.
        pub fn export_pdf(&self, input: &str, title: &str, letter: bool, to: &str) -> Result<(), String> {
            self.0
                .run_mobile_plugin::<Empty>("exportPdf", serde_json::json!({ "input": input, "title": title, "letter": letter, "to": to }))
                .map(|_| ())
                .map_err(|e| if e.to_string().contains("Timeout") { "Timeout".into() } else { e.to_string() })
        }
    }

    /// android-export §3: the document chosen in Android's file window.
    pub struct ExportPicked {
        pub uri: String,
        /// The name it got.
        pub name: String,
        /// Its real places, as far as Android tells them.
        pub paths: Vec<String>,
        /// Android made it just now: it is empty.
        pub made: bool,
    }

    #[derive(Deserialize)]
    struct PickedResp {
        #[serde(default)]
        uri: Option<String>,
        #[serde(default)]
        name: String,
        #[serde(default)]
        paths: Vec<String>,
        #[serde(default)]
        made: bool,
    }

    #[derive(Deserialize)]
    struct ServiceResp {
        #[serde(default = "yes")]
        started: bool,
    }

    fn yes() -> bool {
        true
    }

    #[derive(Deserialize)]
    struct AppIdResp {
        id: String,
    }

    #[derive(Deserialize)]
    struct SignInResp {
        #[serde(default)]
        redirect: Option<String>,
        #[serde(default)]
        cancelled: bool,
    }

    /// No `Debug`: the value is a token (NFR-SEC-01 AC-8).
    #[derive(Deserialize)]
    struct TokenResp {
        #[serde(default)]
        value: Option<String>,
    }
}

#[cfg(target_os = "android")]
pub use android::{Access, ExportPicked, Insets, TeggAndroid, WindowState};

/// The plugin; on Android its setup manages `TeggAndroid`.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("tegg-android")
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                let handle = _api.register_android_plugin("app.tegg.android", "TeggStoragePlugin")?;
                _app.manage(android::TeggAndroid(handle));
            }
            Ok(())
        })
        .build()
}

//! Slice AND-4 (docs/contracts/android-sync.md §4, §10.6, §21; D-2705, D-2733, D-2757…D-2759; NFR-SEC-01 AC-7, AC-8): the
//! Android shell's only HTTP code. `ReqwestTransport` implements `tegg_sync::Transport` with Tauri's own `reqwest`:
//! `allowed_url` before anything else (a refused URL never reaches a socket), no redirects followed, connect timeout
//! 8 s, read timeout 30 s, no proxy, no cookies. TLS is rustls with the `ring` provider and Android's trust store
//! through `rustls-platform-verifier`, initialised from Kotlin (`TeggTls.init`) before the first request. Nothing here
//! logs a URL, a header or a body.

use std::io::Write;
use std::sync::OnceLock;
use std::time::Duration;

use tegg_sync::drive::allowed_url;
use tegg_sync::{HttpRequest, HttpResponse, Method, Transport, TransportError};

/// D-2759: `ring` is the provider (rustls 0.23.48 deprecates `ring::default_provider` for lacking post-quantum key
/// exchange; Drive's endpoints don't need it, and `aws-lc-rs` doesn't build for the phone without CMake).
#[allow(deprecated)]
fn install_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}

/// Set once by `TeggTls.init`: whether the provider and the verifier are ready.
static TLS_READY: OnceLock<bool> = OnceLock::new();

/// `Java_app_tegg_android_TeggTls_init`: called once by the storage plugin's `load` on the main thread, which has the
/// app's class loader. Installs `ring` as rustls' default provider (D-2759), then hands the context to the verifier.
#[jni::jni_mangle("app.tegg.android.TeggTls")]
pub fn init<'caller>(mut unowned_env: jni::EnvUnowned<'caller>, _class: jni::objects::JClass<'caller>, context: jni::objects::JObject<'caller>) {
    install_provider();
    let ok = matches!(
        unowned_env.with_env(|env| rustls_platform_verifier::android::init_with_env(env, context)).into_outcome(),
        jni::Outcome::Ok(())
    );
    let _ = TLS_READY.set(ok);
}

pub(crate) struct ReqwestTransport {
    client: Result<reqwest::Client, String>,
}

impl ReqwestTransport {
    pub(crate) fn new() -> ReqwestTransport {
        // The provider is normally installed by `TeggTls.init`; installing it here too keeps a missed init from
        // panicking inside reqwest (a second install is a no-op error).
        install_provider();
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(8))
            .read_timeout(Duration::from_secs(30))
            .no_proxy()
            .build()
            .map_err(|_| "the HTTPS client can't be built".to_string());
        ReqwestTransport { client }
    }

    fn request(&self, req: &HttpRequest) -> Result<reqwest::RequestBuilder, TransportError> {
        // NFR-SEC-01 AC-7: the host check comes first, before any client or socket.
        if !allowed_url(&req.url) {
            return Err(TransportError::Refused("host not allowed".into()));
        }
        if TLS_READY.get() != Some(&true) {
            return Err(TransportError::Other("TLS is not initialised".into()));
        }
        let client = self.client.as_ref().map_err(|e| TransportError::Other(e.clone()))?;
        let method = match req.method {
            Method::Get => reqwest::Method::GET,
            Method::Post => reqwest::Method::POST,
            Method::Patch => reqwest::Method::PATCH,
            Method::Put => reqwest::Method::PUT,
        };
        let mut b = client.request(method, req.url.as_str());
        for (k, v) in &req.headers {
            b = b.header(k.as_str(), v.as_str());
        }
        if !req.body.is_empty() || matches!(req.method, Method::Post | Method::Patch | Method::Put) {
            b = b.body(req.body.clone());
        }
        Ok(b)
    }
}

/// A reqwest error as the engine reads it (§8.4): no connection, DNS, connect or read timeout are `Offline`/`Timeout`.
/// The message names the kind only, never the URL.
fn map_err(e: reqwest::Error) -> TransportError {
    if e.is_timeout() {
        TransportError::Timeout
    } else if e.is_connect() || e.is_request() {
        TransportError::Offline
    } else if e.is_body() || e.is_decode() {
        TransportError::Other("the response broke off".into())
    } else {
        TransportError::Other("the request failed".into())
    }
}

fn headers_of(r: &reqwest::Response) -> Vec<(String, String)> {
    r.headers().iter().map(|(k, v)| (k.as_str().to_string(), v.to_str().unwrap_or("").to_string())).collect()
}

/// Runs `fut` on Tauri's async runtime and waits for it on this thread (the sync worker's, or a blocking thread of a
/// command): the request never runs on the caller's stack, so this works from any thread that may block.
fn wait<T: Send + 'static>(fut: impl std::future::Future<Output = T> + Send + 'static) -> Option<T> {
    let (tx, rx) = std::sync::mpsc::channel();
    tauri::async_runtime::spawn(async move {
        let _ = tx.send(fut.await);
    });
    rx.recv().ok()
}

enum Part {
    Head(u16, Vec<(String, String)>),
    Chunk(Vec<u8>),
    Error(TransportError),
}

impl Transport for ReqwestTransport {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError> {
        let b = self.request(req)?;
        wait(async move {
            let r = b.send().await.map_err(map_err)?;
            let status = r.status().as_u16();
            let headers = headers_of(&r);
            let body = r.bytes().await.map_err(map_err)?.to_vec();
            Ok(HttpResponse { status, headers, body })
        })
        .unwrap_or_else(|| Err(TransportError::Other("the runtime stopped".into())))
    }

    /// Streams the body into `out` chunk by chunk (downloads); a non-2xx answer's body is returned instead, so the
    /// adapter can read Drive's error.
    fn send_to(&self, req: &HttpRequest, out: &mut dyn Write) -> Result<HttpResponse, TransportError> {
        let b = self.request(req)?;
        let (tx, rx) = std::sync::mpsc::channel::<Part>();
        tauri::async_runtime::spawn(async move {
            let mut r = match b.send().await {
                Ok(r) => r,
                Err(e) => return drop(tx.send(Part::Error(map_err(e)))),
            };
            if tx.send(Part::Head(r.status().as_u16(), headers_of(&r))).is_err() {
                return;
            }
            loop {
                match r.chunk().await {
                    Ok(Some(c)) => {
                        if tx.send(Part::Chunk(c.to_vec())).is_err() {
                            return; // the reader stopped (a failed write)
                        }
                    }
                    Ok(None) => return,
                    Err(e) => return drop(tx.send(Part::Error(map_err(e)))),
                }
            }
        });
        let (status, headers) = match rx.recv() {
            Ok(Part::Head(s, h)) => (s, h),
            Ok(Part::Error(e)) => return Err(e),
            _ => return Err(TransportError::Other("the runtime stopped".into())),
        };
        let ok = (200..300).contains(&status);
        let mut body = Vec::new();
        for part in rx {
            match part {
                Part::Chunk(c) if ok => out.write_all(&c).map_err(|e| TransportError::Other(format!("write: {}", e.kind())))?,
                Part::Chunk(c) => body.extend_from_slice(&c),
                Part::Error(e) => return Err(e),
                Part::Head(..) => {}
            }
        }
        Ok(HttpResponse { status, headers, body })
    }
}

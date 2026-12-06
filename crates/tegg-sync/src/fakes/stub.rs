//! §9.2: canned replies by route (method + the longest URL prefix, query included). It checks `allowed_url` first and
//! never opens a socket; an unmatched request is answered 599 `{"stub":"no route"}`.

use std::collections::{BTreeMap, VecDeque};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use base64::Engine as _;

use crate::drive::allowed_url;
use crate::transport::{HttpRequest, HttpResponse, Method, Transport, TransportError};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

#[derive(Default)]
struct Routes {
    /// (method, prefix) → replies; the last one repeats.
    routes: BTreeMap<(u8, String), VecDeque<Reply>>,
    requests: Vec<HttpRequest>,
}

pub struct StubTransport {
    inner: Mutex<Routes>,
}

fn m(method: Method) -> u8 {
    match method {
        Method::Get => 0,
        Method::Post => 1,
        Method::Patch => 2,
        Method::Put => 3,
    }
}

impl StubTransport {
    pub fn new() -> Arc<StubTransport> {
        Arc::new(StubTransport { inner: Mutex::new(Routes::default()) })
    }

    /// Replies queue per route; the last repeats.
    pub fn on(&self, method: Method, url_prefix: &str, reply: Reply) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.routes.entry((m(method), url_prefix.to_string())).or_default().push_back(reply);
    }

    /// `tests/fixtures/sync/drive/<name>.json`: `{status, headers{}, body | bodyText | bodyB64}`. A missing or unreadable
    /// file is a reply with status 0.
    pub fn fixture(name: &str) -> Reply {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/sync/drive").join(format!("{name}.json"));
        let none = Reply { status: 0, headers: Vec::new(), body: Vec::new() };
        let Some(bytes) = tegg_vault::read_local_file(&path) else { return none };
        let Ok(v) = serde_json::from_slice::<serde_json::Value>(&bytes) else { return none };
        let headers = v["headers"].as_object().map(|h| h.iter().map(|(k, v)| (k.clone(), v.as_str().unwrap_or("").to_string())).collect()).unwrap_or_default();
        let body = if let Some(t) = v["bodyText"].as_str() {
            t.as_bytes().to_vec()
        } else if let Some(b) = v["bodyB64"].as_str() {
            base64::engine::general_purpose::STANDARD.decode(b).unwrap_or_default()
        } else if v.get("body").is_some() {
            v["body"].to_string().into_bytes()
        } else {
            Vec::new()
        };
        Reply { status: v["status"].as_u64().unwrap_or(0) as u16, headers, body }
    }

    pub fn requests(&self) -> Vec<HttpRequest> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner()).requests.clone()
    }
}

impl Transport for StubTransport {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError> {
        if !allowed_url(&req.url) {
            return Err(TransportError::Refused(String::from("not an allowed host")));
        }
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.requests.push(req.clone());
        let key = g.routes.keys().filter(|(mm, p)| *mm == m(req.method) && req.url.starts_with(p.as_str())).max_by_key(|(_, p)| p.len()).cloned();
        let reply = key.and_then(|k| {
            let q = g.routes.get_mut(&k)?;
            if q.len() > 1 {
                q.pop_front()
            } else {
                q.front().cloned()
            }
        });
        Ok(match reply {
            Some(r) => HttpResponse { status: r.status, headers: r.headers, body: r.body },
            None => HttpResponse { status: 599, headers: Vec::new(), body: br#"{"stub":"no route"}"#.to_vec() },
        })
    }
}

//! §8.5 (D-2701…D-2703, OC-4 items 1…3): sign-in with PKCE, the refresh token in the shell's store, the access token in
//! memory only. Nothing here formats a token into an error, a `Debug` output or a log line (NFR-SEC-01 AC-8).

use std::sync::{Arc, Mutex};

use base64::Engine as _;
use chrono::{DateTime, Duration, FixedOffset};
use sha2::Digest;

use super::{enc, errors, form, hosts::allowed_url};
use crate::clock::Clock;
use crate::remote::RemoteError;
use crate::transport::{HttpRequest, Method, Transport};

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const SCOPE: &str = "https://www.googleapis.com/auth/drive";
/// The cached access token is used while it has at least this much time left.
const MARGIN_S: i64 = 60;

/// base64url(SHA-256(verifier)), no padding (RFC 7636 S256).
pub fn pkce_challenge(verifier: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(sha2::Sha256::digest(verifier.as_bytes()))
}

/// §8.5: the refresh token's store (the Android shell: the Keystore; tests: an in-memory one).
pub trait TokenStore: Send + Sync {
    fn get(&self) -> Option<String>;
    fn put(&self, refresh: &str) -> std::io::Result<()>;
    fn clear(&self) -> std::io::Result<()>;
}

pub struct DriveAuth {
    client_id: String,
    redirect: String,
    transport: Arc<dyn Transport>,
    store: Arc<dyn TokenStore>,
    clock: Arc<dyn Clock>,
    /// The access token and when it expires; memory only.
    access: Mutex<Option<(String, DateTime<FixedOffset>)>>,
}

/// The query parameters of a URL (`a=b&c=d` after `?`), percent-decoded.
fn query(url: &str) -> Vec<(String, String)> {
    let q = url.split_once('?').map(|(_, q)| q).unwrap_or("");
    let q = q.split('#').next().unwrap_or("");
    q.split('&')
        .filter(|s| !s.is_empty())
        .map(|kv| {
            let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
            (decode(k), decode(v))
        })
        .collect()
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

impl DriveAuth {
    pub fn new(client_id: String, redirect: String, transport: Arc<dyn Transport>, store: Arc<dyn TokenStore>, clock: Arc<dyn Clock>) -> DriveAuth {
        DriveAuth { client_id, redirect, transport, store, clock, access: Mutex::new(None) }
    }

    /// Google's consent page, opened in the system browser (§11.1), never through the transport.
    pub fn sign_in_url(&self, verifier: &str, state: &str) -> String {
        let params = [
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", self.redirect.as_str()),
            ("response_type", "code"),
            ("scope", SCOPE),
            ("code_challenge", &pkce_challenge(verifier)),
            ("code_challenge_method", "S256"),
            ("access_type", "offline"),
            ("prompt", "consent"),
            ("state", state),
        ];
        let q: Vec<String> = params.iter().map(|(k, v)| format!("{k}={}", enc(v))).collect();
        format!("{AUTH_URL}?{}", q.join("&"))
    }

    /// The redirect back from the browser: refused when its `state` differs or it holds `error=`; then the code is
    /// exchanged for tokens (no client secret: an Android client, D-2701).
    pub fn exchange(&self, redirect_url: &str, verifier: &str, state: &str) -> Result<(), RemoteError> {
        let q = query(redirect_url);
        let get = |k: &str| q.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone());
        if get("state").as_deref() != Some(state) {
            return Err(RemoteError::Denied("the sign-in's state doesn't match".into()));
        }
        if get("error").is_some() {
            return Err(RemoteError::Denied("the sign-in was not allowed".into()));
        }
        let Some(code) = get("code") else { return Err(RemoteError::Denied("the sign-in returned no code".into())) };
        let body = form(&[
            ("client_id", &self.client_id),
            ("code", &code),
            ("code_verifier", verifier),
            ("grant_type", "authorization_code"),
            ("redirect_uri", &self.redirect),
        ]);
        let v = self.token_request(body)?;
        let Some(refresh) = v["refresh_token"].as_str() else { return Err(RemoteError::Other("the token reply has no refresh token".into())) };
        self.store.put(refresh).map_err(|e| RemoteError::Other(format!("the token store: {}", e.kind())))?;
        self.keep_access(&v)
    }

    /// The access token: the cached one while it has ≥ 60 s left (unless `force_refresh`), else a refresh.
    pub fn access(&self, force_refresh: bool) -> Result<String, RemoteError> {
        let now = self.clock.now();
        if !force_refresh {
            if let Some((t, until)) = self.access.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
                if *until - now >= Duration::seconds(MARGIN_S) {
                    return Ok(t.clone());
                }
            }
        }
        let Some(refresh) = self.store.get() else {
            *self.access.lock().unwrap_or_else(|e| e.into_inner()) = None;
            return Err(RemoteError::NeedsSignIn);
        };
        let body = form(&[("client_id", &self.client_id), ("grant_type", "refresh_token"), ("refresh_token", &refresh)]);
        let v = self.token_request(body)?;
        self.keep_access(&v)?;
        self.access.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|(t, _)| t.clone()).ok_or(RemoteError::NeedsSignIn)
    }

    pub fn signed_in(&self) -> bool {
        self.store.get().is_some()
    }

    /// One revoke request, then the store is cleared (also when the revoke fails or the phone is offline).
    pub fn sign_out(&self) -> Result<(), RemoteError> {
        *self.access.lock().unwrap_or_else(|e| e.into_inner()) = None;
        if let Some(refresh) = self.store.get() {
            let req = HttpRequest {
                method: Method::Post,
                url: REVOKE_URL.into(),
                headers: vec![("Content-Type".into(), "application/x-www-form-urlencoded".into())],
                body: form(&[("token", &refresh)]),
            };
            let _ = self.send(&req);
        }
        self.store.clear().map_err(|e| RemoteError::Other(format!("the token store: {}", e.kind())))
    }

    fn send(&self, req: &HttpRequest) -> Result<crate::transport::HttpResponse, RemoteError> {
        if !allowed_url(&req.url) {
            return Err(RemoteError::Other("a host Tegg doesn't call".into()));
        }
        self.transport.send(req).map_err(errors::transport)
    }

    /// POST the token endpoint; `invalid_grant` is `NeedsSignIn`.
    fn token_request(&self, body: Vec<u8>) -> Result<serde_json::Value, RemoteError> {
        let req = HttpRequest { method: Method::Post, url: TOKEN_URL.into(), headers: vec![("Content-Type".into(), "application/x-www-form-urlencoded".into())], body };
        let r = self.send(&req)?;
        let v: serde_json::Value = serde_json::from_slice(&r.body).unwrap_or(serde_json::Value::Null);
        if (200..300).contains(&r.status) {
            return Ok(v);
        }
        if v["error"].as_str() == Some("invalid_grant") {
            *self.access.lock().unwrap_or_else(|e| e.into_inner()) = None;
            return Err(RemoteError::NeedsSignIn);
        }
        Err(match r.status {
            429 | 500 | 502 | 503 | 504 => RemoteError::Busy,
            401 => RemoteError::NeedsSignIn,
            s => RemoteError::Other(format!("token endpoint HTTP {s}")),
        })
    }

    fn keep_access(&self, v: &serde_json::Value) -> Result<(), RemoteError> {
        let Some(t) = v["access_token"].as_str() else { return Err(RemoteError::Other("the token reply has no access token".into())) };
        let secs = v["expires_in"].as_i64().unwrap_or(3599);
        let until = self.clock.now() + Duration::seconds(secs);
        *self.access.lock().unwrap_or_else(|e| e.into_inner()) = Some((t.to_string(), until));
        Ok(())
    }
}

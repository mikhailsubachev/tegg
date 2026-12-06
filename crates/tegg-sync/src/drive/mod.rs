//! §8: the Drive adapter, the only module that names Drive (AR-04 AC-5). Requests go through the shell's `Transport`
//! (D-2705); the adapter never sleeps or retries (the engine does, §5.11), never follows a redirect, and never formats a
//! token into an error or a `Debug` output (NFR-SEC-01 AC-8).

mod auth;
mod errors;
mod hosts;
mod remote;
mod upload;

pub use auth::{pkce_challenge, DriveAuth, TokenStore};
pub use hosts::allowed_url;
pub use remote::DriveRemote;

/// `encodeURIComponent`: everything but `A–Z a–z 0–9 - _ . ! ~ * ' ( )` is percent-encoded as UTF-8 (§8.1).
pub(crate) fn enc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

/// A form body (`application/x-www-form-urlencoded`).
pub(crate) fn form(pairs: &[(&str, &str)]) -> Vec<u8> {
    pairs.iter().map(|(k, v)| format!("{}={}", enc(k), enc(v))).collect::<Vec<_>>().join("&").into_bytes()
}

/// A response header, by name (case-insensitive).
pub(crate) fn header<'a>(headers: &'a [(String, String)], name: &str) -> Option<&'a str> {
    headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}

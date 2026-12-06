//! §8.4 (D-2722, D-2723): Drive's replies as `RemoteError`.

use crate::remote::RemoteError;
use crate::transport::{HttpResponse, TransportError};

pub(crate) fn transport(e: TransportError) -> RemoteError {
    match e {
        TransportError::Offline | TransportError::Timeout => RemoteError::Offline,
        TransportError::Refused(_) => RemoteError::Other("the request was refused before it was sent".into()),
        TransportError::Other(m) => RemoteError::Other(m),
    }
}

/// `error.errors[0].reason` of a Drive error body.
fn reason(body: &[u8]) -> Option<String> {
    let v: serde_json::Value = serde_json::from_slice(body).ok()?;
    v["error"]["errors"][0]["reason"].as_str().map(str::to_string)
}

/// A reply that isn't 2xx and isn't 401 (the caller refreshes on 401). `changes`: the request read the change list.
pub(crate) fn status(r: &HttpResponse, changes: bool) -> RemoteError {
    match r.status {
        403 => match reason(&r.body).as_deref() {
            Some("rateLimitExceeded") | Some("userRateLimitExceeded") => RemoteError::Busy,
            Some("storageQuotaExceeded") => RemoteError::Full,
            Some(other) => RemoteError::Denied(other.to_string()),
            None => RemoteError::Denied(String::new()),
        },
        404 => RemoteError::NotFound,
        429 | 500 | 502 | 503 | 504 => RemoteError::Busy,
        s if changes && (400..500).contains(&s) => RemoteError::CursorInvalid,
        s if (300..400).contains(&s) => RemoteError::Other(format!("redirect {s} not followed")),
        s => RemoteError::Other(format!("HTTP {s}")),
    }
}

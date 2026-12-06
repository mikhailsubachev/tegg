//! §8.1, §8.3: uploads. ≤ 5 MiB: one multipart create or one media update; larger: a resumable session in 8 MiB
//! chunks, where a `308` continues from its `Range` (CP-10). The bytes go as they are: no line-end, BOM or Unicode change
//! (FR-FMT-07 AC-42).

use super::remote::{json_of, parse_entry, DriveRemote, Req, FIELDS, UPLOAD};
use super::{enc, header, hosts::allowed_url};
use crate::remote::{RemoteEntry, RemoteError, RemoteId};
use crate::transport::Method;

const SIMPLE_MAX: usize = 5 * 1024 * 1024;
const CHUNK: usize = 8 * 1024 * 1024;

/// §8.3: `.md` → `text/markdown`, `.yml` → `application/x-yaml`, anything else `application/octet-stream`.
pub(crate) fn content_type(name: &str) -> &'static str {
    let lower = name.to_lowercase();
    if lower.ends_with(".md") {
        "text/markdown"
    } else if lower.ends_with(".yml") {
        "application/x-yaml"
    } else {
        "application/octet-stream"
    }
}

/// `tegg-` and 24 hex digits of BLAKE3 over the bytes and a counter, never found in the bytes.
fn boundary(bytes: &[u8]) -> String {
    let mut n: u64 = 0;
    loop {
        let nb = n.to_le_bytes();
        let mut src = std::io::Read::chain(bytes, &nb[..]);
        let h = tegg_vault::FileVersion::of_reader(&mut src).map(|v| v.hash).unwrap_or([n as u8; 32]);
        let b = format!("tegg-{}", h[..12].iter().map(|x| format!("{x:02x}")).collect::<String>());
        if !bytes.windows(b.len()).any(|w| w == b.as_bytes()) {
            return b;
        }
        n += 1;
    }
}

pub(crate) fn create(d: &DriveRemote, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
    let meta = serde_json::json!({"name": name, "parents": [parent.0]});
    if bytes.len() > SIMPLE_MAX {
        let start = Req::json(Method::Post, format!("{UPLOAD}/files?uploadType=resumable&fields={}", enc(FIELDS)), &meta);
        return resumable(d, start, name, bytes);
    }
    let b = boundary(bytes);
    let mut body = Vec::with_capacity(bytes.len() + 512);
    body.extend_from_slice(format!("--{b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n").as_bytes());
    body.extend_from_slice(format!("--{b}\r\nContent-Type: {}\r\n\r\n", content_type(name)).as_bytes());
    body.extend_from_slice(bytes);
    body.extend_from_slice(format!("\r\n--{b}--\r\n").as_bytes());
    let req = Req {
        method: Method::Post,
        url: format!("{UPLOAD}/files?uploadType=multipart&fields={}", enc(FIELDS)),
        headers: vec![("Content-Type".into(), format!("multipart/related; boundary={b}"))],
        body,
    };
    parse_entry(&json_of(&d.send(&req, false, None)?)?)
}

pub(crate) fn update(d: &DriveRemote, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
    if bytes.len() > SIMPLE_MAX {
        let start = Req::json(Method::Patch, format!("{UPLOAD}/files/{}?uploadType=resumable&fields={}", enc(&id.0), enc(FIELDS)), &serde_json::json!({}));
        return resumable(d, start, "", bytes);
    }
    // No Content-Type: the file keeps its own type; the body is the bytes.
    let req = Req {
        method: Method::Patch,
        url: format!("{UPLOAD}/files/{}?uploadType=media&fields={}", enc(&id.0), enc(FIELDS)),
        headers: Vec::new(),
        body: bytes.to_vec(),
    };
    parse_entry(&json_of(&d.send(&req, false, None)?)?)
}

/// A resumable session: the start, then `PUT <Location>` chunks with `Content-Range`.
fn resumable(d: &DriveRemote, mut start: Req, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
    let total = bytes.len();
    start.headers.push(("X-Upload-Content-Type".into(), if name.is_empty() { "application/octet-stream".into() } else { content_type(name).into() }));
    start.headers.push(("X-Upload-Content-Length".into(), total.to_string()));
    let r = d.send(&start, false, None)?;
    let Some(location) = header(&r.headers, "location").map(str::to_string) else { return Err(RemoteError::Other("no upload session".into())) };
    if !allowed_url(&location) {
        return Err(RemoteError::Other("the upload session is on a host Tegg doesn't call".into()));
    }
    let mut at = 0usize;
    // Bounded: each round sends at least one byte or ends.
    for _ in 0..(total / CHUNK + 64) {
        let end = (at + CHUNK).min(total);
        let req = Req {
            method: Method::Put,
            url: location.clone(),
            headers: vec![("Content-Range".into(), if total == 0 { "bytes */0".into() } else { format!("bytes {at}-{}/{total}", end - 1) })],
            body: bytes[at..end].to_vec(),
        };
        let r = d.send(&req, false, None)?;
        if r.status == 308 {
            at = match header(&r.headers, "range").and_then(|v| v.rsplit('-').next()).and_then(|n| n.trim().parse::<usize>().ok()) {
                Some(last) => last + 1,
                None => 0,
            };
            if at >= total {
                return Err(RemoteError::Other("the upload session took every byte but didn't finish".into()));
            }
            continue;
        }
        return parse_entry(&json_of(&r)?);
    }
    Err(RemoteError::Other("the upload session doesn't advance".into()))
}

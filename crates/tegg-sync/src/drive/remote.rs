//! §8.1, §8.2: `DriveRemote`, the `Remote` trait over Drive v3's REST API.

use std::sync::Arc;

use super::{enc, errors, hosts::allowed_url, upload, DriveAuth};
use crate::remote::{Account, Change, ChangePage, Cursor, EntryKind, Remote, RemoteEntry, RemoteError, RemoteId, Revision};
use crate::rules::SkippedKind;
use crate::transport::{HttpRequest, HttpResponse, Method, Transport};

pub(crate) const API: &str = "https://www.googleapis.com/drive/v3";
pub(crate) const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3";
/// The fields OC-4 read (item 9: every `.md` had `md5Checksum`).
pub(crate) const FIELDS: &str = "id,name,mimeType,md5Checksum,size,parents,trashed,createdTime,modifiedTime";
const FOLDER_MIME: &str = "application/vnd.google-apps.folder";
const GOOGLE_PREFIX: &str = "application/vnd.google-apps.";

pub struct DriveRemote {
    auth: Arc<DriveAuth>,
    transport: Arc<dyn Transport>,
}

/// One request to send: method, URL, extra headers, body.
pub(crate) struct Req {
    pub method: Method,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Req {
    pub fn get(url: String) -> Req {
        Req { method: Method::Get, url, headers: Vec::new(), body: Vec::new() }
    }
    pub fn json(method: Method, url: String, v: &serde_json::Value) -> Req {
        Req { method, url, headers: vec![("Content-Type".into(), "application/json; charset=UTF-8".into())], body: v.to_string().into_bytes() }
    }
}

/// §8.2: a Drive file resource as a `RemoteEntry`.
pub(crate) fn parse_entry(v: &serde_json::Value) -> Result<RemoteEntry, RemoteError> {
    let id = v["id"].as_str().ok_or_else(|| RemoteError::Other("a file without an id".into()))?;
    let mime = v["mimeType"].as_str().unwrap_or("");
    let kind = if mime == FOLDER_MIME {
        EntryKind::Folder
    } else if let Some(t) = mime.strip_prefix(GOOGLE_PREFIX) {
        EntryKind::Unsyncable(match t {
            "document" => SkippedKind::Doc,
            "spreadsheet" => SkippedKind::Sheet,
            "presentation" => SkippedKind::Slides,
            "form" => SkippedKind::Form,
            "drawing" => SkippedKind::Drawing,
            "shortcut" => SkippedKind::Shortcut,
            _ => SkippedKind::GoogleOther,
        })
    } else {
        EntryKind::File
    };
    let file = kind == EntryKind::File;
    Ok(RemoteEntry {
        id: RemoteId(id.to_string()),
        name: v["name"].as_str().unwrap_or("").to_string(),
        parent: v["parents"][0].as_str().map(|p| RemoteId(p.to_string())),
        size: if file { v["size"].as_str().and_then(|s| s.parse().ok()).or_else(|| v["size"].as_u64()).or(Some(0)) } else { None },
        checksum: if file { v["md5Checksum"].as_str().map(str::to_string) } else { None },
        kind,
        created: v["createdTime"].as_str().unwrap_or("").to_string(),
        modified: v["modifiedTime"].as_str().unwrap_or("").to_string(),
        trashed: v["trashed"].as_bool().unwrap_or(false),
    })
}

pub(crate) fn json_of(r: &HttpResponse) -> Result<serde_json::Value, RemoteError> {
    serde_json::from_slice(&r.body).map_err(|_| RemoteError::Other("Drive's reply isn't JSON".into()))
}

/// `name='…'` inside `q`: `\` and `'` escaped with `\`.
fn q_name(name: &str) -> String {
    name.replace('\\', "\\\\").replace('\'', "\\'")
}

impl DriveRemote {
    pub fn new(auth: Arc<DriveAuth>, transport: Arc<dyn Transport>) -> DriveRemote {
        DriveRemote { auth, transport }
    }

    /// Sends `req` with the access token; a 401 refreshes the token once and repeats (D-2723). `changes`: any other
    /// 4xx is `CursorInvalid` (§8.4). `out`: a 2xx body is streamed there.
    pub(crate) fn send(&self, req: &Req, changes: bool, out: Option<&mut dyn std::io::Write>) -> Result<HttpResponse, RemoteError> {
        if !allowed_url(&req.url) {
            return Err(RemoteError::Other("a host Tegg doesn't call".into()));
        }
        let mut refreshed = false;
        let mut out = out;
        loop {
            let token = self.auth.access(refreshed)?;
            let mut headers = vec![("Authorization".to_string(), format!("Bearer {token}"))];
            headers.extend(req.headers.iter().cloned());
            let http = HttpRequest { method: req.method, url: req.url.clone(), headers, body: req.body.clone() };
            // The body is held until the status is known, so an error reply never lands in `out`.
            let mut buf: Vec<u8> = Vec::new();
            let r = if out.is_some() { self.transport.send_to(&http, &mut buf) } else { self.transport.send(&http) };
            let mut r = r.map_err(errors::transport)?;
            if out.is_some() {
                r.body = buf;
            }
            if r.status == 401 {
                if refreshed {
                    return Err(RemoteError::NeedsSignIn);
                }
                refreshed = true;
                continue;
            }
            if (200..300).contains(&r.status) || r.status == 308 {
                if let (Some(o), true) = (out.as_mut(), r.status != 308) {
                    o.write_all(&r.body).map_err(|e| RemoteError::Other(format!("writing the download: {}", e.kind())))?;
                }
                return Ok(r);
            }
            return Err(errors::status(&r, changes));
        }
    }

    fn entry_of(&self, req: Req) -> Result<RemoteEntry, RemoteError> {
        let r = self.send(&req, false, None)?;
        parse_entry(&json_of(&r)?)
    }

    /// Every page of a `files.list`.
    fn list(&self, q: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        let mut out = Vec::new();
        let mut page: Option<String> = None;
        loop {
            let mut url = format!("{API}/files?q={}&fields={}&pageSize=1000&spaces=drive", enc(q), enc(&format!("nextPageToken,files({FIELDS})")));
            if let Some(p) = &page {
                url.push_str(&format!("&pageToken={}", enc(p)));
            }
            let v = json_of(&self.send(&Req::get(url), false, None)?)?;
            for f in v["files"].as_array().map(Vec::as_slice).unwrap_or(&[]) {
                out.push(parse_entry(f)?);
            }
            match v["nextPageToken"].as_str() {
                Some(p) if !p.is_empty() => page = Some(p.to_string()),
                _ => return Ok(out),
            }
        }
    }
}

impl Remote for DriveRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        let r = self.send(&Req::get(format!("{API}/about?fields={}", enc("user(emailAddress,permissionId)"))), false, None)?;
        let v = json_of(&r)?;
        Ok(Account { email: v["user"]["emailAddress"].as_str().unwrap_or("").into(), account_id: v["user"]["permissionId"].as_str().unwrap_or("").into() })
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        let v = json_of(&self.send(&Req::get(format!("{API}/files/root?fields=id")), false, None)?)?;
        v["id"].as_str().map(|s| RemoteId(s.into())).ok_or_else(|| RemoteError::Other("no root id".into()))
    }
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.entry_of(Req::get(format!("{API}/files/{}?fields={}", enc(&id.0), enc(FIELDS))))
    }
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.list(&format!("'{}' in parents and trashed=false", q_name(&folder.0)))
    }
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.list(&format!("'{}' in parents and trashed=false and mimeType='{FOLDER_MIME}'", q_name(&parent.0)))
    }
    /// §26.1 (D-2824): Drive's Computers are the owned folders with no parent, other than My Drive.
    fn computers(&self) -> Result<Vec<RemoteEntry>, RemoteError> {
        let root = self.root()?;
        let all = self.list(&format!("mimeType='{FOLDER_MIME}' and 'me' in owners and trashed=false"))?;
        Ok(all.into_iter().filter(|e| e.parent.is_none() && e.id != root && !e.trashed).collect())
    }
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        let q = format!("'{}' in parents and name='{}' and trashed=false", q_name(&folder.0), q_name(name));
        let url = format!("{API}/files?q={}&fields={}&spaces=drive", enc(&q), enc(&format!("files({FIELDS})")));
        let v = json_of(&self.send(&Req::get(url), false, None)?)?;
        v["files"].as_array().map(Vec::as_slice).unwrap_or(&[]).iter().map(parse_entry).collect()
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        let v = json_of(&self.send(&Req::get(format!("{API}/changes/startPageToken")), false, None)?)?;
        v["startPageToken"].as_str().map(|s| Cursor(s.into())).ok_or_else(|| RemoteError::Other("no startPageToken".into()))
    }
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        let url = format!(
            "{API}/changes?pageToken={}&spaces=drive&includeRemoved=true&pageSize=1000&fields={}",
            enc(&cursor.0),
            enc(&format!("nextPageToken,newStartPageToken,changes(removed,fileId,file({FIELDS}))"))
        );
        let v = json_of(&self.send(&Req::get(url), true, None)?)?;
        let mut changes = Vec::new();
        for c in v["changes"].as_array().map(Vec::as_slice).unwrap_or(&[]) {
            let id = c["fileId"].as_str().or_else(|| c["file"]["id"].as_str()).unwrap_or("").to_string();
            let entry = if c["removed"].as_bool() == Some(true) || !c["file"].is_object() { None } else { Some(parse_entry(&c["file"])?) };
            changes.push(Change { id: RemoteId(id), entry });
        }
        let cur = |k: &str| v[k].as_str().map(|s| Cursor(s.to_string()));
        Ok(ChangePage { changes, next: cur("nextPageToken"), new_start: cur("newStartPageToken") })
    }
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        let r = self.send(&Req::get(format!("{API}/files/{}?alt=media", enc(&id.0))), false, Some(out))?;
        Ok(r.body.len() as u64)
    }
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        upload::create(self, parent, name, bytes)
    }
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        upload::update(self, id, bytes)
    }
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        let meta = serde_json::json!({"name": name, "mimeType": FOLDER_MIME, "parents": [parent.0]});
        self.entry_of(Req::json(Method::Post, format!("{API}/files?fields={}", enc(FIELDS)), &meta))
    }
    fn move_to(&self, id: &RemoteId, from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        let mut url = format!("{API}/files/{}?fields={}", enc(&id.0), enc(FIELDS));
        if from != to {
            url.push_str(&format!("&addParents={}&removeParents={}", enc(&to.0), enc(&from.0)));
        }
        self.entry_of(Req::json(Method::Patch, url, &serde_json::json!({"name": name})))
    }
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.entry_of(Req::json(Method::Patch, format!("{API}/files/{}?fields={}", enc(&id.0), enc(FIELDS)), &serde_json::json!({"trashed": true})))
    }
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        let mut out = Vec::new();
        let mut page: Option<String> = None;
        loop {
            let mut url = format!("{API}/files/{}/revisions?fields={}&pageSize=1000", enc(&id.0), enc("nextPageToken,revisions(id,modifiedTime,md5Checksum,size)"));
            if let Some(p) = &page {
                url.push_str(&format!("&pageToken={}", enc(p)));
            }
            let v = json_of(&self.send(&Req::get(url), false, None)?)?;
            for r in v["revisions"].as_array().map(Vec::as_slice).unwrap_or(&[]) {
                out.push(Revision {
                    id: r["id"].as_str().unwrap_or("").into(),
                    checksum: r["md5Checksum"].as_str().map(str::to_string),
                    size: r["size"].as_str().and_then(|s| s.parse().ok()),
                    modified: r["modifiedTime"].as_str().unwrap_or("").into(),
                });
            }
            match v["nextPageToken"].as_str() {
                Some(p) if !p.is_empty() => page = Some(p.to_string()),
                _ => return Ok(out),
            }
        }
    }
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        let r = self.send(&Req::get(format!("{API}/files/{}/revisions/{}?alt=media", enc(&id.0), enc(rev))), false, Some(out))?;
        Ok(r.body.len() as u64)
    }
}

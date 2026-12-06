//! §8: the Drive adapter, the only module that names Drive (AR-04 AC-5). Stubs: no behaviour, no requests.

use std::sync::Arc;

use crate::clock::Clock;
use crate::remote::{Account, ChangePage, Cursor, Remote, RemoteEntry, RemoteError, RemoteId, Revision};
use crate::transport::Transport;

fn stub() -> RemoteError {
    RemoteError::Other("tegg-sync: drive adapter not implemented (stub)".into())
}

/// §4: true only for `https:` URLs whose host is exactly `www.googleapis.com` or `oauth2.googleapis.com`, with no user
/// info, no explicit port and no IP literal. Stub: false.
pub fn allowed_url(_url: &str) -> bool {
    false
}

/// base64url(SHA-256), no padding. Stub: empty.
pub fn pkce_challenge(_verifier: &str) -> String {
    String::new()
}

/// §8.5: the refresh token's store (the Android shell: the Keystore; tests: an in-memory one).
pub trait TokenStore: Send + Sync {
    fn get(&self) -> Option<String>;
    fn put(&self, refresh: &str) -> std::io::Result<()>;
    fn clear(&self) -> std::io::Result<()>;
}

pub struct DriveAuth {
    _client_id: String,
    _redirect: String,
    _transport: Arc<dyn Transport>,
    _store: Arc<dyn TokenStore>,
    _clock: Arc<dyn Clock>,
}

impl DriveAuth {
    pub fn new(client_id: String, redirect: String, transport: Arc<dyn Transport>, store: Arc<dyn TokenStore>, clock: Arc<dyn Clock>) -> DriveAuth {
        DriveAuth { _client_id: client_id, _redirect: redirect, _transport: transport, _store: store, _clock: clock }
    }
    pub fn sign_in_url(&self, _verifier: &str, _state: &str) -> String {
        String::new()
    }
    pub fn exchange(&self, _redirect_url: &str, _verifier: &str, _state: &str) -> Result<(), RemoteError> {
        Err(stub())
    }
    pub fn access(&self, _force_refresh: bool) -> Result<String, RemoteError> {
        Err(stub())
    }
    pub fn signed_in(&self) -> bool {
        false
    }
    /// One revoke request, then clear (also when offline).
    pub fn sign_out(&self) -> Result<(), RemoteError> {
        Err(stub())
    }
}

pub struct DriveRemote {
    _auth: Arc<DriveAuth>,
    _transport: Arc<dyn Transport>,
}

impl DriveRemote {
    pub fn new(auth: Arc<DriveAuth>, transport: Arc<dyn Transport>) -> DriveRemote {
        DriveRemote { _auth: auth, _transport: transport }
    }
}

impl Remote for DriveRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        Err(stub())
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        Err(stub())
    }
    fn get(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn children(&self, _folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn folders(&self, _parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn find(&self, _folder: &RemoteId, _name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        Err(stub())
    }
    fn changes(&self, _cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        Err(stub())
    }
    fn download(&self, _id: &RemoteId, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
    fn create(&self, _parent: &RemoteId, _name: &str, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn update(&self, _id: &RemoteId, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn create_folder(&self, _parent: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn move_to(&self, _id: &RemoteId, _from: &RemoteId, _to: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn trash(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn revisions(&self, _id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        Err(stub())
    }
    fn download_revision(&self, _id: &RemoteId, _rev: &str, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
}

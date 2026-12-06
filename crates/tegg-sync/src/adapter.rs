//! §5.1: `DriveSync`, AR-04's `SyncAdapter` named `drive`. Stub: no name, reports nothing.

use std::sync::Arc;

use tegg_vault::SyncAdapter;

use crate::engine::Engine;

pub struct DriveSync {
    _engine: Arc<Engine>,
}

impl DriveSync {
    pub fn new(engine: Arc<Engine>) -> DriveSync {
        DriveSync { _engine: engine }
    }
}

impl SyncAdapter for DriveSync {
    fn name(&self) -> &str {
        ""
    }
}

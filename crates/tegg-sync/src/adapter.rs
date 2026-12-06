//! §5.1: `DriveSync`, AR-04's `SyncAdapter` named `drive`: the engine reports every vault path it writes, renames or
//! deletes to the sink the core gives `start` (AR-04 AC-3, FR-SYN-03 AC-48).

use std::sync::Arc;

use tegg_vault::SyncAdapter;

use crate::engine::Engine;

pub struct DriveSync {
    engine: Arc<Engine>,
}

impl DriveSync {
    pub fn new(engine: Arc<Engine>) -> DriveSync {
        DriveSync { engine }
    }
}

impl SyncAdapter for DriveSync {
    fn name(&self) -> &str {
        "drive"
    }
    fn start(&self, sink: Box<dyn Fn(Vec<String>) + Send + Sync>) {
        self.engine.add_sink(sink);
    }
}

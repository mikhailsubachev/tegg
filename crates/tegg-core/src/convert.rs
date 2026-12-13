//! Slice SM-3 (docs/contracts/standard-markdown-writing.md §5): the vault conversion's check and its answer. The job itself
//! is `JobOp::Convert`. Stubs until the build.

use crate::{Core, CoreError};

/// How many files the conversion would change, and whether to ask about it now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ConvertCheck {
    pub notes: usize,
    pub templates: usize,
    /// Not yet asked about this vault on this Mac, and something to convert.
    pub ask: bool,
}

impl Core {
    /// A dry run of the conversion; waits for the index and writes nothing.
    pub fn convert_check(&self) -> Result<ConvertCheck, CoreError> {
        Ok(ConvertCheck::default())
    }

    /// `Not now`: this vault isn't asked about again on this Mac (D-3198; machine-local, FR-STO-07).
    pub fn convert_dismiss(&self) -> Result<(), CoreError> {
        Ok(())
    }
}

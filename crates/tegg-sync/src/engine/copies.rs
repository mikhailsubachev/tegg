//! §5.6, §5.7, §5.8, §5.9: conflict copies (D5, D14, D16), the groups' copies, the revisions check (CP-9) and the
//! conflict rows with their `keep` actions.

use std::collections::BTreeSet;

use chrono::{DateTime, FixedOffset};
use tegg_vault::{Vault, VaultError};

use super::exec::Run;
use super::plan::{copy_kind, new_record, CopyAct};
use super::scan::DFile;
use super::status::R;
use super::{lock, record_version, ConflictKind, Engine, Keep, SyncConflict};
use crate::remote::RemoteId;
use crate::rules::{conflict_copy_path, dir_of, hex, key, stamp};
use crate::state::Record;

impl Run<'_> {
    /// D5, D14, D16: (1) Drive's bytes into a new local copy, (2) `create()` of it on Drive beside the original; the
    /// update of the original follows in the uploads (§5.6). False when no copy holds Drive's version (the update is
    /// then left for the next run).
    pub(crate) fn copy(&mut self, path: String, c: CopyAct) -> R<bool> {
        if let Some(existing) = &c.existing {
            self.add_row(copy_kind(&path), &path, Some(existing.clone()));
            return Ok(true);
        }
        let bytes = match c.bytes {
            Some(b) => b,
            None => match self.download_bytes(&c.d)? {
                Some(b) => {
                    self.t.downloads += 1;
                    b
                }
                None => return Ok(false),
            },
        };
        let now = self.e.opts.clock.now();
        Ok(self.make_copy(&path, &bytes, None, &now)?.is_some())
    }

    /// §5.9: a group member that isn't at the path becomes the local copy named by its `createdTime`.
    pub(crate) fn group_copy(&mut self, path: &str, m: &DFile) -> R<()> {
        let when = DateTime::parse_from_rfc3339(&m.created).unwrap_or_else(|_| self.e.opts.clock.now());
        if super::class_of(path) != crate::state::Class::Full {
            let c = conflict_copy_path(path, &stamp(&when, self.e.opts.tz), &|x| self.taken.contains(&key(x)));
            self.put(&c, new_record(m, &c, None))?;
            self.add_row(ConflictKind::Both, path, Some(c));
            return Ok(());
        }
        let Some(bytes) = self.download_bytes(m)? else { return Ok(()) };
        self.t.downloads += 1;
        self.make_copy(path, &bytes, Some(m), &when)?;
        Ok(())
    }

    /// D14 in an unfinished first run (contract §23.2, D-2793): Drive's version of `path` is written as a local conflict
    /// copy stamped now, recorded against Drive's file (as a group's copy), with a `Both` row; nothing is sent to Drive.
    pub(crate) fn first_run_copy(&mut self, path: &str, m: &DFile) -> R<()> {
        let Some(bytes) = self.download_bytes(m)? else { return Ok(()) };
        self.t.downloads += 1;
        self.tick(path);
        let now = self.e.opts.clock.now();
        self.make_copy(path, &bytes, Some(m), &now)?;
        Ok(())
    }

    /// Writes `bytes` as a copy of `orig` named at `when`; a group's copy (`member`) keeps pointing to that member,
    /// any other copy is created on Drive beside the original.
    fn make_copy(&mut self, orig: &str, bytes: &[u8], member: Option<&DFile>, when: &DateTime<FixedOffset>) -> R<Option<String>> {
        let st = stamp(when, self.e.opts.tz);
        let c = conflict_copy_path(orig, &st, &|x| self.taken.contains(&key(x)));
        self.taken.insert(key(&c));
        let v = match self.write_local(&c, bytes, None)? {
            Ok(v) => v,
            Err(_) => return Ok(None),
        };
        self.t.copies += 1;
        self.wrote(vec![c.clone()]);
        let local = (hex(&v.hash), v.mtime_ns);
        if let Some(m) = member {
            let mut d = m.clone();
            d.checksum = Some(crate::rules::md5_hex(bytes));
            d.size = bytes.len() as u64;
            self.put(&c, new_record(&d, &c, Some((&local.0, local.1))))?;
            self.add_row(ConflictKind::Both, orig, Some(c.clone()));
            return Ok(Some(c));
        }
        self.add_row(copy_kind(orig), orig, Some(c.clone()));
        if let Some(d) = self.create_file(&c, bytes)? {
            self.hook(super::HookPoint::BeforeRecordSaved(&c))?;
            self.put(&c, new_record(&d, &c, Some((&local.0, local.1))))?;
        }
        Ok(Some(c))
    }

    /// CP-9 (D-2720): each revision strictly between the record's and ours, with neither checksum and not the version
    /// this run already copied, becomes a conflict copy (FR-SYN-20 AC-10).
    pub(crate) fn revisions_check(&mut self, path: &str, id: &RemoteId, prior: Option<&Record>, ours: &str, seen: Option<&str>) -> R<()> {
        let remote = self.e.opts.remote.clone();
        let revs = match self.call(|| remote.revisions(id))? {
            Ok(r) => r,
            Err(_) => return Ok(()),
        };
        let Some(oi) = revs.iter().rposition(|r| r.checksum.as_deref() == Some(ours)) else { return Ok(()) };
        let rc = prior.and_then(|r| r.checksum.clone());
        let start = match revs[..oi].iter().rposition(|r| r.checksum.is_some() && r.checksum == rc) {
            Some(b) => b + 1,
            None => match prior {
                Some(p) => revs[..oi].iter().position(|r| r.modified > p.remote_modified).unwrap_or(oi),
                // No record (D14, D16): the window starts after the version this run copied; without one, there is none.
                None => match revs[..oi].iter().rposition(|r| r.checksum.is_some() && r.checksum.as_deref() == seen) {
                    Some(b) => b + 1,
                    None => oi,
                },
            },
        };
        let mut done: BTreeSet<String> = BTreeSet::new();
        for rv in revs[start..oi].to_vec() {
            let Some(c) = rv.checksum.clone() else { continue };
            if Some(&c) == rc.as_ref() || c == ours || Some(c.as_str()) == seen || !done.insert(c) {
                continue;
            }
            let mut buf: Vec<u8> = Vec::new();
            let got = self.call(|| {
                buf.clear();
                remote.download_revision(id, &rv.id, &mut buf)
            })?;
            if got.is_err() {
                continue;
            }
            self.t.downloads += 1;
            let now = self.e.opts.clock.now();
            self.make_copy(path, &buf, None, &now)?;
        }
        Ok(())
    }

    /// A conflict row (§5.7), once per kind, path and copy; kept in `conflicts.json` at once.
    pub(crate) fn add_row(&mut self, kind: ConflictKind, path: &str, copy: Option<String>) {
        let row = SyncConflict { kind, path: path.to_string(), copy, found_at: self.e.opts.clock.now().to_rfc3339() };
        {
            let mut s = lock(&self.e.shared);
            if s.conflicts.iter().any(|c| c.kind == row.kind && c.path == row.path && c.copy == row.copy) {
                return;
            }
            s.conflicts.push(row.clone());
        }
        self.new_rows.push(row);
        self.e.save_conflicts();
    }

    /// Rows whose files are gone leave (§5.7): `Both` when either file is gone, `Deleted*` when its file is.
    pub(crate) fn prune_rows(&mut self) {
        prune(self.e, self.vault);
    }
}

fn exists(vault: &Vault, path: &str) -> bool {
    vault.stat(path).ok().flatten().is_some()
}

fn prune(e: &Engine, vault: &Vault) {
    let changed = {
        let mut s = lock(&e.shared);
        let before = s.conflicts.len();
        s.conflicts.retain(|c| match c.kind {
            ConflictKind::Both => exists(vault, &c.path) && c.copy.as_deref().is_none_or(|p| exists(vault, p)),
            ConflictKind::DeletedElsewhere | ConflictKind::DeletedHere => exists(vault, &c.path),
            ConflictKind::Settings => true,
        });
        s.conflicts.len() != before
    };
    if changed {
        e.save_conflicts();
    }
}

/// §5.7: `Keep::Row` drops a D7/D9 row; `Keep::Copy` writes a settings copy over its file (checked against the
/// record's version), `Keep::File` keeps the file; both move the copy to `.trash/` and remove empty stamp folders.
pub(crate) fn keep(e: &Engine, vault: &Vault, path: &str, keep: Keep) -> Result<(), VaultError> {
    match keep {
        Keep::Row => {
            {
                let mut s = lock(&e.shared);
                let before = s.conflicts.len();
                s.conflicts.retain(|c| !(matches!(c.kind, ConflictKind::DeletedElsewhere | ConflictKind::DeletedHere) && (c.path == path || c.copy.as_deref() == Some(path))));
                if s.conflicts.len() == before {
                    return Err(VaultError::NotFound);
                }
            }
            e.save_conflicts();
            Ok(())
        }
        Keep::File | Keep::Copy => {
            let row = lock(&e.shared).conflicts.iter().find(|c| c.kind == ConflictKind::Settings && (c.copy.as_deref() == Some(path) || c.path == path)).cloned();
            let Some(row) = row else { return Err(VaultError::NotFound) };
            let Some(copy) = row.copy.clone() else { return Err(VaultError::NotFound) };
            if keep == Keep::Copy {
                let (bytes, _) = vault.read(&copy)?;
                let rec = lock(&e.shared).snap.records.get(&row.path).cloned();
                let base = match rec.as_ref().and_then(record_version) {
                    Some(b) => b,
                    None => vault.version(&row.path)?.ok_or(VaultError::NotFound)?,
                };
                vault.write(&row.path, &bytes, Some(&base))?;
            }
            let cv = vault.version(&copy)?.ok_or(VaultError::NotFound)?;
            vault.trash_checked(&copy, &cv)?;
            let mut dir = dir_of(&copy).to_string();
            while dir.starts_with(".tegg/conflicts") && vault.remove_empty_dir(&dir) {
                dir = dir_of(&dir).to_string();
            }
            lock(&e.shared).conflicts.retain(|c| !(c.kind == ConflictKind::Settings && c.copy.as_deref() == Some(copy.as_str())));
            e.save_conflicts();
            e.report(vec![row.path.clone(), copy]);
            Ok(())
        }
    }
}

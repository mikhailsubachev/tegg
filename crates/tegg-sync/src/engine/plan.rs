//! §5.5, §5.6, §5.9: pairing the two sides by key and the decision table (RA22, D1…D17), as steps in their order.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use tegg_format::nfc;
use tegg_vault::FileVersion;

use super::exec::Run;
use super::scan::{read_info, stat_same, DEnt, DFile, LFile, LInfo, Paths};
use super::{class_of, record_version, ConflictKind, RunMode};
use crate::remote::RemoteId;
use crate::rules::{dir_of, is_copy_name_of, join, key, name_of};
use crate::state::{Class, Record};

/// A Drive move applied on the phone (CP-5): `local` when the phone holds the file.
pub(crate) struct LMove {
    pub from: String,
    pub to: String,
    pub rec: Record,
    pub local: bool,
}

/// D3, D7, D12, and `allAttachments`: a download to `path` with `base`.
pub(crate) struct Down {
    pub path: String,
    pub d: DFile,
    pub base: Option<FileVersion>,
    pub row: Option<ConflictKind>,
}

/// D5, D14, D16: Drive's version of `path` becomes a conflict copy, unless `existing` already holds it.
pub(crate) struct CopyAct {
    pub path: String,
    pub d: DFile,
    pub existing: Option<String>,
    /// Drive's bytes, when a refused download already has them.
    pub bytes: Option<Vec<u8>>,
}

/// §5.9: another member of a group becomes a local copy of `path`.
pub(crate) struct GroupAct {
    pub path: String,
    pub member: DFile,
}

pub(crate) enum UpKind {
    Update(DFile),
    /// D9, D11; `find` first for D11.
    Create { find: bool },
}

/// D2, D5's update, D9, D11.
pub(crate) struct Up {
    pub path: String,
    pub kind: UpKind,
    pub prior: Option<Record>,
    pub row: Option<ConflictKind>,
    /// The Drive checksum this run already keeps as a copy (left out of the revisions check, CP-9).
    pub seen: Option<String>,
}

/// A phone move (or `object_trash`) of a recorded file, applied on Drive.
pub(crate) struct PMove {
    pub from: String,
    pub to: String,
    pub rec: Record,
    /// The moved file's stat (a rename keeps its mtime).
    pub stat: (i128, u64),
}

/// D6 (trash on Drive) and D8 (delete on the phone).
pub(crate) struct Gone {
    pub path: String,
    pub rec: Record,
}

pub(crate) enum RecOp {
    Put(String, Record),
    Drop(String),
}

#[derive(Default)]
pub(crate) struct Plan {
    pub moves: Vec<LMove>,
    pub downs: Vec<Down>,
    pub copies: Vec<CopyAct>,
    pub groups: Vec<GroupAct>,
    /// D14 while the first run is unfinished (D-2793): Drive's version becomes a local copy (no Drive writes).
    pub first_copies: Vec<GroupAct>,
    pub ups: Vec<Up>,
    pub pmoves: Vec<PMove>,
    pub trashes: Vec<Gone>,
    pub deletes: Vec<Gone>,
    pub recs: Vec<RecOp>,
}

impl Plan {
    /// The planned transfers (§5.13's first `remaining`).
    pub(crate) fn transfers(&self) -> usize {
        self.downs.len() + self.copies.iter().filter(|c| c.existing.is_none()).count() * 2 + self.groups.len() + self.first_copies.len() + self.ups.len() + self.pmoves.len() + self.trashes.len()
    }
}

enum L {
    Absent,
    Same,
    Changed(LInfo),
    New(LInfo),
}

/// A record for `d` at `path`, with the phone file's hash when it holds one.
pub(crate) fn new_record(d: &DFile, path: &str, info: Option<(&str, i128)>) -> Record {
    Record {
        id: d.id.clone(),
        parent: Some(d.parent.clone()),
        remote_name: d.name.clone(),
        checksum: d.checksum.clone(),
        size: d.size,
        remote_modified: d.modified.clone(),
        created: d.created.clone(),
        hash: info.map(|i| i.0.to_string()),
        mtime: info.map(|i| i.1 as i64),
        class: class_of(path),
    }
}

/// The stem of a file name (without its extension).
fn stem(name: &str) -> &str {
    match name.rsplit_once('.') {
        Some((s, _)) if !s.is_empty() => s,
        _ => name,
    }
}

/// Whether `c` is a conflict copy's path of `p` (§5.6; under `.tegg/`, D-2715).
pub(crate) fn is_copy_of(c: &str, p: &str) -> bool {
    if let Some(rest) = p.strip_prefix(".tegg/") {
        return c.strip_prefix(".tegg/conflicts/").and_then(|x| x.split_once('/')).is_some_and(|(_, r)| key(r) == key(rest));
    }
    key(dir_of(c)) == key(dir_of(p)) && is_copy_name_of(name_of(c), stem(name_of(p)))
}

/// The row kind of a copy of `path`: `Settings` under `.tegg/` (§5.7).
pub(crate) fn copy_kind(path: &str) -> ConflictKind {
    if path.starts_with(".tegg/") {
        ConflictKind::Settings
    } else {
        ConflictKind::Both
    }
}

struct Slot {
    key: String,
    path: String,
    rec: Option<Record>,
    loc: Option<LFile>,
    drive: Option<DFile>,
    dchanged: bool,
    extras: Vec<DFile>,
}

impl Run<'_> {
    fn info(&self, cache: &mut BTreeMap<String, Option<LInfo>>, k: &str, l: &LFile) -> Option<LInfo> {
        cache.entry(k.to_string()).or_insert_with(|| read_info(self.vault, &l.path)).clone()
    }

    /// Pairs the two sides and decides each path (§5.5). `old` and `new` are the folder paths before and after this
    /// run's remote view.
    pub(crate) fn plan(&mut self, dents: &BTreeMap<RemoteId, DEnt>, old: &Paths, new: &Paths, mut local: BTreeMap<String, LFile>) -> Plan {
        let mode = self.mode;
        let can_down = mode != RunMode::UploadOnly;
        let can_write = self.writes;
        let mut plan = Plan::default();
        let mut cache: BTreeMap<String, Option<LInfo>> = BTreeMap::new();

        // Records by key, then the remote moves of recorded ids (CP-5).
        let mut prec: BTreeMap<String, (String, Record)> = self.recs.iter().map(|(p, r)| (key(p), (p.clone(), r.clone()))).collect();
        let mut claimed: BTreeSet<RemoteId> = BTreeSet::new();
        let mut drive_of: BTreeMap<String, DFile> = BTreeMap::new();
        let mut blocked: BTreeSet<String> = BTreeSet::new();
        let mut rekeys: Vec<(String, String, String, Record)> = Vec::new();
        let mut targets: BTreeSet<String> = BTreeSet::new();
        for (k, (p, r)) in &prec {
            let Some(de) = dents.get(&r.id) else { continue };
            let oldp = r.parent.as_ref().and_then(|par| old.dir(par).or_else(|| new.dir(par))).map(|d| join(d, &nfc(&r.remote_name)));
            let target = match &oldp {
                Some(o) if key(o) != *k => join(dir_of(&de.path), name_of(p)),
                _ => de.path.clone(),
            };
            if target == *p {
                claimed.insert(r.id.clone());
                drive_of.insert(k.clone(), de.f.clone());
                continue;
            }
            if mode == RunMode::UploadOnly {
                claimed.insert(r.id.clone());
                drive_of.insert(k.clone(), de.f.clone());
                blocked.insert(k.clone());
                continue;
            }
            let tk = key(&target);
            let collide = tk != *k && (prec.contains_key(&tk) || local.contains_key(&tk) || targets.contains(&tk));
            if collide {
                // Read as deleted at `p` and new at `target` (§5.6's fallback).
                continue;
            }
            claimed.insert(r.id.clone());
            targets.insert(tk.clone());
            let mut nr = r.clone();
            nr.parent = Some(de.f.parent.clone());
            nr.remote_name = de.f.name.clone();
            nr.class = class_of(&target);
            drive_of.insert(tk.clone(), de.f.clone());
            rekeys.push((k.clone(), tk, target, nr));
        }
        for (k, tk, target, nr) in rekeys {
            let Some((from, _)) = prec.remove(&k) else { continue };
            let lf = local.remove(&k);
            plan.moves.push(LMove { from: from.clone(), to: target.clone(), rec: nr.clone(), local: lf.is_some() });
            // The phone file is read where it still is (the move runs first).
            if let Some(l) = lf {
                local.insert(tk.clone(), l);
            }
            prec.insert(tk, (target, nr));
        }

        // Remote files no record claims, by key, oldest first (§5.9).
        let mut orphans: BTreeMap<String, Vec<DFile>> = BTreeMap::new();
        let mut orphan_path: BTreeMap<String, String> = BTreeMap::new();
        for (id, de) in dents {
            if claimed.contains(id) {
                continue;
            }
            let k = key(&de.path);
            orphan_path.entry(k.clone()).or_insert_with(|| de.path.clone());
            orphans.entry(k).or_default().push(de.f.clone());
        }
        for v in orphans.values_mut() {
            v.sort_by(|a, b| (&a.created, &a.id).cmp(&(&b.created, &b.id)));
        }

        // Phone moves: a recorded path gone while a new local path has its hash (CP-5).
        let mut handled: BTreeSet<String> = BTreeSet::new();
        if can_write {
            let gone: Vec<String> = prec
                .iter()
                .filter(|(k, (_, r))| r.hash.is_some() && !local.contains_key(*k) && !blocked.contains(*k) && drive_of.get(*k).is_some_and(|d| d.checksum == r.checksum))
                .map(|(k, _)| k.clone())
                .collect();
            if !gone.is_empty() {
                let mut by_hash: BTreeMap<String, VecDeque<String>> = BTreeMap::new();
                let fresh: Vec<(String, LFile)> =
                    local.iter().filter(|(k, _)| prec.get(*k).is_none_or(|(_, r)| r.hash.is_none()) && !orphans.contains_key(*k)).map(|(k, l)| (k.clone(), l.clone())).collect();
                for (k, l) in fresh {
                    if let Some(i) = self.info(&mut cache, &k, &l) {
                        by_hash.entry(i.hash).or_default().push_back(k);
                    }
                }
                for k in gone {
                    let Some((p, r)) = prec.get(&k).cloned() else { continue };
                    let Some(k2) = r.hash.as_ref().and_then(|h| by_hash.get_mut(h)).and_then(|q| q.pop_front()) else { continue };
                    let Some(l) = local.get(&k2) else { continue };
                    plan.pmoves.push(PMove { from: p, to: l.path.clone(), rec: r, stat: l.stat });
                    handled.insert(k);
                    handled.insert(k2);
                }
            }
        }

        // The slots.
        let mut keys: BTreeSet<String> = prec.keys().cloned().collect();
        keys.extend(local.keys().cloned());
        keys.extend(orphans.keys().cloned());
        let mut slots: Vec<Slot> = Vec::new();
        for k in keys {
            // A phone move's old path keeps the Drive files no record claims there (another member of its group).
            let moved = handled.contains(&k);
            if moved && !orphans.contains_key(&k) {
                continue;
            }
            let rec = if moved { None } else { prec.get(&k).cloned() };
            let loc = if moved { None } else { local.get(&k).cloned() };
            let mut orph = orphans.remove(&k).unwrap_or_default();
            let (drive, dchanged, extras) = match &rec {
                Some((_, r)) => {
                    if let Some(d) = drive_of.get(&k) {
                        let ch = d.checksum != r.checksum;
                        (Some(d.clone()), ch, orph)
                    } else if !orph.is_empty() {
                        let d = orph.remove(0);
                        let ch = d.checksum != r.checksum;
                        (Some(d), ch, orph)
                    } else {
                        (None, false, orph)
                    }
                }
                None if orph.is_empty() => (None, false, orph),
                None => {
                    let d = orph.remove(0);
                    (Some(d), true, orph)
                }
            };
            let path = rec.as_ref().map(|(p, _)| p.clone()).or_else(|| loc.as_ref().map(|l| l.path.clone())).or_else(|| orphan_path.get(&k).cloned()).unwrap_or_default();
            slots.push(Slot { key: k, path, rec: rec.map(|(_, r)| r), loc, drive, dchanged, extras });
        }

        // Group members: a local copy that a killed run already wrote is taken as that member's copy (§5.9).
        let mut taken_local: BTreeSet<String> = BTreeSet::new();
        if can_down {
            let unrecorded: Vec<(String, LFile)> = slots.iter().filter(|s| s.rec.is_none()).filter_map(|s| s.loc.clone().map(|l| (s.key.clone(), l))).collect();
            for s in slots.iter_mut() {
                let mut rest = Vec::new();
                for m in std::mem::take(&mut s.extras) {
                    let found = unrecorded.iter().find(|(k, l)| {
                        !taken_local.contains(k) && is_copy_of(&l.path, &s.path) && {
                            let i = cache.entry(k.clone()).or_insert_with(|| read_info(self.vault, &l.path)).clone();
                            i.is_some_and(|i| m.same(&i.md5, i.size))
                        }
                    });
                    match found {
                        Some((k, l)) => {
                            let i = cache.get(k).cloned().flatten();
                            plan.recs.push(RecOp::Put(l.path.clone(), new_record(&m, &l.path, i.as_ref().map(|i| (i.hash.as_str(), i.mtime)))));
                            taken_local.insert(k.clone());
                        }
                        None => rest.push(m),
                    }
                }
                s.extras = rest;
            }
        }

        for s in slots {
            if taken_local.contains(&s.key) {
                continue;
            }
            if can_down {
                for m in &s.extras {
                    plan.groups.push(GroupAct { path: s.path.clone(), member: m.clone() });
                }
            }
            let p = s.path.clone();
            let lstate = match (&s.rec, &s.loc) {
                (Some(r), Some(l)) if r.hash.is_some() => {
                    if stat_same(r, l) {
                        L::Same
                    } else {
                        match self.info(&mut cache, &s.key, l) {
                            Some(i) if Some(&i.hash) == r.hash.as_ref() => {
                                let mut nr = r.clone();
                                nr.mtime = Some(i.mtime as i64);
                                plan.recs.push(RecOp::Put(p.clone(), nr));
                                L::Same
                            }
                            Some(i) => L::Changed(i),
                            None => continue,
                        }
                    }
                }
                (_, Some(l)) => match self.info(&mut cache, &s.key, l) {
                    Some(i) => L::New(i),
                    None => continue,
                },
                (_, None) => L::Absent,
            };
            let upload_ok = can_write && !blocked.contains(&s.key);
            match (&s.rec, lstate) {
                (Some(r), L::Same) => match &s.drive {
                    Some(d) if !s.dchanged => {
                        if d.id != r.id {
                            let mut nr = new_record(d, &p, None);
                            nr.hash = r.hash.clone();
                            nr.mtime = r.mtime;
                            plan.recs.push(RecOp::Put(p, nr));
                        }
                    }
                    Some(d) => {
                        if can_down {
                            plan.downs.push(Down { path: p, d: d.clone(), base: record_version(r), row: None });
                        }
                    }
                    None => {
                        if can_down {
                            plan.deletes.push(Gone { path: p, rec: r.clone() });
                        }
                    }
                },
                (Some(r), L::Changed(i)) => match &s.drive {
                    Some(d) if !s.dchanged => {
                        if upload_ok {
                            plan.ups.push(Up { path: p, kind: UpKind::Update(d.clone()), prior: Some(r.clone()), row: None, seen: None });
                        }
                    }
                    Some(d) if d.same(&i.md5, i.size) => {
                        plan.recs.push(RecOp::Put(p.clone(), new_record(d, &p, Some((&i.hash, i.mtime)))));
                    }
                    Some(d) => {
                        if can_down && upload_ok {
                            self.d5(&mut plan, &prec, &local, &mut cache, &p, d, Some(r.clone()));
                        }
                    }
                    None => {
                        if can_down && upload_ok {
                            plan.ups.push(Up { path: p, kind: UpKind::Create { find: false }, prior: Some(r.clone()), row: Some(ConflictKind::DeletedElsewhere), seen: None });
                        }
                    }
                },
                (Some(r), L::Absent) if r.hash.is_some() => match &s.drive {
                    Some(d) if !s.dchanged => {
                        if upload_ok {
                            let mut nr = r.clone();
                            nr.id = d.id.clone();
                            plan.trashes.push(Gone { path: p, rec: nr });
                        }
                    }
                    Some(d) => {
                        if can_down {
                            plan.downs.push(Down { path: p, d: d.clone(), base: None, row: Some(ConflictKind::DeletedHere) });
                        }
                    }
                    None => plan.recs.push(RecOp::Drop(p)),
                },
                // D15: a file the phone doesn't hold: its record follows Drive.
                (Some(r), L::Absent) => match &s.drive {
                    Some(d) => {
                        let want_class = class_of(&p);
                        if want_class == Class::Full {
                            if can_down {
                                plan.downs.push(Down { path: p, d: d.clone(), base: None, row: None });
                            }
                        } else if d.id != r.id || d.checksum != r.checksum || d.size != r.size || r.class != want_class || Some(&d.parent) != r.parent.as_ref() || d.name != r.remote_name {
                            plan.recs.push(RecOp::Put(p.clone(), new_record(d, &p, None)));
                        }
                    }
                    None => plan.recs.push(RecOp::Drop(p)),
                },
                (_, L::New(i)) => match &s.drive {
                    None => {
                        if upload_ok {
                            plan.ups.push(Up { path: p, kind: UpKind::Create { find: true }, prior: None, row: None, seen: None });
                        }
                    }
                    Some(d) if d.same(&i.md5, i.size) => {
                        plan.recs.push(RecOp::Put(p.clone(), new_record(d, &p, Some((&i.hash, i.mtime)))));
                    }
                    Some(d) => {
                        if can_down && upload_ok {
                            self.d5(&mut plan, &prec, &local, &mut cache, &p, d, None);
                        } else if can_down && !self.pairing.first_run_done && s.rec.is_none() {
                            // D14 in an unfinished first run (contract §23.2): a local copy now, the upload later.
                            plan.first_copies.push(GroupAct { path: p, member: d.clone() });
                        }
                    }
                },
                (None, L::Absent) => {
                    if let Some(d) = &s.drive {
                        if class_of(&p) == Class::Full {
                            if can_down {
                                plan.downs.push(Down { path: p, d: d.clone(), base: None, row: None });
                            }
                        } else {
                            plan.recs.push(RecOp::Put(p.clone(), new_record(d, &p, None)));
                        }
                    }
                }
                (None, L::Same | L::Changed(_)) => {}
            }
        }
        plan
    }

    /// D5, D14, D16 with other bytes: a conflict copy of Drive's version, unless one already holds it (a killed run's), then
    /// the update of Drive's file with the phone's bytes (§5.6).
    #[allow(clippy::too_many_arguments)]
    fn d5(&self, plan: &mut Plan, prec: &BTreeMap<String, (String, Record)>, local: &BTreeMap<String, LFile>, cache: &mut BTreeMap<String, Option<LInfo>>, p: &str, d: &DFile, prior: Option<Record>) {
        let mut existing = prec.values().find(|(cp, r)| is_copy_of(cp, p) && r.checksum.is_some() && r.checksum == d.checksum).map(|(cp, _)| cp.clone());
        if existing.is_none() {
            for (k, l) in local {
                if prec.contains_key(k) || !is_copy_of(&l.path, p) {
                    continue;
                }
                let i = cache.entry(k.clone()).or_insert_with(|| read_info(self.vault, &l.path)).clone();
                if i.is_some_and(|i| d.same(&i.md5, i.size)) {
                    existing = Some(l.path.clone());
                    break;
                }
            }
        }
        plan.copies.push(CopyAct { path: p.to_string(), d: d.clone(), existing, bytes: None });
        plan.ups.push(Up { path: p.to_string(), kind: UpKind::Update(d.clone()), prior, row: None, seen: d.checksum.clone() });
    }
}


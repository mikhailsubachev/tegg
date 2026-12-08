#!/usr/bin/env node
// OC-4, the owner's Drive API check before slice AND-4 (D-2700; guide: qa/manual/and-4-oc4-guide.md).
// A manual tool for the owner only: no gate runs it, the app never imports it, and it is not part of any build.
// It talks only to www.googleapis.com and oauth2.googleapis.com, like AND-4's transport (D-2705).
//
// Config (never in the repository, D-2701): ~/.config/tegg/oc4.json, mode 600:
//   { "androidClientId": "…apps.googleusercontent.com",
//     "desktopClientId": "…", "desktopClientSecret": "…" }      (desktop: only for the fallback of item 1)
// The refresh token is kept in ~/.config/tegg/oc4-token.json (mode 600) and is never printed.
//
//   node tools/oc4/drive-check.mjs signin [--desktop]
//   node tools/oc4/drive-check.mjs refresh
//   node tools/oc4/drive-check.mjs folder    --name Tegg-OC4
//   node tools/oc4/drive-check.mjs audit     --folder <id>
//   node tools/oc4/drive-check.mjs mark
//   node tools/oc4/drive-check.mjs changes   --folder <id>
//   node tools/oc4/drive-check.mjs revisions --folder <id> --path Pages/Name.md
//   node tools/oc4/drive-check.mjs dup       --folder <id> --path Pages/Name.md
//   node tools/oc4/drive-check.mjs signout
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const DIR = join(homedir(), '.config/tegg');
const CONFIG = join(DIR, 'oc4.json');
const TOKEN = join(DIR, 'oc4-token.json');
const STATE = join(DIR, 'oc4-state.json');
const SCOPE = 'https://www.googleapis.com/auth/drive';
const ANDROID_REDIRECT = 'app.tegg.preview:/oauth2redirect';
const API = 'https://www.googleapis.com/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';

const die = (msg) => { console.error(`drive-check: ${msg}`); process.exit(1); };
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const writePrivate = (p, v) => { mkdirSync(DIR, { recursive: true }); writeFileSync(p, JSON.stringify(v, null, 2), { mode: 0o600 }); chmodSync(p, 0o600); };
const b64url = (b) => b.toString('base64url');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

function config() {
  const c = readJson(CONFIG);
  if (!c?.androidClientId) die(`no androidClientId in ${CONFIG} (guide step A5)`);
  return c;
}

async function tokenRequest(form) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(form) });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}

function clientForm(t, c) {
  return t.client === 'desktop'
    ? { client_id: c.desktopClientId, client_secret: c.desktopClientSecret }
    : { client_id: c.androidClientId };
}

async function signin() {
  const c = config();
  const desktop = process.argv.includes('--desktop');
  if (desktop && !(c.desktopClientId && c.desktopClientSecret)) die('no desktopClientId / desktopClientSecret in oc4.json');
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const state = b64url(randomBytes(12));
  let redirect = ANDROID_REDIRECT;
  let server;
  let codeFromLoopback;
  if (desktop) {
    codeFromLoopback = new Promise((resolve) => {
      server = createServer((req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        res.end('Done. You can close this tab and return to the terminal.');
        resolve(u);
      }).listen(0, '127.0.0.1');
    });
    await new Promise((r) => server.once('listening', r));
    redirect = `http://127.0.0.1:${server.address().port}`;
  }
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: desktop ? c.desktopClientId : c.androidClientId, redirect_uri: redirect, response_type: 'code',
    scope: SCOPE, code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', state,
  }).toString();
  console.log(`\nOpen this address in Chrome (${desktop ? 'Desktop client, loopback redirect' : 'Android client, custom-scheme redirect'}):\n\n${auth}\n`);
  let back;
  if (desktop) back = await codeFromLoopback;
  else {
    console.log('If Google shows an error page instead of the consent screen, copy its error text into the guide (item 1) and stop here.');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const pasted = (await rl.question('Paste the app.tegg.preview:/oauth2redirect?… address, or just its code (guide step B3): ')).trim();
    rl.close();
    // Accept the whole address, a copied `location:` header line, or the bare code (`4/0A…`).
    const q = pasted.includes('?') ? pasted.slice(pasted.indexOf('?') + 1) : pasted.includes('code=') ? pasted : `code=${encodeURIComponent(pasted)}&state=${state}`;
    back = new URL(`https://redirect.invalid/?${q.replace(/["'\s]/g, '')}`);
    if (!back.searchParams.get('code') && !back.searchParams.get('error')) die('no code= found in what was pasted');
  }
  server?.close();
  if (back.searchParams.get('error')) die(`Google answered error=${back.searchParams.get('error')}`);
  if (back.searchParams.get('state') !== state) die('the state value does not match; start again');
  const t = { client: desktop ? 'desktop' : 'android' };
  const r = await tokenRequest({ ...clientForm(t, c), code: back.searchParams.get('code'), code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
  if (!r.ok) die(`token exchange failed: HTTP ${r.status} ${r.body.error ?? ''} ${r.body.error_description ?? ''}`);
  writePrivate(TOKEN, { ...t, refresh: r.body.refresh_token, signedInAt: new Date().toISOString() });
  console.log(`\nItem 1: sign-in worked with the ${t.client} client.`);
  console.log(`  scope granted: ${r.body.scope}`);
  console.log(`  refresh token received: ${r.body.refresh_token ? 'yes' : 'NO'}`);
  console.log(`  refresh_token_expires_in: ${r.body.refresh_token_expires_in ?? 'not given'}  (item 2)`);
  console.log(`  access token expires_in: ${r.body.expires_in} s  (item 3)`);
}

let access;
async function accessToken() {
  if (access) return access;
  const t = readJson(TOKEN);
  if (!t?.refresh) die('not signed in; run `signin` first');
  const r = await tokenRequest({ ...clientForm(t, config()), refresh_token: t.refresh, grant_type: 'refresh_token' });
  if (!r.ok) die(`refresh failed: HTTP ${r.status} ${r.body.error ?? ''} ${r.body.error_description ?? ''} (signed in ${t.signedInAt})`);
  access = r.body.access_token;
  return access;
}

async function refresh() {
  const t = readJson(TOKEN);
  await accessToken();
  const days = ((Date.now() - Date.parse(t.signedInAt)) / 86_400_000).toFixed(1);
  console.log(`Item 2: the refresh token still works ${days} days after sign-in (${t.signedInAt}, ${t.client} client).`);
}

async function api(path, params = {}, init = {}) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await accessToken()}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${JSON.stringify(body.error?.errors?.[0] ?? body.error ?? body)}`);
  return body;
}

const FIELDS = 'id,name,mimeType,md5Checksum,size,parents,trashed,version,modifiedTime,createdTime';

async function children(id) {
  const out = [];
  let pageToken;
  do {
    const b = await api('/files', { q: `'${id}' in parents and trashed=false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: '1000', ...(pageToken ? { pageToken } : {}) });
    out.push(...b.files);
    pageToken = b.nextPageToken;
  } while (pageToken);
  return out;
}

async function walk(root) {
  const files = [];
  const queue = [[root, '']];
  while (queue.length) {
    const [id, prefix] = queue.shift();
    for (const f of await children(id)) {
      const path = prefix + f.name;
      if (f.mimeType === FOLDER) queue.push([f.id, `${path}/`]);
      files.push({ ...f, path });
    }
  }
  return files;
}

const folderArg = () => arg('--folder') ?? die('--folder <Drive folder id> is needed (guide step C3)');

async function audit() {
  const files = await walk(folderArg());
  const plain = files.filter((f) => f.mimeType !== FOLDER);
  const md = plain.filter((f) => f.name.endsWith('.md'));
  const google = plain.filter((f) => f.mimeType.startsWith('application/vnd.google-apps.'));
  const tmp = plain.filter((f) => f.name.endsWith('.tegg-tmp'));
  const dot = files.filter((f) => f.path.split('/').some((p) => p.startsWith('.')));
  const byPath = new Map();
  for (const f of plain) byPath.set(f.path, (byPath.get(f.path) ?? 0) + 1);
  const dups = [...byPath].filter(([, n]) => n > 1);
  console.log(`folders ${files.length - plain.length}, files ${plain.length}, .md ${md.length}`);
  console.log(`Item 9: .md files without md5Checksum: ${md.filter((f) => !f.md5Checksum).length} of ${md.length}`);
  console.log(`hidden paths (.tegg/, .trash/ …) on Drive: ${dot.length}`);
  console.log(`Item 6: .tegg-tmp files on Drive: ${tmp.length}${tmp.length ? ` (${tmp.map((f) => f.path).join(', ')})` : ''}`);
  console.log(`Google Docs/Sheets/shortcuts: ${google.length}`);
  console.log(`paths held by more than one Drive file: ${dups.length}${dups.length ? ` (${dups.map(([p, n]) => `${p} ×${n}`).join(', ')})` : ''}`);
}

async function mark() {
  const b = await api('/changes/startPageToken');
  writePrivate(STATE, { pageToken: b.startPageToken, markedAt: new Date().toISOString() });
  console.log(`Marked at ${new Date().toISOString()}. Now do the step on the Mac, wait until Drive shows it uploaded, then run \`changes\`.`);
}

async function pathOf(id, root, cache) {
  if (id === root) return '';
  if (cache.has(id)) return cache.get(id);
  const f = await api(`/files/${id}`, { fields: 'id,name,parents' }).catch(() => null);
  let p = null;
  if (f?.parents?.length) {
    const parent = await pathOf(f.parents[0], root, cache);
    p = parent === null ? null : parent + f.name + '/';
  }
  cache.set(id, p);
  return p;
}

async function changes() {
  const root = folderArg();
  const s = readJson(STATE) ?? die('run `mark` first');
  const cache = new Map();
  let pageToken = s.pageToken;
  const rows = [];
  while (pageToken) {
    const b = await api('/changes', { pageToken, spaces: 'drive', includeRemoved: 'true', pageSize: '1000', fields: `nextPageToken,newStartPageToken,changes(changeType,time,removed,fileId,file(${FIELDS}))` });
    for (const ch of b.changes) {
      const f = ch.file;
      let where = 'outside the vault folder';
      if (ch.removed || !f) where = 'removed (folder unknown)';
      else if (f.parents?.length) {
        const parent = await pathOf(f.parents[0], root, cache);
        if (parent !== null) where = parent + f.name;
      }
      if (where === 'outside the vault folder') continue;
      rows.push({ time: ch.time, id: ch.fileId.slice(0, 10), path: where, trashed: f?.trashed ?? '', removed: ch.removed, md5: f?.md5Checksum?.slice(0, 8) ?? '', version: f?.version ?? '', created: f?.createdTime ?? '' });
    }
    pageToken = b.nextPageToken;
  }
  console.log(`Changes in the vault folder since ${s.markedAt}: ${rows.length}`);
  console.table(rows);
  console.log('Items 4 and 5: the same id with a new md5 = an update in place; a new id plus the old id trashed or removed = a delete and a create; a .tegg-tmp name that becomes the note = a temp file renamed.');
}

async function fileAt(root, path) {
  const parts = path.split('/');
  let id = root;
  let f;
  for (const name of parts) {
    const hit = (await children(id)).filter((c) => c.name === name);
    if (hit.length === 0) die(`no ${path} on Drive`);
    f = hit[0];
    id = f.id;
  }
  return f;
}

async function revisions() {
  const f = await fileAt(folderArg(), arg('--path') ?? die('--path is needed'));
  const b = await api(`/files/${f.id}/revisions`, { fields: 'revisions(id,modifiedTime,md5Checksum,keepForever)' });
  console.log(`Item 8: revisions.list works for ${arg('--path')}: ${b.revisions.length} revision(s)`);
  console.table(b.revisions.map((r) => ({ modified: r.modifiedTime, md5: r.md5Checksum?.slice(0, 8) ?? '' })));
}

async function dup() {
  const path = arg('--path') ?? die('--path is needed');
  const f = await fileAt(folderArg(), path);
  const content = `# Duplicate for OC-4\n\nUploaded by drive-check at ${new Date().toISOString()}.\n`;
  const boundary = b64url(randomBytes(12));
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: f.name, parents: f.parents })}\r\n--${boundary}\r\nContent-Type: text/markdown\r\n\r\n${content}\r\n--${boundary}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
    method: 'POST', body, headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
  });
  if (!r.ok) die(`upload failed: HTTP ${r.status}`);
  console.log(`Item 7: a second "${f.name}" now sits beside ${path} on Drive. Look at that folder in Finder on the Mac (guide step G2).`);
}

async function signout() {
  const t = readJson(TOKEN);
  if (t?.refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.refresh)}`, { method: 'POST' });
  rmSync(TOKEN, { force: true });
  rmSync(STATE, { force: true });
  console.log('Signed out: the token is revoked and deleted.');
}

async function folder() {
  const name = arg('--name') ?? die('--name is needed');
  const b = await api('/files', { q: `'root' in parents and name='${name.replace(/'/g, "\\'")}' and mimeType='${FOLDER}' and trashed=false`, fields: 'files(id,name)' });
  if (b.files.length === 0) die(`no folder "${name}" in My Drive yet`);
  for (const f of b.files) console.log(`${f.id}  ${f.name}`);
}

// OC-5 (D-2821): the folders Drive keeps under `Computers`. Each computer's top folder is a folder the user owns that
// isn't under My Drive; the chooser would list these. Prints each candidate's name, whether it has parents, and how
// many folders sit directly in it.
async function computers() {
  const root = (await api('/files/root', { fields: 'id' })).id;
  const out = [];
  let pageToken;
  do {
    const b = await api('/files', {
      q: `mimeType='${FOLDER}' and 'me' in owners and trashed=false`,
      fields: 'nextPageToken,files(id,name,parents)',
      pageSize: '1000',
      ...(pageToken ? { pageToken } : {}),
    });
    out.push(...b.files);
    pageToken = b.nextPageToken;
  } while (pageToken);
  const ids = new Set(out.map((f) => f.id));
  // A top folder outside My Drive: no parents, or a parent that is neither My Drive nor one of the user's folders.
  const tops = out.filter((f) => f.id !== root && (!f.parents?.length || !f.parents.some((p) => p === root || ids.has(p))));
  console.log(`My Drive root: ${root.slice(0, 10)}…; folders you own: ${out.length}; top folders outside My Drive: ${tops.length}`);
  for (const t of tops) {
    const kids = (await children(t.id)).filter((f) => f.mimeType === FOLDER);
    console.log(`  ${t.id}  "${t.name}"  parents: ${t.parents?.length ? t.parents.map((p) => p.slice(0, 10) + '…').join(', ') : 'none'}  folders in it: ${kids.length}`);
    for (const k of kids) console.log(`      ${k.id}  ${k.name}`);
  }
}

const commands = { signin, refresh, folder, audit, mark, changes, revisions, dup, signout, computers };
const cmd = commands[process.argv[2]];
if (!cmd) die(`commands: ${Object.keys(commands).join(', ')}`);
await cmd().catch((e) => die(e.message));

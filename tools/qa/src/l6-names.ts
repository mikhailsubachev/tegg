// The names real-app tests look for (TS-L6N, CONTRACT §5.4, D-3498): a name a line added to an L6 test looks for
// must be a text the app shows, so a test isn't written against a guessed or renamed label.

import fs from 'node:fs';
import path from 'node:path';
import type { Config, L6Names } from './config.ts';
import { git, parentsOf, shortSha } from './proc.ts';
import { addedLines, DIFF, EMPTY_TREE, type CheckResult } from './checks.ts';

/** A string literal: where it starts, its text, and its literal parts around `${…}`. */
export type Lit = { line: number; col: number; len: number; raw: string; segs: string[]; expr: boolean };

const ID = /[A-Za-z0-9_$]/;

/** From just after `${` to just after its `}`, past nested strings and template literals. */
function skipExpr(src: string, i: number): number {
  let depth = 1;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') { i = skipQuoted(src, i); continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i + 1;
    i++;
  }
  return i;
}

/** From a quote to just after its closing quote. */
function skipQuoted(src: string, i: number): number {
  const q = src[i++];
  while (i < src.length && src[i] !== q) {
    if (src[i] === '\\') { i += 2; continue; }
    if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = skipExpr(src, i + 2); continue; }
    if (src[i] === '\n' && q !== '`') return i;
    i++;
  }
  return i + 1;
}

/** The string literals of a source text (`ts`: quotes and template literals; `rs`: double-quoted and raw strings). */
export function literals(src: string, lang: 'ts' | 'rs'): Lit[] {
  const out: Lit[] = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;
  const nl = () => { line++; lineStart = i + 1; };
  const esc = (c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c);
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { nl(); i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') nl(); i++; }
      i += 2;
      continue;
    }
    if (lang === 'rs' && c === "'") {
      // A char literal ('"', '\'') or a lifetime: never a string.
      if (src[i + 1] === '\\' && src[i + 3] === "'") { i += 4; continue; }
      if (src[i + 2] === "'") { i += 3; continue; }
      i++;
      continue;
    }
    if (lang === 'rs' && c === 'r' && !ID.test(src[i - 1] ?? '') && /^r#*"/.test(src.slice(i, i + 40))) {
      const hashes = /^r(#*)"/.exec(src.slice(i, i + 40))![1];
      const at = { line, col: i - lineStart };
      const start = i;
      const end = '"' + hashes;
      i += 2 + hashes.length;
      let raw = '';
      while (i < src.length && src.slice(i, i + end.length) !== end) { if (src[i] === '\n') nl(); raw += src[i]; i++; }
      i += end.length;
      out.push({ ...at, len: i - start, raw, segs: [raw], expr: false });
      continue;
    }
    const quote = lang === 'ts' ? c === "'" || c === '"' || c === '`' : c === '"';
    if (!quote) { i++; continue; }
    const at = { line, col: i - lineStart };
    const start = i;
    i++;
    let raw = '';
    let seg = '';
    const segs: string[] = [];
    let expr = false;
    while (i < src.length && src[i] !== c) {
      const d = src[i];
      if (d === '\n' && c !== '`' && lang === 'ts') break; // an unterminated quote ends at the line's end
      if (d === '\\' && i + 1 < src.length) {
        const e = src[i + 1];
        if (e === '\n') nl();
        raw += esc(e); seg += esc(e); i += 2;
        continue;
      }
      if (c === '`' && d === '$' && src[i + 1] === '{') {
        expr = true;
        segs.push(seg); seg = '';
        const from = i;
        i = skipExpr(src, i + 2);
        for (let j = from; j < i; j++) if (src[j] === '\n') { line++; lineStart = j + 1; }
        raw += src.slice(from, i);
        continue;
      }
      if (d === '\n') nl();
      raw += d; seg += d; i++;
    }
    if (src[i] === c) i++;
    segs.push(seg);
    out.push({ ...at, len: i - start, raw, segs, expr });
  }
  return out;
}

/** Compared form (CONTRACT §5.4): NFC, lower case, no `⟦ ⟧`, runs of white space as one space. */
export function norm(s: string): string {
  return s.normalize('NFC').toLowerCase().replace(/[⟦⟧]/g, '').replace(/\s+/g, ' ');
}

export type Name = { name: string; kind: 'whole' | 'part'; lit: Lit; at?: number };

const PREDICATE = /\b(label|title|value)\s*(==|BEGINSWITH|ENDSWITH|CONTAINS|LIKE)(\[[a-z]+\])?\s*\\?"([^"\\]*)\\?"/g;
const XPATH = /@(label|title)\s*=\s*\\?["']([^"'\\]*)/g;
const CSS = /aria-label\s*([~|^$*]?=)\s*\\?["']([^"'\\]*)/g;

/** A name, or the literal parts of one that holds `${…}`. */
function named(name: string, kind: 'whole' | 'part', lit: Lit): Name[] {
  if (!name.includes('${')) return [{ name, kind, lit }];
  const parts: string[] = [];
  let from = 0;
  for (let i = name.indexOf('${'); i !== -1; i = name.indexOf('${', from)) {
    parts.push(name.slice(from, i));
    from = skipExpr(name, i + 2);
  }
  parts.push(name.slice(from));
  return parts.map((p) => ({ name: p, kind: 'part' as const, lit }));
}

/** The names one line looks for: `text` is the line, `lits` the literals that start on it. */
export function namesInLine(cfg: L6Names, text: string, lits: Lit[]): Name[] {
  const out: Name[] = [];
  const span = (l: Lit) => ({ from: l.col, to: l.col + l.len });
  for (const [call, kind] of Object.entries(cfg.calls)) {
    const re = new RegExp(`\\b${call.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`, 'g');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      let depth = 1;
      const from = m.index + m[0].length;
      let to = text.length;
      for (let j = from; j < text.length; j++) {
        const inLit = lits.find((l) => j >= span(l).from && j < span(l).to);
        if (inLit) { j = span(inLit).to - 1; continue; }
        if (text[j] === '(') depth++;
        else if (text[j] === ')' && --depth === 0) { to = j; break; }
      }
      // Only the literals directly inside the call: not inside a nested call's parentheses.
      for (const l of lits) {
        if (l.col < from || l.col >= to) continue;
        let d = 0;
        for (let j = from; j < l.col; j++) {
          const inLit = lits.find((x) => x !== l && j >= span(x).from && j < span(x).to);
          if (inLit) { j = span(inLit).to - 1; continue; }
          if (text[j] === '(') d++;
          else if (text[j] === ')') d--;
        }
        if (d === 0) out.push(...named(l.raw, kind, l).map((n) => ({ ...n, at: l.col })));
      }
    }
  }
  for (const l of lits) {
    for (const m of l.raw.matchAll(PREDICATE)) {
      const v = m[2] === 'LIKE' ? m[4].split(/[*?]/)[0] : m[4];
      out.push(...named(v, m[2] === '==' ? 'whole' : 'part', l).map((n) => ({ ...n, at: l.col + 1 + m.index! })));
    }
    for (const m of l.raw.matchAll(XPATH)) out.push(...named(m[2], 'whole', l).map((n) => ({ ...n, at: l.col + 1 + m.index! })));
    for (const m of l.raw.matchAll(CSS)) out.push(...named(m[2], m[1] === '=' ? 'whole' : 'part', l).map((n) => ({ ...n, at: l.col + 1 + m.index! })));
  }
  // In the order the names stand in the line (CONTRACT §5.4); a sort keeps the parts of one name in order.
  return out.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
}

/** Every name a whole file looks for, by line (for the same-file literals that hold none). */
function namesInFile(cfg: L6Names, src: string): { lits: Lit[]; byLine: Map<number, Name[]> } {
  const lits = literals(src, 'ts');
  const lines = src.split('\n');
  const byLine = new Map<number, Name[]>();
  for (let n = 1; n <= lines.length; n++) {
    const on = lits.filter((l) => l.line === n);
    if (on.length === 0) continue;
    const names = namesInLine(cfg, lines[n - 1], on);
    if (names.length > 0) byLine.set(n, names);
  }
  return { lits, byLine };
}

const PLACEHOLDER = /\{[^{}]*\}/;

/** The app's texts (CONTRACT §5.4): literals (some with placeholders), file contents and names, system names. */
/** `sources`: the source literals as written; `contents`: file contents and names. */
/** A literal with placeholders: `whole` anchored, `groups` with each placeholder captured, `search` unanchored;
 *  `loose` when it has at least 3 characters outside its placeholders. */
export type Template = { whole: RegExp; groups: RegExp; search: RegExp; loose: boolean; fill: boolean };
export type Known = { plain: Set<string>; templates: Template[]; sources: string; contents: string };

const SOURCE = /\.(ts|tsx|rs)$/;
const SKIP_DIRS = new Set(['node_modules', '.git', 'target', 'dist']);
const BINARY = /\.(png|jpe?g|gif|webp|heic|pdf|zip|ico|icns|woff2?|ttf|otf|mp4|mov|sqlite|db)$/i;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Adds one literal: plain, or a template when it has `{…}` or `${…}` placeholders. */
type Acc = { plain: Set<string>; templates: Template[]; sources: string[]; contents: string[] };
function addLiteral(k: Acc, lit: Lit): void {
  const segs = lit.segs.flatMap((s) => s.split(PLACEHOLDER)).map(norm);
  k.sources.push(norm(lit.raw));
  if (segs.length === 1) { k.plain.add(segs[0].trim()); return; }
  const literal = segs.join('').replace(/\s/g, '').length;
  const loose = literal >= 3;
  const lead = segs[0].trimStart();
  const tail = segs[segs.length - 1].trimEnd();
  const parts = [lead, ...segs.slice(1, -1), tail].map(escapeRe);
  k.templates.push({
    whole: new RegExp(`^${parts.join('.+')}$`, 's'),
    groups: new RegExp(`^${parts.join('(.+?)')}$`, 's'),
    search: new RegExp(parts.join('.+'), 's'),
    loose,
    fill: literal >= 1,
  });
}

export function knownTexts(dir: string, cfg: L6Names): Known {
  const k: Acc = { plain: new Set<string>(), templates: [], sources: [], contents: [] };
  const visit = (abs: string) => {
    let st: fs.Stats;
    try { st = fs.statSync(abs); } catch { return; }
    if (st.isDirectory()) {
      for (const e of fs.readdirSync(abs)) if (!SKIP_DIRS.has(e)) visit(path.join(abs, e));
      return;
    }
    if (!st.isFile() || BINARY.test(abs) || st.size > 2_000_000) return;
    const src = fs.readFileSync(abs, 'utf8');
    if (src.slice(0, 8000).includes('\0')) return;
    if (SOURCE.test(abs)) {
      for (const l of literals(src, abs.endsWith('.rs') ? 'rs' : 'ts')) addLiteral(k, l);
      return;
    }
    k.contents.push(norm(src));
    k.contents.push(norm(path.basename(abs).replace(/\.[^.]*$/, '')));
  };
  for (const p of cfg.texts) visit(path.join(dir, p));
  for (const s of cfg.system) { const n = norm(s).trim(); k.plain.add(n); k.sources.push(n); }
  return { plain: k.plain, templates: k.templates, sources: k.sources.join('\n\0'), contents: k.contents.join('\n\0') };
}

/** A whole text without templates: a literal, a number, or in a file's content or name or a same-file literal. */
function plainKnown(known: Known, extra: string, v: string): boolean {
  return v === '' || /^\d+$/.test(v) || known.plain.has(v) || known.contents.includes(v) || extra.includes(v);
}

/** One level deep (D-3499): a text that fills any template, with or without other characters, with known texts. */
function filled(known: Known, extra: string, v: string): boolean {
  return known.templates.some((t) => {
    const m = t.groups.exec(v);
    return m !== null && m.slice(1).every((g) => plainKnown(known, extra, g.trim()));
  });
}

export function isKnown(known: Known, extra: string, n: Name): boolean {
  const v = norm(n.name).trim();
  if (v.length < 3) return true;
  if (n.kind === 'part') return known.sources.includes(v) || known.contents.includes(v) || extra.includes(v) || known.templates.some((t) => t.loose && t.search.test(v));
  if (plainKnown(known, extra, v)) return true;
  return known.templates.some((t) => {
    if (t.loose && t.whole.test(v)) return true;
    // A template filled with known texts ("Quick Note: <a fixture title>", "<type>, 3 <plural>").
    if (!t.fill) return false;
    const m = t.groups.exec(v);
    return m !== null && m.slice(1).every((g) => plainKnown(known, extra, g.trim()) || filled(known, extra, g.trim()));
  });
}

const MARKER = /\/\/\s*l6-name:\s*\S/;

/** Push gate: the names each non-merge commit of the range adds to real-app tests (CONTRACT §5.4). */
export function l6Names(root: string, dir: string, cfg: Config, range: string[]): CheckResult {
  const l6 = cfg.l6Names!;
  const messages: string[] = [];
  let known: Known | undefined;
  const sameFile = new Map<string, string>();
  const revLines = new Map<string, string[]>();
  for (const sha of range) {
    const parents = parentsOf(root, sha);
    if (parents.length > 1) continue;
    const diff = git(root, [...DIFF, parents[0] ?? EMPTY_TREE, sha, '--']);
    for (const [file, added] of addedLines(diff)) {
      if (!l6.files.some((re) => re.test(file)) || added.length === 0) continue;
      const src = git(root, ['show', `${sha}:${file}`]);
      const lines = src.split('\n');
      const { byLine } = namesInFile(l6, src);
      for (const { line, text } of added) {
        const t = text.trimStart();
        if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) continue;
        if (MARKER.test(text) || (line >= 2 && MARKER.test(lines[line - 2] ?? ''))) continue;
        const names = byLine.get(line) ?? [];
        if (names.length === 0) continue;
        // Only what the checked tree still has: a later commit of the range may fix, remove or mark the line.
        if (!revLines.has(file)) {
          const at = path.join(dir, file);
          revLines.set(file, fs.existsSync(at) ? fs.readFileSync(at, 'utf8').split('\n') : []);
        }
        const now = revLines.get(file)!;
        const kept = now.flatMap((l, i) => (l === text ? [i] : []));
        if (kept.length === 0 || kept.some((i) => MARKER.test(now[i]) || (i >= 1 && MARKER.test(now[i - 1])))) continue;
        known ??= knownTexts(dir, l6);
        if (!sameFile.has(file)) {
          // The test file's other literals, in the checked tree: the ones that hold no name.
          const at = path.join(dir, file);
          let extra = '';
          if (fs.existsSync(at)) {
            const rev = fs.readFileSync(at, 'utf8');
            const f = namesInFile(l6, rev);
            const holding = new Set([...f.byLine.values()].flat().map((n) => n.lit));
            extra = f.lits.filter((l) => !holding.has(l)).map((l) => norm(l.raw)).join('\n\0');
          }
          sameFile.set(file, extra);
        }
        for (const n of names) {
          if (isKnown(known, sameFile.get(file)!, n)) continue;
          messages.push(`${shortSha(sha)} ${file}:${line}: "${n.name.trim()}" is not a text the app shows; fix the name, or mark it with "// l6-name: <reason>" (test-strategy §8.4)`);
        }
      }
    }
  }
  return { id: 'l6-names', result: messages.length > 0 ? 'fail' : 'pass', messages };
}

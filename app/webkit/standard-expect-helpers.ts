// SM3's links and SM4's header (docs/acceptance/standard-markdown-writing.md, contract standard-markdown-writing §1, §2) for
// the tests older than slices SM-2 and SM-3, which spell their expected header in the old layout (D-3205, D-3206, D-3211,
// D-3215). Written from SM3 and SM4, not from the product's `standardLink` and `standardHeader`.

/** The path from the note `from` to the vault file `to`: starts with `./` or `../`, special characters as %XX, letters kept. */
export function stdPath(from: string, to: string): string {
  const a = from.normalize('NFC').split('/').slice(0, -1);
  const b = to.normalize('NFC').split('/');
  while (a.length && b.length > 1 && a[0] === b[0]) { a.shift(); b.shift(); }
  const enc = (s: string) => s.replace(/[ ()[\]<>%#?\\"]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
  return (a.length ? '../'.repeat(a.length) : './') + b.map(enc).join('/');
}
/** A standard link in the note `from`; `text` is written as given (the caller escapes it). */
export const stdLink = (from: string, to: string, text: string) => `[${text}](${stdPath(from, to)})`;
/** A standard image; `title` is its object's title. */
export const stdImage = (from: string, to: string, title: string) => `!${stdLink(from, to, title)}`;

/** One `key: value` line as SM4 writes it: two spaces at its end. */
export const sm4Line = (line: string) => `${line}  `;

/** `text`, whose header is spelled one entry or list item a line without trailing spaces, with that header in SM4's layout:
 *  two spaces after each `key: value`, list items without indent, an empty line after each list and before the closing `---`. */
export function sm4Layout(text: string): string {
  const m = /^---\n([\s\S]*?\n)---\n/.exec(text);
  if (!m) throw new Error(`no header to lay out: ${JSON.stringify(text.slice(0, 80))}`);
  const out: string[] = [];
  let inList = false;
  for (const line of m[1].slice(0, -1).split('\n')) {
    const item = /^ *- (.*)$/.exec(line);
    if (item) out.push(`- ${item[1]}`);
    else {
      if (inList) out.push('');
      out.push(/^[^ :]+:$/.test(line) ? line : sm4Line(line));
    }
    inList = !!item;
  }
  return `---\n${out.join('\n')}\n\n---\n${text.slice(m[0].length)}`;
}

/** An SM4 header's inner lines (without the `---`) as a pattern: `lines` are patterns of the entries, in order. */
export const sm4Pattern = (...lines: string[]) => new RegExp(`^---\\n${lines.map((l) => `${l} {2}\\n`).join('')}\\n---\\n`);

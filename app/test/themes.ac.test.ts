// D-3611, L1: the themes Cream and Anthracite. FR-UX-05 AC-44 (four complete token sets, Light and Dark unchanged,
// contrast) and AC-45 (the colours of the boards). Written from docs/acceptance/themes.md and docs/contracts/themes.md
// §2 only (D-61); the values of Light and Dark are those of the token table before D-3611 (0.27.0).
import { test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
type Tokens = Record<string, string>;
async function load(path: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${path} is missing`);
  return m;
}
async function tokensOf(name: string): Promise<Tokens> {
  const t = (await load('../ui/src/theme/tokens.ts'))[name] as Tokens | undefined;
  assert.ok(t && Object.keys(t).length > 0, `theme/tokens.ts exports no token set "${name}"`);
  return t;
}

const NEW = ['cream', 'anthracite'] as const;
const SURFACES = ['bg', 'side', 'panel', 'pop', 'row', 'hover'];
const TYPES = ['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'];

const LIGHT_BEFORE: Record<string, string> = {
  bg: '#FFFFFF', side: '#F5F5F3', panel: '#FAFAF8', pop: '#FFFFFF', row: '#F7F7F5', hover: '#ECECE8',
  border: '#E4E4E0', text: '#1C1C1E', muted: '#5C5C62', faint: '#9A9AA0', link: '#1D5CCB', accent: '#0A6E5E',
  danger: '#B3261E', focus: '#737373', 'accent-bg': '#E3F3EF', sel: '#D3E3FF', 'embed-border': '#D2D2CC',
  'border-strong': '#D2D2CC', 'group-strip': '#EFEFEA', 'embed-bg': '#FAFAF7', 'danger-bg': '#FCEBEA',
  'link-bg': '#E8EFFC', 'link-bg-h': '#D6E3F8', 'chip-div': '#C3D2EE', unrev: '#9A5F00', 'unrev-ring': '#F2C46B',
  'unrev-bg': '#FFF6E5', btn: '#1C1C1E', 'btn-fg': '#FFFFFF', canvas: '#FBFBFA', dot: '#E2E2DE', hl: '#1D5CCB',
  'sel-hl': '#FFE7A3', 'type-gray': '#5E5E64', 'type-gray-bg': '#EFEFEC', 'type-blue': '#1D5CCB',
  'type-blue-bg': '#EAF0FB', 'type-green': '#1F6F3A', 'type-green-bg': '#E4F2E8', 'type-orange': '#9A4606',
  'type-orange-bg': '#FCEBD9', 'type-purple': '#6B3FB8', 'type-purple-bg': '#EEE6FB', 'type-red': '#B3261E',
  'type-red-bg': '#FBE7E5', 'type-teal': '#0A6E5E', 'type-teal-bg': '#E3F3EF', 'type-yellow': '#7A5A00',
  'type-yellow-bg': '#FBF1D3',
};
const DARK_BEFORE: Record<string, string> = {
  bg: '#1C1C1E', side: '#161618', panel: '#19191B', pop: '#262629', row: '#232326', hover: '#2A2A2D',
  border: '#313134', text: '#ECECEE', muted: '#A6A6AC', faint: '#6E6E74', link: '#86AEFF', accent: '#4CC9B0',
  danger: '#FF8A85', focus: '#8E8E93', 'accent-bg': '#17332E', sel: '#2A4677', 'embed-border': '#3C3C41',
  'border-strong': '#3C3C41', 'group-strip': '#2E2E32', 'embed-bg': '#212124', 'danger-bg': '#3A2020',
  'link-bg': '#1E2A44', 'link-bg-h': '#2A3A57', 'chip-div': '#3A4C6E', unrev: '#F0B34A', 'unrev-ring': '#7A5A1E',
  'unrev-bg': '#33270F', btn: '#ECECEE', 'btn-fg': '#1C1C1E', canvas: '#18181A', dot: '#2A2A2D', hl: '#86AEFF',
  'sel-hl': '#5A4718', 'type-gray': '#B4B4BA', 'type-gray-bg': '#2C2C30', 'type-blue': '#86AEFF',
  'type-blue-bg': '#1F2A3F', 'type-green': '#7FD39A', 'type-green-bg': '#18301F', 'type-orange': '#F2A25C',
  'type-orange-bg': '#3A2614', 'type-purple': '#BC9BF5', 'type-purple-bg': '#2D2240', 'type-red': '#FF8A85',
  'type-red-bg': '#3D1C1A', 'type-teal': '#4CC9B0', 'type-teal-bg': '#17332E', 'type-yellow': '#E8C45A',
  'type-yellow-bg': '#352B10',
};

test('fr_ux_05_ac44_cream_and_anthracite_define_exactly_the_tokens_of_light', async () => {
  const want = Object.keys(LIGHT_BEFORE).sort();
  for (const name of NEW) {
    const t = await tokensOf(name);
    assert.deepEqual(Object.keys(t).sort(), want, `${name}: the same tokens as Light`);
    assert.deepEqual(Object.entries(t).filter(([, v]) => !/^#[0-9A-F]{6}$/i.test(v)), [], `${name}: every value is a #RRGGBB colour`);
  }
  const m = await load('../ui/src/theme/tokens.ts');
  assert.deepEqual(Object.keys(m.themes).sort(), ['anthracite', 'cream', 'dark', 'light'], 'themes holds the four');
  for (const name of Object.keys(m.themes)) assert.deepEqual(m.themes[name], m[name], `themes.${name} is the export ${name}`);
});

test('fr_ux_05_ac44_text_tokens_have_4_5_contrast_in_cream_and_anthracite', async () => {
  const { ratio } = await load('../ui/src/theme/contrast.ts');
  assert.ok(Math.abs(ratio('#000000', '#ffffff') - 21) < 0.01, 'setup: black on white is 21:1');
  const pairs: [string, string][] = [
    ...['text', 'muted', 'link', 'accent', 'danger', ...TYPES.map((c) => `type-${c}`)].flatMap((fg) => SURFACES.map((bg): [string, string] => [fg, bg])),
    ...TYPES.map((c): [string, string] => [`type-${c}`, `type-${c}-bg`]),
    ['text', 'embed-bg'], ['muted', 'embed-bg'], ['danger', 'danger-bg'], ['link', 'link-bg'], ['link', 'link-bg-h'],
    ['unrev', 'unrev-bg'], ['unrev', 'bg'], ['btn-fg', 'btn'], ['text', 'sel'], ['text', 'sel-hl'],
  ];
  const failures: string[] = [];
  for (const name of NEW) {
    const t = await tokensOf(name);
    for (const [fg, bg] of pairs) {
      assert.ok(t[fg] && t[bg], `${name}: token ${t[fg] ? bg : fg} is missing`);
      const r = ratio(t[fg], t[bg]);
      if (!(r >= 4.5)) failures.push(`${name}: ${fg} on ${bg} = ${r.toFixed(2)}`);
    }
  }
  assert.deepEqual(failures, [], 'token pairs under 4.5:1');
});

test('fr_ux_05_ac44_focus_is_a_grey_with_3_to_1_in_cream_and_anthracite', async () => {
  const { ratio } = await load('../ui/src/theme/contrast.ts');
  for (const name of NEW) {
    const t = await tokensOf(name);
    const rgb = [1, 3, 5].map((i) => parseInt(t.focus.slice(i, i + 2), 16));
    assert.ok(Math.max(...rgb) - Math.min(...rgb) <= 20, `${name}: focus ${t.focus} is a grey (R, G and B differ by at most 20)`);
    for (const bg of ['bg', 'side', 'panel']) assert.ok(ratio(t.focus, t[bg]) >= 3, `${name}: focus on ${bg} = ${ratio(t.focus, t[bg]).toFixed(2)}, at least 3:1`);
  }
});

test('fr_ux_05_ac45_cream_and_anthracite_have_the_colours_of_the_boards', async () => {
  const want = {
    cream: { bg: '#FBF6EA', side: '#F3ECDB', hover: '#EBE2CE', text: '#2A2520', muted: '#61584B', link: '#1B54BC' },
    anthracite: { bg: '#2C2E32', side: '#26282B', hover: '#3B3E43', text: '#ECEDEF', muted: '#B6B9BF', link: '#9DBDFF' },
  };
  for (const name of NEW) {
    const t = await tokensOf(name);
    assert.deepEqual(Object.fromEntries(Object.keys(want[name]).map((k) => [k, t[k]?.toUpperCase()])), want[name], name);
  }
});

// docs/contracts/themes.md §2: the scheme AC-47's `color-scheme` is made from.
test('fr_ux_05_ac47_scheme_of_each_theme', async () => {
  const { schemeOf } = await load('../ui/src/theme/tokens.ts');
  assert.equal(typeof schemeOf, 'function', 'theme/tokens.ts exports schemeOf');
  assert.deepEqual(['light', 'cream', 'anthracite', 'dark'].map((n) => schemeOf(n)), ['light', 'light', 'dark', 'dark']);
});

// A guard for "every value of Light and of Dark is the same as before".
test('fr_ux_05_ac44_light_and_dark_keep_every_value', async () => {
  assert.deepEqual({ ...(await tokensOf('light')) }, LIGHT_BEFORE, 'Light');
  assert.deepEqual({ ...(await tokensOf('dark')) }, DARK_BEFORE, 'Dark');
});

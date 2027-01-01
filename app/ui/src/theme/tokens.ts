// Theme tokens (FR-UX-05, docs/contracts/ms3-shell.md §3.5): the only module with colour literals (AC-2).
// Values follow the design boards (design/edit-note-page/), adjusted so every text token reaches 4.5:1 on every
// surface in both themes (D-129). `faint` is only for disabled controls and decorative icons.

export type Tokens = Record<string, string>;

const TYPE_LIGHT: Record<string, [string, string]> = {
  gray: ['#5E5E64', '#EFEFEC'],
  blue: ['#1D5CCB', '#EAF0FB'],
  green: ['#1F6F3A', '#E4F2E8'],
  orange: ['#9A4606', '#FCEBD9'],
  purple: ['#6B3FB8', '#EEE6FB'],
  red: ['#B3261E', '#FBE7E5'],
  teal: ['#0A6E5E', '#E3F3EF'],
  yellow: ['#7A5A00', '#FBF1D3'],
};
const TYPE_DARK: Record<string, [string, string]> = {
  gray: ['#B4B4BA', '#2C2C30'],
  blue: ['#86AEFF', '#1F2A3F'],
  green: ['#7FD39A', '#18301F'],
  orange: ['#F2A25C', '#3A2614'],
  purple: ['#BC9BF5', '#2D2240'],
  red: ['#FF8A85', '#3D1C1A'],
  teal: ['#4CC9B0', '#17332E'],
  yellow: ['#E8C45A', '#352B10'],
};
const TYPE_CREAM: Record<string, [string, string]> = {
  gray: ['#58534B', '#EBE4D5'],
  blue: ['#1B54BC', '#E3E8EE'],
  green: ['#1D6434', '#DFEBD6'],
  orange: ['#8C3F04', '#F9E3C8'],
  purple: ['#6238AC', '#EAE0EE'],
  red: ['#A8231B', '#F8E2D8'],
  teal: ['#0A6455', '#DDEBDD'],
  yellow: ['#6C4F00', '#F7E8B8'],
};
const TYPE_ANTHRACITE: Record<string, [string, string]> = {
  gray: ['#C0C2C8', '#3D4045'],
  blue: ['#9DBDFF', '#303D57'],
  green: ['#8EDBA7', '#2A4332'],
  orange: ['#F6B273', '#4B3724'],
  purple: ['#CBB0FA', '#3F3454'],
  red: ['#FFA29D', '#4A2F30'],
  teal: ['#5FD3BB', '#274540'],
  yellow: ['#EBCB6C', '#463D21'],
};

function typeTokens(t: Record<string, [string, string]>): Tokens {
  const out: Tokens = {};
  for (const [name, [fg, bg]] of Object.entries(t)) {
    out[`type-${name}`] = fg;
    out[`type-${name}-bg`] = bg;
  }
  return out;
}

export const light: Tokens = {
  bg: '#FFFFFF',
  side: '#F5F5F3',
  panel: '#FAFAF8',
  pop: '#FFFFFF',
  row: '#F7F7F5',
  hover: '#ECECE8',
  border: '#E4E4E0',
  text: '#1C1C1E',
  muted: '#5C5C62',
  faint: '#9A9AA0',
  link: '#1D5CCB',
  accent: '#0A6E5E',
  danger: '#B3261E',
  focus: '#737373', // D-594: neutral grey, ≥ 3:1 on bg/side/panel (WCAG 1.4.11)
  'accent-bg': '#E3F3EF',
  sel: '#D3E3FF',
  // 4F (FR-LNK-07, D-418): the embed frame; text tokens keep 4.5:1 on embed-bg.
  'embed-border': '#D2D2CC',
  // Part seven R279 (D-3461, D-3490): a group block's border and its header strip.
  'border-strong': '#D2D2CC',
  'group-strip': '#EFEFEA',
  'embed-bg': '#FAFAF7',
  // 5A-1 (FR-TSK-09 AC-2, AC-3): due chips on the Tasks boards; danger / link keep 4.5:1 on them.
  'danger-bg': '#FCEBEA',
  'link-bg': '#E8EFFC',
  // D-600 (LinkChips board): the hovered chip tint, the task suffix divider, the Unreviewed mark (text 4.5:1 on
  // unrev-bg and bg; the board's #B06F00 is 3.8:1).
  'link-bg-h': '#D6E3F8',
  'chip-div': '#C3D2EE',
  unrev: '#9A5F00',
  'unrev-ring': '#F2C46B',
  'unrev-bg': '#FFF6E5',
  // F9 (capture.md R55 look): the board's primary button.
  btn: '#1C1C1E',
  'btn-fg': '#FFFFFF',
  // G1 (graph.md R109, board Graph): the graph canvas, its dot grid and the selection highlight (edges are `--muted`, D-1178).
  canvas: '#FBFBFA',
  dot: '#E2E2DE',
  hl: '#1D5CCB',
  // Search redesign (board `Search`, D-1210): the highlight of matches in results.
  'sel-hl': '#FFE7A3',
  // The app mark on the capture's saved panel (D-164 colours, both themes).
  ...typeTokens(TYPE_LIGHT),
};

export const dark: Tokens = {
  bg: '#1C1C1E',
  side: '#161618',
  panel: '#19191B',
  pop: '#262629',
  row: '#232326',
  hover: '#2A2A2D',
  border: '#313134',
  text: '#ECECEE',
  muted: '#A6A6AC',
  faint: '#6E6E74',
  link: '#86AEFF',
  accent: '#4CC9B0',
  danger: '#FF8A85',
  focus: '#8E8E93', // D-594
  'accent-bg': '#17332E',
  sel: '#2A4677',
  'embed-border': '#3C3C41',
  'border-strong': '#3C3C41',
  'group-strip': '#2E2E32',
  'embed-bg': '#212124',
  'danger-bg': '#3A2020',
  'link-bg': '#1E2A44',
  'link-bg-h': '#2A3A57',
  'chip-div': '#3A4C6E',
  unrev: '#F0B34A',
  'unrev-ring': '#7A5A1E',
  'unrev-bg': '#33270F',
  btn: '#ECECEE',
  'btn-fg': '#1C1C1E',
  // G1 (graph.md R109, board Graph): the graph canvas, its dot grid and the selection highlight (edges are `--muted`, D-1178).
  canvas: '#18181A',
  dot: '#2A2A2D',
  hl: '#86AEFF',
  'sel-hl': '#5A4718',
  ...typeTokens(TYPE_DARK),
};

/** D-3611 (board `Themes`): a light theme on warm paper. */
export const cream: Tokens = {
  bg: '#FBF6EA',
  side: '#F3ECDB',
  panel: '#F8F2E4',
  pop: '#FFFBF2',
  row: '#F5EEDF',
  hover: '#EBE2CE',
  border: '#E0D6C0',
  text: '#2A2520',
  muted: '#61584B',
  faint: '#A3977F',
  link: '#1B54BC',
  accent: '#0A6455',
  danger: '#A8231B',
  focus: '#7A7469',
  'accent-bg': '#DDEBDD',
  sel: '#CFDDF2',
  'embed-border': '#D3C7AD',
  'border-strong': '#D3C7AD',
  'group-strip': '#EEE5D2',
  'embed-bg': '#F8F1E1',
  'danger-bg': '#F8E2D8',
  'link-bg': '#E3E8EE',
  'link-bg-h': '#D2DDEB',
  'chip-div': '#B9C7DC',
  unrev: '#865200',
  'unrev-ring': '#E5B65A',
  'unrev-bg': '#FBEBCB',
  btn: '#2A2520',
  'btn-fg': '#FFFBF2',
  canvas: '#F9F4E7',
  dot: '#DED4BF',
  hl: '#1B54BC',
  'sel-hl': '#FFE08F',
  ...typeTokens(TYPE_CREAM),
};

/** D-3611 (board `Themes`): a dark theme on soft grey. */
export const anthracite: Tokens = {
  bg: '#2C2E32',
  side: '#26282B',
  panel: '#292B2F',
  pop: '#36393E',
  row: '#33363A',
  hover: '#3B3E43',
  border: '#43464C',
  text: '#ECEDEF',
  muted: '#B6B9BF',
  faint: '#7E8188',
  link: '#9DBDFF',
  accent: '#5FD3BB',
  danger: '#FFA29D',
  focus: '#9A9DA3',
  'accent-bg': '#274540',
  sel: '#3A5688',
  'embed-border': '#50545B',
  'border-strong': '#50545B',
  'group-strip': '#3A3D42',
  'embed-bg': '#303236',
  'danger-bg': '#4A2F30',
  'link-bg': '#303D57',
  'link-bg-h': '#3B4B6A',
  'chip-div': '#4C5F83',
  unrev: '#F3BC5E',
  'unrev-ring': '#8A6A2C',
  'unrev-bg': '#443821',
  btn: '#ECEDEF',
  'btn-fg': '#26282B',
  canvas: '#282A2D',
  dot: '#3A3D42',
  hl: '#9DBDFF',
  'sel-hl': '#66532A',
  ...typeTokens(TYPE_ANTHRACITE),
};

export const themes = { light, cream, anthracite, dark } as const;
export type ThemeName = keyof typeof themes;

/** D-3611: the dots of the theme lists, stronger than the themes' own backgrounds so that they tell apart at 16 px. */
export const SWATCHES: Record<ThemeName, string> = { light: '#FFFFFF', cream: '#F0DDB0', anthracite: '#50545C', dark: '#111113' };

/** D-3611: what the system (scroll bars, native controls, Android's bar icons) takes a theme for. */
export const schemeOf = (name: ThemeName): 'light' | 'dark' => (name === 'dark' || name === 'anthracite' ? 'dark' : 'light');

// D-3611 (docs/contracts/themes.md §3; boards `ThemeFooter`, `MobileThemes`): the footer's `Theme` button with its menu
// on the Mac and its sheet on the phone, and `Vault settings`, both on the line with the version.
import { useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { Sheet } from '../phone/Sheet';
import { THEME_CHOICES, type ThemeChoice, type ThemePair, type ThemeSetting } from '../theme/apply';
import { SWATCHES } from '../theme/tokens';
import { Icon } from './Icon';
import { PopupMenu } from './Menu';

/** A dot in the theme's colour; System's is half its light and half its dark theme. An SVG fill, as the page's own
 *  colours stay tokens of the theme shown (FR-UX-05 AC-5). */
function ThemeDot({ choice, pair }: { choice: ThemeChoice; pair: ThemePair }) {
  const [left, right] = choice === 'system' ? [SWATCHES[pair.light], SWATCHES[pair.dark]] : [SWATCHES[choice], SWATCHES[choice]];
  return (
    <svg className="theme-dot" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1a7 7 0 0 0 0 14z" fill={left} />
      <path d="M8 1a7 7 0 0 1 0 14z" fill={right} />
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" />
    </svg>
  );
}

const pairText = (p: ThemePair) => t('theme.pair', { light: t(`settings.theme.${p.light}`), dark: t(`settings.theme.${p.dark}`) });

export function FootButtons({ theme, onTheme, onVaultSettings, phone }: {
  theme: ThemeSetting; onTheme: (c: ThemeChoice) => void; onVaultSettings: () => void; phone: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const choose = (c: ThemeChoice) => { setOpen(false); onTheme(c); button.current?.focus(); };
  const content = (c: ThemeChoice) => (
    <>
      <ThemeDot choice={c} pair={theme.pair} />
      <span className="menu-text">
        <span className="menu-title">{t(`settings.theme.${c}`)}</span>
        {c === 'system' && <span className="menu-sub">{pairText(theme.pair)}</span>}
      </span>
      {theme.choice === c && <span className="theme-check"><Icon name="check" size={phone ? 20 : 15} dataIcon="" /></span>}
    </>
  );
  const described = (c: ThemeChoice) => (c === 'system' ? pairText(theme.pair) : undefined);
  return (
    <>
      <span className="foot-space" />
      <button ref={button} tabIndex={0} type="button" className="icon-button" aria-label={t('theme.button')} title={t('theme.button')}
        aria-haspopup={phone ? 'dialog' : 'menu'} aria-expanded={open} data-command="app.themeMenu" onClick={() => setOpen((o) => !o)}>
        <svg className="icon" width={phone ? 21 : 16} height={phone ? 21 : 16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <button tabIndex={0} type="button" className="icon-button" aria-label={t('theme.vaultSettings')} title={t('theme.vaultSettings')}
        data-command="goto.settings/vault" onClick={onVaultSettings}>
        <Icon name="vault-settings" size={phone ? 22 : 17} dataIcon="" />
      </button>
      {open && !phone && (
        <PopupMenu label={t('theme.button')} anchor={button.current} placement="above" onClose={() => setOpen(false)}
          entries={THEME_CHOICES.map((c) => ({
            kind: 'radio' as const, key: c, label: t(`settings.theme.${c}`), description: described(c), checked: theme.choice === c,
            command: `theme.${c}`, content: content(c), onChoose: () => choose(c),
          }))} />
      )}
      {open && phone && (
        <Sheet title={t('theme.button')} opener={button.current} onClose={() => setOpen(false)}>
          <div role="radiogroup" aria-label={t('theme.button')} className="phone-themes">
            {THEME_CHOICES.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={theme.choice === c} aria-label={t(`settings.theme.${c}`)} aria-description={described(c)}
                data-command={`theme.${c}`} onClick={() => choose(c)}>
                {content(c)}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

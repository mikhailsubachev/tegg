// Settings (FR-SET-02 theme part, D-128): a section list; Appearance has the Theme control; 5B builds Vault, Menu bar
// and startup, Shortcuts and Date & time (R58); slice P builds Previews (FR-SET-07); the rest is TBD (R1, R3).
import { useId, useSyncExternalStore } from 'react';
import { t } from '../i18n/catalog';
import { DELAY_MAX, DELAY_MIN, DELAY_STEP } from '../preview/state';
import { getPrefs, subscribe, updatePrefs } from '../preview/store';
import type { PreviewMode } from '../preview/types';
import { DARK_THEMES, LIGHT_THEMES, THEME_CHOICES, type ThemeChoice, type ThemePair } from '../theme/apply';
import { Disabled } from '../shell/Disabled';
import { Placeholder } from '../shell/Placeholder';
import { ROUTES, routeDef } from '../shell/registry';
import type { DateTimeUiDto, TypeDefDto, VaultInfo } from '../ipc/types';
import { DateTimeSettings, MenuBarSettings, ShortcutsSettings, VaultSettings } from './settings5b';
import { BackupsSection } from './BackupsPage';
import { PageHeading } from '../phone/PageHeading';
import { SettingsLayout, SettingsRow } from '../settings/SettingsLayout';


const SECTIONS: [string, string][] = [
  ['settings/appearance', 'settings.appearance'],
  ['settings/date-time', 'settings.dateTime'],
  ['settings/vault', 'settings.vault'],
  ['settings/shortcuts', 'settings.shortcuts'],
  ['settings/menu-bar', 'settings.menuBar'],
  ['settings/backups', 'backups.title'],
  ['settings/trash-history', 'settings.trashHistory'],
  ['settings/previews', 'settings.previews'],
];

/** A choice of themes as a segmented control; `command` is the prefix of its commands. */
function ThemeRadios<T extends ThemeChoice>({ id, label, choices, value, command, describedBy, onChoose }: {
  id: string; label: string; choices: readonly T[]; value: T; command: string; describedBy?: string; onChoose: (c: T) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby={id} aria-label={label} aria-describedby={describedBy} className="segmented">
      {choices.map((c) => (
        <button tabIndex={0}
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={t(`settings.theme.${c}`)}
          data-command={`${command}.${c}`}
          className={value === c ? 'on' : ''}
          onClick={(e) => { e.currentTarget.focus(); onChoose(c); }}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onChoose(c); }
          }}
        >
          {t(`settings.theme.${c}`)}
        </button>
      ))}
    </div>
  );
}

export function SettingsPage({ id, theme, pair, onPair, heading, onSection, onTheme, vault, types, refresh, dateTime, onDateTime, onStarter, onOpenFolder, commandTitle, outlineRail = true, onOutlineRail, phone = false }: {
  /** Slice AND-2 (android-phone §9.10, D-2411): no section list; Appearance has the theme choices only. */
  phone?: boolean;
  id: string;
  theme: ThemeChoice;
  /** D-3611: the themes System switches between. */
  pair: ThemePair;
  onPair: (p: Partial<ThemePair>) => void;
  /** Slice OL (FR-SET-02 AC-10, D-1601): `Show outline rail` (machine-local). */
  outlineRail?: boolean;
  onOutlineRail?: (on: boolean) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
  onSection: (id: string) => void;
  onTheme: (c: ThemeChoice) => void;
  // 5B (R58).
  vault: VaultInfo | null;
  types: TypeDefDto[];
  refresh: number;
  dateTime: DateTimeUiDto | undefined;
  onDateTime: (v: DateTimeUiDto) => void;
  onStarter: () => void;
  onOpenFolder: () => void;
  commandTitle: (id: string) => string | null;
}) {
  const def = routeDef(id) ?? ROUTES.find((r) => r.id === 'settings/appearance')!;
  // R219 (D-2071, D-2106): the shared layout; every control in a `SettingsRow`, nothing added, removed or changed.
  return (
    <div className="page-column settings">
      <PageHeading ref={heading} tabIndex={-1}>{id === 'settings/backups' ? t('backups.title') : id === 'settings/previews' ? t('settings.previews') : t(def.name)}</PageHeading>
      {/* AND-2 (android-phone §9.10, D-2411): no section list on the phone. */}
      <SettingsLayout nav={phone ? null : SECTIONS.map(([sid, key]) => (
        <a
          key={sid}
          href="#"
          role="link"
          tabIndex={0}
          aria-current={sid === id ? 'page' : undefined}
          data-command={`goto.${sid}`}
          onClick={(e) => { e.preventDefault(); onSection(sid); }}
        >
          {t(key)}
        </a>
      ))}>
        {id === 'settings/appearance' ? (
          <div className="settings-body">
            <SettingsRow label={t('settings.theme')} labelId="theme-label">
              <ThemeRadios id="theme-label" label={t('settings.theme')} choices={THEME_CHOICES} value={theme} command="theme" onChoose={onTheme} />
            </SettingsRow>
            <SettingsRow label={t('settings.theme.whenLight')} labelId="theme-light-label">
              <ThemeRadios id="theme-light-label" label={t('settings.theme.whenLight')} choices={LIGHT_THEMES} value={pair.light} command="theme.whenLight" describedBy="theme-pair-note" onChoose={(light) => onPair({ light })} />
            </SettingsRow>
            <SettingsRow label={t('settings.theme.whenDark')} labelId="theme-dark-label" note={t('settings.theme.pairNote')} noteId="theme-pair-note">
              <ThemeRadios id="theme-dark-label" label={t('settings.theme.whenDark')} choices={DARK_THEMES} value={pair.dark} command="theme.whenDark" describedBy="theme-pair-note" onChoose={(dark) => onPair({ dark })} />
            </SettingsRow>
            {!phone && <SettingsRow label={t('settings.appearance.outlineRail')} labelId="outline-rail-label" note={t('settings.appearance.outlineRailNote')}>
              <button type="button" tabIndex={0} role="switch" aria-checked={outlineRail} aria-label={t('settings.appearance.outlineRail')} aria-labelledby="outline-rail-label"
                aria-description={t('settings.appearance.outlineRailNote')} className={`switch${outlineRail ? ' on' : ''}`} data-command="outline.toggleRail"
                onClick={() => onOutlineRail?.(!outlineRail)}>
                <span className="switch-knob" aria-hidden="true" />
              </button>
            </SettingsRow>}
            {!phone && (['ctl.font', 'ctl.fontSize', 'ctl.accentColor'] as const).map((c) => (
              <SettingsRow key={c} label={t(c)} labelId={`${c}-label`}>
                <Disabled control={c} ariaLabel={t(c)} labelledBy={`${c}-label`} showDue />
              </SettingsRow>
            ))}
          </div>
        ) : id === 'settings/vault' && vault ? (
          <VaultSettings vault={vault} types={types} refresh={refresh} onStarter={onStarter} onOpenFolder={onOpenFolder} />
        ) : id === 'settings/menu-bar' ? (
          <MenuBarSettings />
        ) : id === 'settings/shortcuts' ? (
          <ShortcutsSettings commandTitle={commandTitle} />
        ) : id === 'settings/backups' ? (
          <BackupsSection />
        ) : id === 'settings/previews' ? (
          <PreviewSettings />
        ) : id === 'settings/date-time' ? (
          <DateTimeSettings value={dateTime} onChange={onDateTime} />
        ) : (
          <Placeholder def={def} />
        )}
      </SettingsLayout>
    </div>
  );
}

// ------------------------------------------------------------------ Previews (FR-SET-07, D-923; v1-previews §4)
// The Object preview mode and the hover delay, machine-local. D-1164: hover, the default, comes first.
const MODES: [PreviewMode, string][] = [['hover', 'settings.preview.hover'], ['click', 'settings.preview.click'], ['off', 'settings.preview.off']];

export function setPreviewMode(mode: PreviewMode): void {
  if (getPrefs().mode === mode) return;
  updatePrefs((d) => ({ ...d, mode }));
}

function PreviewSettings() {
  const prefs = useSyncExternalStore(subscribe, getPrefs);
  const id = useId();
  const hover = prefs.mode === 'hover';
  const setDelay = (v: number) => {
    const next = Math.max(DELAY_MIN, Math.min(DELAY_MAX, v));
    if (!hover || next === prefs.hoverDelay) return;
    updatePrefs((d) => ({ ...d, hoverDelay: next }));
  };
  const onRadioKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (d) {
      e.preventDefault();
      const [m] = MODES[(i + d + MODES.length) % MODES.length];
      setPreviewMode(m);
      const group = (e.currentTarget as HTMLElement).parentElement;
      requestAnimationFrame(() => (group?.querySelector(`[data-mode="${m}"]`) as HTMLElement | null)?.focus());
    } else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPreviewMode(MODES[i][0]); }
  };
  const onSliderKey = (e: React.KeyboardEvent) => {
    const v = prefs.hoverDelay;
    const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? v + DELAY_STEP : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? v - DELAY_STEP
      : e.key === 'Home' ? DELAY_MIN : e.key === 'End' ? DELAY_MAX : null;
    if (next === null) return;
    e.preventDefault();
    setDelay(next);
  };
  const pct = ((prefs.hoverDelay - DELAY_MIN) / (DELAY_MAX - DELAY_MIN)) * 100;
  return (
    <div className="settings-body">
      <SettingsRow label={t('settings.preview.mode')} labelId={`${id}-mode`}>
        <div role="radiogroup" aria-labelledby={`${id}-mode`} className="radio-list">
          {MODES.map(([m, key], i) => (
            <button key={m} type="button" role="radio" data-mode={m} aria-checked={prefs.mode === m} aria-label={t(key)} data-command={`preview.mode.${m}`}
              tabIndex={prefs.mode === m ? 0 : -1} className={`radio-row${prefs.mode === m ? ' on' : ''}`}
              onClick={(e) => { e.currentTarget.focus(); setPreviewMode(m); }} onKeyDown={(e) => onRadioKey(e, i)}>
              <span className="radio-dot" aria-hidden="true" />
              {t(key)}
            </button>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow label={t('settings.preview.delay')} labelId={`${id}-delay`} note={t('settings.preview.delayNote')} noteId={`${id}-note`}>
        <div className="slider-row">
          <div role="slider" tabIndex={0} aria-labelledby={`${id}-delay`} aria-valuemin={DELAY_MIN} aria-valuemax={DELAY_MAX} aria-valuenow={prefs.hoverDelay}
            aria-valuetext={t('settings.preview.delayValue', { ms: prefs.hoverDelay })} aria-disabled={hover ? undefined : 'true'} aria-describedby={`${id}-note`}
            data-command="settings.previewDelay" className={`slider${hover ? '' : ' disabled'}`} onKeyDown={onSliderKey}
            onPointerDown={(e) => {
              if (!hover) return;
              const r = e.currentTarget.getBoundingClientRect();
              const at = (x: number) => Math.round((DELAY_MIN + ((x - r.left) / r.width) * (DELAY_MAX - DELAY_MIN)) / DELAY_STEP) * DELAY_STEP;
              setDelay(at(e.clientX));
            }}>
            <span className="slider-track"><span className="slider-fill" style={{ width: `${pct}%` }} /></span>
            <span className="slider-thumb" style={{ left: `${pct}%` }} />
          </div>
          <span className="slider-value">{t('settings.preview.delayValue', { ms: prefs.hoverDelay })}</span>
        </div>
      </SettingsRow>
    </div>
  );
}

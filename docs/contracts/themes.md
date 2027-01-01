# Themes Cream and Anthracite, and the footer buttons: Interface Contract

- **Status:** 2027-01-01, D-3611. ACs: [`docs/acceptance/themes.md`](../acceptance/themes.md) FR-UX-05 AC-44…AC-48, FR-SET-02 AC-13…AC-17, FR-UX-01 AC-14…AC-16. Amends [ms3-shell.md](ms3-shell.md) §3.5 and [android-phone.md](android-phone.md) §8.7.
- **Writes.** Only `ui_state_set` (Application Support). No vault file, no new IPC command.

## 1. State

`UiStateDto` (`ui-state.json`):

```ts
theme: 'system' | 'light' | 'cream' | 'anthracite' | 'dark';   // default 'system'
themeLight?: 'light' | 'cream';                                // absent: 'light'
themeDark?: 'dark' | 'anthracite';                             // absent: 'dark'
```

An unknown value reads as the default. The event `ui:state` to the capture windows carries `theme`, `themeLight` and `themeDark` besides `dateTime`. `TEGG_THEME` (test build) also takes `cream` and `anthracite`.

## 2. Tokens and the page (`app/ui/src/theme/`)

- `tokens.ts` exports `light`, `cream`, `anthracite`, `dark` and `themes = { light, cream, anthracite, dark }`, all with the same keys; `schemeOf(name): 'light' | 'dark'`.
- On `<html>`: `data-theme` is the theme shown (`light`, `cream`, `anthracite`, `dark`), `data-scheme` its scheme, and `style.colorScheme` the scheme. CSS that depends on dark surfaces uses `[data-scheme="dark"]`.
- On Android `android_window({ dark })` gets `true` for the scheme `dark`.

## 3. Controls

| Control | Role and name | `data-command` |
| --- | --- | --- |
| Footer, Mac and phone | `button` `Theme`, `aria-haspopup` `menu` (Mac) or `dialog` (phone), `aria-expanded` | `app.themeMenu` |
| Footer, Mac and phone | `button` `Vault settings` | `goto.settings/vault` |
| Mac menu | `menu` `Theme` with `menuitemradio` `System`, `Light`, `Cream`, `Anthracite`, `Dark` | `theme.<choice>` |
| Phone sheet | `dialog` `Theme` with `radiogroup` `Theme` and `radio`s of the same names | `theme.<choice>` |
| Settings | `radiogroup` `Theme` (five `radio`s), `When light`, `When dark` | `theme.<choice>`, `theme.whenLight.<light\|cream>`, `theme.whenDark.<anthracite\|dark>` |

The name of the System item is `System`; its second line (`<light> by day, <dark> at night`) is its `aria-description` as well as visible text.

Commands in the registry, section `app`, no shortcut, `needsVault: false`: `theme.cream`, `theme.anthracite`, `theme.whenLight.light`, `theme.whenLight.cream`, `theme.whenDark.anthracite`, `theme.whenDark.dark`. The phone also lists them as always offered, with `app.themeMenu` (title `Theme`), as `app.logoMenu` is. On the Mac `app.themeMenu` only marks the control, as `app.logoMenu` does.

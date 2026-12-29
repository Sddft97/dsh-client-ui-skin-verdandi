# Verdandi · White Vow

> An Aether Gazer Verdandi-themed skin plugin for the DeepSeek Harness Web UI.

**Language / 语言:** [简体中文](README.md) | [English](README.en.md)

[Design specification](docs/design/verdandi-white-vow.md) · [Release checklist](RELEASING.md) · [Asset and rights notice](THIRD_PARTY_NOTICES.md)

![Light mode preview](preview/light.png)

![New-session page (light)](preview/hero-light.png)

## Features

- Deep crimson `#8E2438` identifies navigation, identity, and selected conversations; bridal white keeps reading and editing areas clean; soft gold is reserved for knight crests and interaction details.
- Styles the sidebar, conversation header, chat history, composer, statistics dock, trace view, details pane, settings dialogs, and terminal hosts.
- Incorporates Verdandi motifs including the vow namecard, bridal portrait, rings, Sacred Tree, Sequence Sword, barbecue, and chibi artwork.
- Uses separate light and dark workspace scenes. The character stage scales smoothly with conversation state and adapts to narrow windows, collapsed sidebars, and reduced-motion preferences.
- Keeps the scenic stage while a legibility guard protects text contrast: a bridal veil that only drops when a transcript is present, plus a paper slip behind every process-metadata row and every new-session workspace chip (system prompt, turn failure, process control, turn-tail clock and actions, workspace / preset / branch chips). Worst-case ink ratios are ≥5.3:1 in both palettes.
- Presentation only: the plugin registers no service, does not read or modify model requests, and uploads no data.

![New-session page (dark)](preview/hero-dark.png)

![Dark mode preview](preview/dark.png)

## Installation

From 0.2.0 on, Verdandi maintains **only the standalone plugin** form.

### Standalone plugin (the only maintained channel)

Install from npm:

```powershell
dsh plugin --profile web add @hjbztlbr/dsh-client-ui-skin-verdandi
```

Or from GitHub:

```powershell
dsh plugin --profile web add github:Sddft97/dsh-client-ui-skin-verdandi
```

After installation, enable “Verdandi · White Vow” in the plugin/skin manager and press `Ctrl+F5` to force-refresh the page.

> On the desktop client, install into the `desktop` profile. That profile is managed by the application itself, so `dsh plugin --profile desktop` is refused — install or update it from the in-app plugin manager.

### No longer maintained: skin marketplace (asset form)

Through 0.1.x this repository also shipped an “asset form” loaded by the skin center [`@linxin666/dsh-client-ui-skin-center`](https://github.com/zhu1090093659/dsh-skins) (source at [zhu1090093659/dsh-skins](https://github.com/zhu1090093659/dsh-skins), shipped with the dsh-web bundle). **From 0.2.0 that form is no longer updated from this repository**: “薇儿丹蒂 · 纯白圣誓 (Verdandi · White Vow)” in the skin marketplace stays at 1.0.x and receives no further releases.

Setups already installed through the skin marketplace keep working, but they will not receive fixes. To follow new versions, switch to the standalone plugin above and **disable or remove the asset form in the skin center first** — the two load the same visuals through different mechanisms, and enabling both stacks their rendering.

### Notes

- Full skins modify many of the same host surfaces, so keep only one enabled at a time.

## Appearance modes

Choose Light, Dark, or Follow System under “Settings → General → Appearance” in DSH. If DSH is set to a fixed appearance, changing only the browser or operating-system theme will not override it.

## Update and uninstall

```powershell
# Update
dsh plugin --profile web update @hjbztlbr/dsh-client-ui-skin-verdandi

# Uninstall
dsh plugin --profile web remove @hjbztlbr/dsh-client-ui-skin-verdandi
```

Refresh the page after uninstalling. For setups still on the skin-marketplace asset form: uninstall from the skin list, or delete `skins/verdandi/` under the DSH home.

## Compatibility

- Version 0.2.1 removes the empty crimson bars that appeared below the last reply after BTW history lookups. Verified with BTW `1.6.2` on the DeepSeek Harness `0.4.0-rc.1` Web profile in both light and dark mode. Visible command cards kept their original height.
- Tested with the DeepSeek Harness `0.1.5-rc.1`, `0.1.7-rc.2`, `0.2.0-rc.2`, `0.2.1-rc.2`, `0.2.1-rc.3` and `0.3.0-rc.4` Web profiles; the `0.3.0-rc.5` desktop bundled runtime was audited at package level and shows no host-structure change. Version 0.2.0 fixes assistant messages losing their avatar and paper card on 0.3 -- the host's markdown class now ends at `_markdown`, which the old selector could not match; stops the region adapter from being hijacked by the legacy `data-pane` attributes community plugins stamp onto the layout columns, so the conversation resolves to the conversation root again, plugin pages no longer get the workspace backdrop and character stage, and a collapsed right column carries no decoration; registers the theme token layer only once the `theme` service exists, so the brand colour finally applies outside the panes; and makes the composer statistics strip the whole dock, bringing the context meter onto the same sheet. The 0.1.8 region adapter, the 0.1.7 header/trigger/clock-row work, the 0.2.0 running-status takeover (`[data-chat-running]`; **a 0.2.0 capability** -- earlier shells keep the stock status) and the macOS drag handling are unchanged and stay covered.
- Uses scoped compatibility styles for better-sidebar, AionUI, SSH, Cordis, `.xterm`, and settings portals without replacing terminal ANSI colors or broad system tokens.
- Decorative avatars and character artwork are hidden at smaller viewport sizes so controls and text remain usable.

![Settings compatibility preview](preview/settings.png)

DSH is evolving quickly. If an upgrade causes selector or layout regressions, open an Issue with the DSH version, browser version, affected page, enabled plugin list, and a screenshot.

## Troubleshooting

### The skin is installed but nothing changes

Confirm that the plugin is enabled and other full skins are disabled, then press `Ctrl+F5`. If the problem remains, check the browser console for `__ModuleLoader__` or client-bundle loading errors.

### Buttons or text have poor contrast in Settings

Temporarily disable other plugins that replace global theme tokens. This skin applies compatibility rules only to known DSH host surfaces; include the list of enabled plugins when reporting a reproducible conflict.

### The dark background does not switch

Change the appearance in DSH itself. Browser dark-mode preferences take effect only when DSH is set to Follow System.

## Local development

```powershell
pnpm install
pnpm build
pnpm test
pnpm typecheck
dsh plugin --profile web add link:C:/absolute/path/to/dsh-client-ui-skin-verdandi
```

The package follows the DSH skin-plugin structure: `cordis.patch.yml` registers the bundle row, `skin.json` provides skin metadata, and the client keeps a reversible `apply()` / `dispose()` contract. Runtime styles are scoped under `body[data-dsh-verdandi]`.

## License and assets

Repository code, CSS, build scripts, and original generic ornaments are available under the [MIT License](LICENSE). Character art, scenes, icons, and processed assets from Aether Gazer are excluded from the MIT grant and remain the property of their respective rights holders. This is a free, non-commercial, unofficial fan skin with no affiliation with or endorsement by the game's developers, publishers, operators, or the DeepSeek Harness project.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full asset boundary. A [Simplified Chinese translation](THIRD_PARTY_NOTICES.zh-CN.md) is also available. Rights holders may request attribution corrections, replacement, or removal through GitHub Issues.

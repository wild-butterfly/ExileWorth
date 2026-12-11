# ExileWorth

[![Latest release](https://img.shields.io/github/v/release/wild-butterfly/ExileWorth?label=release&color=c91d35&cacheSeconds=3600)](https://github.com/wild-butterfly/ExileWorth/releases)
[![Downloads](https://img.shields.io/github/downloads/wild-butterfly/ExileWorth/total?color=d5ad6d&cacheSeconds=3600)](https://github.com/wild-butterfly/ExileWorth/releases)
[![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows-151013)](#download)
[![Games](https://img.shields.io/badge/Path%20of%20Exile-1%20%26%202-151013)](#frequently-asked-questions)
[![License: MIT](https://img.shields.io/github/license/wild-butterfly/ExileWorth?color=151013)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/wild-butterfly/ExileWorth?style=social)](https://github.com/wild-butterfly/ExileWorth/stargazers)

**ExileWorth is a free, open-source Path of Exile price checker and trade overlay for macOS and Windows, supporting Path of Exile 1 and Path of Exile 2.** Hover over an item to compare live asking prices from the official trade service. Filter listings by item modifiers, check currency exchange rates, and respond to trade whispers from the game overlay.

ExileWorth was formerly called Vaaluation.

[ExileWorth — PoE price checker for Mac and Windows](https://wild-butterfly.github.io/ExileWorth/) · [Guides](https://wild-butterfly.github.io/ExileWorth/guides/) · [Release notes](https://github.com/wild-butterfly/ExileWorth/releases) · [Report an issue](https://github.com/wild-butterfly/ExileWorth/issues/new/choose)

## Download

| Platform                            | Build                                                                                                                            | Default price check               | Setup                                                                        |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------- |
| macOS 14+ · Apple silicon and Intel | [Download for Mac](https://github.com/wild-butterfly/ExileWorth/releases/download/v0.1.21-macos/ExileWorth-0.1.21-macOS.zip)     | <kbd>Control</kbd> + <kbd>D</kbd> | [Mac setup](https://wild-butterfly.github.io/ExileWorth/guides/install/)     |
| Windows 11 x64 · Preview            | [Download for Windows](https://github.com/wild-butterfly/ExileWorth/releases/download/v0.1.33/ExileWorth-0.1.33-Windows-x64.zip) | <kbd>Alt</kbd> + <kbd>D</kbd>     | [Windows setup](https://wild-butterfly.github.io/ExileWorth/guides/windows/) |

## See it in game

### macOS Price Check

<img src="docs/screenshots/price-check-detail.png" alt="ExileWorth's macOS Price Check overlay, showing a price estimate, modifier filters, and comparable listings" width="415">

### macOS Trades

![ExileWorth's macOS Trades overlay over Path of Exile, showing a sample Goldrim trade whisper and its available actions](docs/screenshots/trades.png)

_The Trades screenshot shows a simulated whisper._

## Features

| Feature                   | What you can do                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Price Check**           | Compare asking prices from the official trade service and refine the search by modifier.                                                                                                             |
| **Trades**                | A buyer's whisper opens the Trades panel in game, and it stays open (through clicks and boss fights) until you close it. Invite, trade, thank or reply with a click. Edit quick replies in Settings. |
| **Currency**              | Browse every Currency Exchange item with prices from GGG's completed trades, any currency as the unit, 24-hour volume, categories, search and sparklines.                                            |
| **Mac price filters**     | Edit minimums beside modifiers, choose Exact or a percentage preset, and optionally combine elemental resistances. Manual searches retain the chosen minimums.                                       |
| **Currency history**      | Open an item chart to inspect 24-hour, 7-day or 30-day completed-trade history. Longer views sample hourly digests daily; unavailable hours remain gaps.                                             |
| **Windows price filters** | Show only listings priced in Alchemy, Chaos, Exalted, or Divine Orbs.                                                                                                                                |

## First launch

- **Mac:** Unzip the signed and notarized build, move `ExileWorth.app` to **Applications**, and open it. Grant Accessibility when prompted so ExileWorth can copy items and send the trade commands you choose. If the app still shows **Permission needed**, [refresh the permission for the installed copy](https://wild-butterfly.github.io/ExileWorth/guides/install/).
- **Windows:** Extract the entire ZIP and run `ExileWorth.exe` from the extracted folder. ExileWorth copies the item with <kbd>Ctrl</kbd> + <kbd>C</kbd> to avoid triggering the game's Alt-based tooltip pin.
- **Both:** Bring Path of Exile to the front, hover an inventory item, and press your price check shortcut. Change the shortcut in **Settings**; the Windows default is **Alt + D**. Existing installations using the previous default migrate once; other custom bindings are kept. Enable **Start with Windows** or **Open at login** to keep ExileWorth ready after sign-in. See the [price check guide](https://wild-butterfly.github.io/ExileWorth/guides/price-check/) for modifier filters and search tips.

## Frequently asked questions

### Which Path of Exile client does ExileWorth support?

ExileWorth supports the English client for Path of Exile 1 and Path of Exile 2, on Windows (from 0.1.28) and Mac (from 0.1.19, preview). Select **PoE 1** or **PoE 2** at the top of the overlay or Price Check page, or under Settings → Game. On Mac, an item copied from the PoE 2 client switches to PoE 2 by itself. PoE 2 checks count Instant Buyout listings by default; change it with the sellers menu beside the currency filter. Use Windowed or Windowed Fullscreen mode for the in-game overlay.

### Where do ExileWorth's item prices come from?

Price Check compares current asking prices on the official Path of Exile trade service. Use modifier filters to compare similar items. Listings show what sellers are asking, and final sale prices can differ. The sellers menu on the in-game window and the Price Check page chooses **Instant Buyout**, **In Person**, or both, on Mac and Windows, for every game the app checks. In Person listings can be bait from sellers who never answer, so Instant Buyout is usually the more reliable price.

### How do I update ExileWorth?

ExileWorth checks for a new version every hour, tells you in the app and in the in-game panel (from Windows 0.1.34 and Mac 0.1.22), and updates itself with one click, so you keep getting fixes without downloading it again:

- **Windows (from 0.1.29):** ExileWorth checks GitHub for the newest Windows release when it starts and every hour. A new version shows a notification and a banner. Click **Update now**: ExileWorth downloads the ZIP, checks it against the SHA-256 checksum GitHub publishes for it, replaces its own files in the folder you extracted it to, and restarts with your settings. If any file cannot be replaced, it puts the old files back and keeps running the version you had. **Settings → Updates** shows your version, has **Check now**, and can turn automatic checks off.
- **Mac (from 0.1.16):** ExileWorth uses [Sparkle](https://sparkle-project.org), the standard updater for Mac apps. It checks when it opens and every hour. When a new version is found you see a banner, the menu-bar icon changes, and **Update now** shows what is new and installs it in place, then reopens ExileWorth. Every update is notarized by Apple and signed with ExileWorth's update key; Sparkle refuses anything else. Scheduled checks never pop up over the game. Use **Settings → Updates** or **Check for Updates…** in the menu-bar menu.

Windows and Mac have separate version numbers (`v0.1.33` is Windows, `v0.1.21-macos` is Mac), and each app only offers its own platform's releases. Versions before Windows 0.1.29 and Mac 0.1.16 cannot update themselves: download the latest version once from the table above, and later updates arrive in the app.

## Privacy

No account and no tracking. An anonymous user count (a random id, Mac or Windows, the game and the app version, every ten minutes while open) shows how many people use the app; turn it off in Settings. Item text is parsed locally, and price searches use the official trade API. Update checks ask GitHub (Windows) or this project's website (Mac) for the newest release and send nothing about you; you can turn them off in Settings. Trade watching is optional and starts off by default. When enabled, the chat log is read locally and trade buttons send one command per press.

Read the [privacy statement](docs/PRIVACY.md) for details.

## Support ExileWorth

ExileWorth is free, with no ads, accounts or paid features, and it stays that way. If it saves you time in your maps:

- ⭐ **[Star this repository](https://github.com/wild-butterfly/ExileWorth)**: stars help other players find ExileWorth.
- 👋 **[Follow wild-butterfly](https://github.com/wild-butterfly)** for new releases and tools.
- 🐞 **[Report a bug or suggest a feature](https://github.com/wild-butterfly/ExileWorth/issues/new/choose)**: feedback decides what gets built next.
- 💬 **Tell your guild or party.** Sharing is the biggest help of all.

## Development

See the [macOS build and development guide](docs/DEVELOPMENT.md), [Windows build instructions](apps/windows/README.md), and [architecture notes](docs/ARCHITECTURE.md).

```bash
npm ci
npm run typecheck && npm run lint && npm test
```

[Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)

ExileWorth is a community project and is not affiliated with or endorsed by Grinding Gear Games. Path of Exile artwork belongs to Grinding Gear Games. IBM Plex is licensed under the SIL Open Font License.

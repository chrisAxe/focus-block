# Focus Block

A free, privacy-respecting Chrome extension that blocks distracting websites on recurring daily schedules. Fully local, zero data collection, no backend.

## Getting Started

### Prerequisites

- Chrome browser with Developer mode enabled
- Node.js 18+ (for CSS development only — not needed to run the extension)

### Load the Extension

1. Go to `chrome://extensions`
2. Enable **Developer mode** (toggle in top-right)
3. Click **Load unpacked** and select this directory
4. Focus Block appears in your toolbar

### Development

The extension uses [Tailwind CSS v4](https://tailwindcss.com/) for styling. The compiled CSS (`styles.css`) is committed to the repo, so you can load the extension without running any build step.

To modify styles:

```bash
npm install          # one-time setup
npm run dev          # watches for changes, auto-recompiles styles.css on every save
```

While `npm run dev` is running, Tailwind automatically rebuilds `styles.css` whenever you edit HTML files or `src/input.css`. Just refresh the browser tab to see updates. If you edit without the watcher running, run `npm run build` before committing.

### Preview UI (no extension install needed)

Preview extension pages directly in the browser for fast design iteration:

```bash
./scripts/preview.sh --all        # all pages + state toggles on one screen (recommended)
./scripts/preview.sh              # open pages individually
./scripts/preview.sh popup        # open just one page
./scripts/preview.sh --urls       # print URLs only
```

The `--all` mode shows every surface at once with toggle buttons for blocked page states (default/escape/passphrase/cooldown) and onboarding steps (1/2/3). It starts a local server on port 3210.

CSS and layout render fully. Chrome APIs won't work (use the unpacked extension for functional testing).

### Build for production

```bash
npm run build        # minified output
```

### Project Structure

```
manifest.json          Extension entry point
background.js          Service worker: rule evaluation, DNR, alarms
storage.js             Data layer: chrome.storage.local/sync
schedule-engine.js     Pure functions: time window evaluation
matching.js            Pure functions: domain matching
popup.html/js          Toolbar popup: status, Focus Now, quick-block
options.html/js        Full settings: schedules, lists, allowlist, usage
blocked.html/js        Block page: countdown, escape actions
onboarding.html/js     First-run flow: templates, commitment phrase
icons.js               Inline SVG icon helper (Lucide-style)
src/input.css          Tailwind source CSS with theme + components
styles.css             Compiled Tailwind output (committed)
presets/*.json          Bundled site lists (social, news, streaming)
```

### Design System

The design system is defined in `src/input.css` using Tailwind v4's `@theme` directive:

- **Surfaces**: warm cream (`bg`) / white (`card`) / elevated (`elev`)
- **Ink**: near-black text scale (`ink` → `ink-4`)
- **Accent**: electric blue (`accent`) for primary actions and active state
- **Typography**: Geist (sans) + Geist Mono (mono)
- **Geometry**: sharp corners (0px radius), hairline rules, `///` mono-cap labels
- **Components**: `btn`, `field`, `chip`, `callout`, `cframe` (corner-tick frame), `toggle`

### No Network Required

The extension makes zero network requests at runtime. No analytics, no telemetry, no external API calls. Google Fonts are loaded via CSS for the Geist typeface — this is the only external request, and it's a stylesheet cached by the browser.

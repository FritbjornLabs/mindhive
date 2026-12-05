# MindHive Web & PWA

**MindHive** is a situational memory, audio/video transcription, and 360° forensic surveillance Progressive Web App (PWA) developed by **Fritbjörn Labs** using React 19, Vite 6, Tailwind CSS 4, TypeScript, Firebase, and `@google/genai`.

- **Live Production App:** [https://fritbjornlabs.com/MindHive/app/](https://fritbjornlabs.com/MindHive/app/)

---

## Third-Party Non-Affiliation & Disclaimer

Fritbjörn Labs and MindHive Systems are independent projects and are **not** affiliated with, endorsed by, sponsored by, or officially associated with **Google** (including **Gemini** and **Gemma**), **Ollama**, any **CLI** tools or vendors, or any other third-party entity, software project, model, or service.

All third-party trademarks, trade names, and logos belong to their respective owners. References to third-party tools, models, or services describe compatibility or user-configured integrations only and do not imply any partnership, sponsorship, or warranty by those third parties.

If you download, clone, build, or run this repository, you do so at your own risk and are responsible for complying with all applicable third-party licenses, terms, and local laws. This software is provided **"AS IS"**, without warranties or conditions of any kind, either express or implied.

For the complete **Master Legal Notice, Apache-2.0 License, Public Source & Privacy Policy (including Google API Limited Use Disclosure), Security Policy, and Product-Specific Risk Disclosures**, see [LEGAL.md](LEGAL.md), [LICENSE](LICENSE), [NOTICE](NOTICE), [SECURITY.md](SECURITY.md), [https://fritbjornlabs.com/license.html](https://fritbjornlabs.com/license.html), and [https://fritbjornlabs.com/privacy.html](https://fritbjornlabs.com/privacy.html).  
**Contact:** `fritbjorn@fritbjornlabs.com` | Website Support Chat ([https://fritbjornlabs.com](https://fritbjornlabs.com)) | Telegram ([@fritbjorn_labs](https://t.me/fritbjorn_labs))

---

## Core Features & Architecture

MindHive runs as a **static BYOK (Bring Your Own Key) PWA** in production on `fritbjornlabs.com`, executing all AI inference directly in the browser via `src/utils/clientGemini.ts` using the user's Google AI Studio API key stored locally in `localStorage['user_gemini_api_key']`.

### Consolidated 2-Screen UI
- **`src/components/LegalAgreementGate.tsx`** — Mandatory pre-use clickwrap gate (wrapping `<App />` in `src/main.tsx`) that prevents camera, microphone, GPS, speech, Wake Lock, and cloud initialization until the user explicitly confirms all 3 required legal, recording-consent, safety, and non-affiliation acknowledgements (versioned in `localStorage['mindhive_legal_agreement_v1']` and revocable anytime from **Settings**).
- **`src/App.tsx`** — 2-tab shell (`capture` | `vault`), Wake Lock, battery telemetry, Firebase Auth/Firestore sync, and local IndexedDB vault state.
- **`src/components/CompactHeader.tsx`** — Compact top bar with live mic/recording/GPS/battery indicators, Car Bluetooth Safe toggle, Cloud sign-in, and Settings.
- **`src/components/UnifiedCapture.tsx`** — Always-on Front + Back split-screen viewfinder (with graceful single-sensor fallback + `Flip`, `Lite`, and `Audio` modes), free live Web Speech-to-Text, crash-proof chunked recording, 1-tap `Emergency` SOS, manual `AI Scan` default ($0 AI cost during everyday driving) with optional `Auto 15s` toggle, and live forensic evidence feed (`clientVisionObserve`, `clientVisionChat`).
- **`src/components/UnifiedVault.tsx`** — Unified Local IndexedDB + Firebase Cloud backup browser with search/filter, inline video/audio playback, media import (`clientTranscribe`), AI re-analysis, download, and Google Docs/Drive export.
- **`src/components/SettingsModal.tsx`** — Gemini API key entry + `Test AI Key` + `Refresh App`, custom Firebase/OAuth overrides, Wake Lock, Car Safe, Install/Shortcuts, Theme, and Clear History.

### Optional Local Node Backend (`server.ts`)
- Used only for local `npm run dev` or optional Express/Node server hosting (`dist/server.cjs` and `dist/server.cjs.map` are excluded from static PWA uploads).

---

## System & Runtime Requirements

### Development / Build Machine
- **Node.js:** v20+ (v22 LTS recommended) with `npm`
- **TypeScript:** ~5.8 (installed via devDependencies)
- **Browser (for testing):** Modern Chromium, Firefox, or Safari with MediaDevices (`getUserMedia`), IndexedDB, Service Worker, and Web Speech API support (HTTPS or `localhost` required for camera/mic/PWA install)

### AI Studio Model Policy
- MindHive requires **audio + image/video multimodal input + structured JSON output** (`responseMimeType: 'application/json'`).
- Primary model in `src/utils/clientGemini.ts`: `gemini-3.1-flash-lite`
- Verified `v1` automatic fallback chain: `['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']`

### Firebase & Google Workspace Cloud Auth
- Default Firebase client configuration lives in `firebase-applet-config.json` (and users can override Firebase Web Config and Google OAuth Client ID directly inside **Settings**).
- Production domains (`fritbjornlabs.com`) must be whitelisted under both **Firebase Authentication → Authorized domains** and **Google Cloud OAuth Web Client** JavaScript origins.

---

## Subdirectory & PWA Rules (`/MindHive/app/`)

MindHive is deployed under a subpath (`/MindHive/app/`), not at domain root:

1. Keep `base: './'` in `vite.config.ts`.
2. Keep relative `./` asset URLs in `index.html`, `public/manifest.json`, `public/sw.js`, and `src/main.tsx`.
3. Bump `CACHE_NAME` in `public/sw.js` whenever shipping frontend updates, and keep HTML navigations (`navigate`, `./`, `index.html`, `manifest.json`) on **Network-First** while bypassing cross-origin API/auth traffic.

---

## Local Development & Production Build

```bash
# Install dependencies
npm install

# Type-check (no emit)
npm run lint

# Run local development server
cp .env.example .env.local
# Add GEMINI_API_KEY to .env.local if using server.ts endpoints
npm run dev

# Build production static PWA + Node bundle
npm run build
```

Production static assets are emitted to `dist/` (upload `dist/` excluding `server.cjs` and `server.cjs.map` to your webhost's `MindHive/app/` subpath; never overwrite root `index.html` or `emblem.webp`).

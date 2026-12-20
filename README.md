<p align="center">
  <img src=".github/assets/logo.png" alt="PDF Viewer logo" width="160" />
</p>

<h1 align="center">PDF Viewer</h1>

<p align="center">
  <strong>Fast, private PDF reading on Android — just tap a PDF file.</strong>
</p>

<p align="center">
  No home-screen icon. No account. No permissions. No network.<br />
  Install it, tap any PDF, and read with smooth continuous scroll.
</p>

<p align="center">
  <a href="https://github.com/SudiptoKumar/PDF-Viewer/actions/workflows/build.yml"><img src="https://github.com/SudiptoKumar/PDF-Viewer/actions/workflows/build.yml/badge.svg" alt="Build" /></a>
  <img src="https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white" alt="Android 8.0+" />
  <img src="https://img.shields.io/badge/version-1.0.6-E30613" alt="Version 1.0.6" />
  <img src="https://img.shields.io/badge/Kotlin-Compose-7F52FF?logo=kotlin&logoColor=white" alt="Kotlin and Compose" />
  <img src="https://img.shields.io/badge/pdf.js-Mozilla-FF7139?logo=mozilla&logoColor=white" alt="Mozilla pdf.js" />
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" />
</p>

## Screenshots

| Reading | Menu |
|---|---|
| <img src=".github/assets/screenshot-reading.png" alt="Reading a PDF with continuous scroll" width="280" /> | <img src=".github/assets/screenshot-menu.png" alt="Viewer menu with Present and Print" width="280" /> |

**Present mode** — full screen, auto-rotated, nothing cut:

<img src=".github/assets/screenshot-present.png" alt="Present mode full screen" width="720" />

## Why PDF Viewer

Most PDF apps want an account, a home screen, a library, and your files in their cloud. PDF Viewer does one job: when you tap a PDF file, it opens — clean, fast, and private. There is nothing else inside, so after install it stays hidden from your home screen and app drawer. It only appears when you open a PDF.

## Features

- **Continuous scroll (default) or One page** — switch anytime from the 3-dot menu; swipe between pages in One page mode
- **Continuous scroll** — all pages stacked vertically; scroll smoothly from page to page, pages render lazily so large PDFs stay fast
- **Hidden after install** — no launcher icon, no home section; tap a PDF file and choose PDF Viewer
- **No permissions** — the app requests zero Android permissions
- **No network** — documents are rendered fully offline in a sandboxed viewer
- **Pinch zoom** — smooth pinch-to-zoom plus preset zoom levels from 25% to 1000%
- **Present mode** — full-screen, full page with nothing cut, swipe to change page, double-tap or Back → Exit
- **Select text** — Copy and Copy all from the top bar
- **Search** — find text in the document from the toolbar search icon, with highlighted results and next / previous jumping
- **Clean toolbar** — only Search and the menu; open, page navigation, outline, share, and properties live in the menu
- **Document outline** — table of contents with nested chapters
- **Encrypted PDFs** — password prompt for protected documents
- **Text selection** — selectable text layer on every page
- **Rotate** — clockwise and counter-clockwise document rotation
- **Share and save as** — send the document on, or save a copy where you want
- **Document properties** — title, author, subject, keywords, dates, producer, PDF version, and page count
- **Page indicator** — current page follows your scroll position
- **Dynamic colour** — Material You theming with light and dark support
- **Crash recovery** — if the renderer crashes, reload the document in place

## How it works

1. Install PDF Viewer.
2. Tap any PDF file in your file manager, downloads, or another app.
3. Choose **PDF Viewer** — set it as the default once and PDFs open straight away.
4. Scroll to read. Tap the page to show or hide the toolbar.

Inside the viewer, the PDF stream is fed into a sandboxed WebView running Mozilla's pdf.js. The WebView gets no access to the network, your files, content providers, or any other data. A strict Content-Security-Policy allows only the static viewer code bundled in the APK, and dynamic code evaluation is disabled.

## Privacy and security

- Zero Android permissions requested
- No internet access, no accounts, no analytics, no ads
- Documents never leave your device
- Sandboxed rendering with a strict Content-Security-Policy
- Legacy insecure `file://` paths from other apps are rejected
- WebView cookies, file access, content access, and network loads are all blocked

## Tech stack

- **Language** — Kotlin with Jetpack Compose and Material 3
- **Rendering** — Mozilla pdf.js in a hardened, sandboxed WebView
- **Minimum Android** — 8.0 (API 26), target API 37
- **Package** — `io.github.sudiptokumar.pdfviewer`
- **Build** — Gradle with the Android Gradle Plugin, Node.js for the viewer bundle

## Build from source

Requirements: JDK 25, Android SDK 37, and Node.js 24.

```sh
git clone https://github.com/SudiptoKumar/PDF-Viewer.git
cd PDF-Viewer
./gradlew assembleDebug
```

The debug APK is written to `app/build/outputs/apk/debug/`. Every push also builds in GitHub Actions — download the APK artifact from the latest successful [Build workflow](https://github.com/SudiptoKumar/PDF-Viewer/actions/workflows/build.yml) run.

## Tests

JavaScript unit tests (Node.js 24+):

```sh
npm ci --ignore-scripts
npm test
```

Android instrumentation tests (connected device or emulator):

```sh
./gradlew connectedAndroidTest
```

## Project structure

- `app/` — Android app: Compose UI, document handling, and the JavaScript bridge
- `viewer/` — the pdf.js viewer page: continuous-scroll rendering, text layer, and outline
- `.github/assets/` — logo and screenshots used in this README
- `.github/workflows/` — CI build and test workflow

## Credits

PDF Viewer is based on the open-source [GrapheneOS PdfViewer](https://github.com/GrapheneOS/PdfViewer) (MIT) and renders documents with [Mozilla pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0). Continuous scroll, the hidden-launcher behaviour, branding, and this release are by Sudipto Kumar. Full licence texts are in [LICENSE](LICENSE) and [PDFJS_LICENSE](PDFJS_LICENSE).

## Author

**Sudipto Kumar**

- GitHub — [github.com/SudiptoKumar](https://github.com/SudiptoKumar)
- Portfolio — [sudiptokumar.vercel.app](https://sudiptokumar.vercel.app)
- X — [@SudiptoKarn](https://x.com/SudiptoKarn)
- Support — [buymeacoffee.com/sudiptokumar](https://buymeacoffee.com/sudiptokumar)

## License

MIT — see [LICENSE](LICENSE). The bundled pdf.js components are Apache-2.0 — see [PDFJS_LICENSE](PDFJS_LICENSE).

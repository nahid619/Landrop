# LANDrop 🌐📁

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)](https://expressjs.com)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

A self-hosted local network file & media server. Point it at a folder, run it on one machine, and any device on the same Wi-Fi can browse, preview, stream, and upload files through a browser — no app install, no cloud, no internet required.

> Want access from anywhere, not just your home Wi-Fi? See the [Google Drive-backed version](#) instead — same features, files live in Drive, deployable to the internet.

<!-- 📸 Add a screenshot or GIF of the file browser / live JSX preview here -->

## Table of contents

- [Quick start](#quick-start)
- [What it does](#what-it-does)
- [Reliable large uploads](#reliable-large-uploads-chunked--resumable)
- [Configuration](#configuration)
- [Security note](#security-note-read-this)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [License](#license)

## Quick start

```bash
npm install
npm start
```

Open the printed "On your Wi-Fi" URL from any other device on the same network.

## What it does

- **Browse** folders and files, with breadcrumb navigation.
- **Preview in-browser** — markdown, code, HTML (rendered live, scripts included), PDF, `.docx`, images — no download needed. Opens in a new tab with full screen space (video/images stay in a quick side panel).
- **Live-render `.jsx` / `.tsx` files** — transpiled in the browser and rendered for real, with working state/interactivity.
- **Stream video/audio** — HTTP Range requests, so playback starts immediately and seeking jumps straight there.
- **Upload** — drag-and-drop or file picker, from any device, into the current folder.
- **Download** — grab the raw file when you want it.
- **Connect popover** — LAN URL, a generic hostname-based URL, and a QR code for quick phone access.

## Reliable large uploads (chunked + resumable)

Files over 50MB are automatically split into 8MB chunks and uploaded one at a time instead of as a single giant request. This matters because a single multi-GB upload as one HTTP request is fragile — any brief Wi-Fi hiccup, the phone's screen locking, or the browser backgrounding the tab kills the *entire* transfer with nothing to show for it.

With chunking:
- If one chunk fails, only that chunk retries (up to 5 attempts, with increasing backoff) — not the whole file.
- If the upload gets interrupted badly enough that even retries don't recover (tab closed, laptop slept, etc.), the failed item in the UI becomes clickable — click it, or just re-drop the same file, and it resumes from wherever the server left off rather than starting over from byte zero.
- Files under 50MB skip all this and use the simpler original single-request upload, since chunking overhead isn't worth it for anything small.

## Configuration

Copy `.env.example` to `.env`:

```
PORT=3000
STORAGE_ROOT=./storage
```

## Security note (read this)

Built for a **trusted home/local network**, not the internet. No login system — anyone who can reach the server's IP on your Wi-Fi can browse, preview, and upload. Don't port-forward this or expose it outside your LAN.

## Project structure

```
server.js                entry point
src/lib/safePath.js       path validation — keeps every route inside STORAGE_ROOT
src/lib/rangeStream.js    HTTP Range request handling (video/audio streaming)
src/lib/renderers.js      markdown/docx → HTML conversion
src/lib/fileTypes.js      extension → preview-category mapping
src/routes/upload.js      single-shot upload (small files) + chunked upload with retry/resume (large files)
src/routes/               /api/files, /api/preview, /api/stream, /api/download, /api/upload
public/js/upload.js       client-side chunking, retry, and resume logic
public/                   rest of the frontend (vanilla HTML/CSS/JS, no build step)
storage/                  default storage root — this is what gets served
```

## Known limitations

- No authentication — LAN-trust model only.
- No file deletion or folder creation from the UI.
- No video transcoding — if a browser can't play a file's codec natively, it won't play (still downloadable).
- JSX/TSX live preview only supports single-file components using `react`/`react-dom` — other imports fall back to source view.
- Abandoned partial chunked uploads (never resumed) are swept from the system temp folder after 24 hours.

## License

MIT — see [LICENSE](LICENSE).


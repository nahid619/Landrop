# REQUIREMENTS — Local Network File & Media Server ("LANDrop")

> Working name: **LANDrop**. Rename freely — this is just so the docs have one consistent name to refer to.

## 1. One-line description

A self-hosted Node.js web app that turns a folder on one PC into a browsable, streamable, uploadable file hub for every device on the same local network — no cloud, no install on client devices, just a browser and a link.

## 2. Goals

- Run entirely on the local network (LAN). No internet dependency, no external services.
- One machine ("host") runs the server and owns the storage folder.
- Any device on the same Wi-Fi ("client") opens `http://<host-local-ip>:<port>` in a browser and gets a full UI — no app install.
- Files can be **previewed in-browser** (not just downloaded) for common formats.
- Video/audio must **stream progressively** (chunked, seekable) — never force a full download before playback starts.
- Any client can **upload** a file of any type; it lands directly in the host's storage folder.
- Any client can **download** any file if they explicitly want the raw file.

## 3. Non-goals (for v1 — explicitly out of scope)

- No user accounts / authentication (v1 assumes "if you're on this Wi-Fi, you're trusted"). Note this as a known limitation, not an oversight.
- No internet-facing deployment, HTTPS, or port-forwarding setup.
- No file editing (preview only — this is not a Google-Docs-style collaborative editor).
- No transcoding of video (we stream the file as-is; if a browser can't play the codec, that's a v2 problem).
- No mobile native app — mobile browsers are a first-class client, but through the browser only.

## 4. Actors

| Actor | Description |
|---|---|
| **Host** | The PC running `node server.js`. Owns the storage folder on its local disk. |
| **Client** | Any device on the same LAN (phone, laptop, tablet) that opens the host's URL in a browser. |

## 5. Functional requirements

### 5.1 File browsing
- FR-1: Client can view a list/grid of all files and folders inside the configured storage root.
- FR-2: Client can navigate into subfolders and back up (breadcrumb navigation).
- FR-3: Each file entry shows: name, type/icon, size, last-modified date.
- FR-4: File list supports basic sort (name, size, date modified) — nice-to-have, not blocking for v1.

### 5.2 In-browser preview (no download required)
- FR-5: Clicking a file opens an in-browser preview appropriate to its type (see §6 support matrix), instead of downloading it.
- FR-6: If a file type has no preview support, the UI clearly falls back to "no preview available — download instead" rather than failing silently or erroring.
- FR-7: Preview must not require the whole file to be pulled into browser memory for large files (esp. video — see FR-8).

### 5.3 Video / audio streaming
- FR-8: Video and audio files stream via **HTTP Range Requests** (`206 Partial Content`), so playback starts immediately and seeking jumps to the correct byte offset without downloading the whole file first.
- FR-9: The native HTML `<video>` / `<audio>` element is used client-side — browser handles buffering/chunk requests automatically once the server supports Range correctly.
- FR-10: Player supports seek, pause/play, volume, fullscreen (all native browser controls — no custom player needed for v1).

### 5.4 Upload
- FR-11: Client can upload one or more files from any device to the host's storage folder, into the currently browsed directory.
- FR-12: Upload UI supports drag-and-drop AND a manual file picker button.
- FR-13: Upload shows progress (percentage or progress bar) for large files.
- FR-14: Server validates upload target path stays inside the storage root (see NFR-2, path traversal protection) — silently rejecting anything that tries to escape it.
- FR-15: Duplicate filename handling: if a file with the same name exists, auto-rename the incoming file (e.g. `photo (1).jpg`) rather than silently overwriting. (Decide/confirm this behavior before building — see Open Questions.)

### 5.5 Download
- FR-16: Client can explicitly download the raw file (forces `Content-Disposition: attachment` instead of inline rendering).
- FR-17: Download works for any file type/size without loading it fully into server memory (stream from disk to response).

### 5.6 UI
- FR-18: Single-page web app, responsive from desktop down to mobile phone width (this is explicitly used from phones on the same Wi-Fi).
- FR-19: Clear visual distinction between "folder" vs "file" vs "currently previewing."
- FR-20: Empty folder and empty search states are handled with a clear message, not a blank screen.

## 6. File type preview support matrix

| Type | Extensions | Preview behavior |
|---|---|---|
| Markdown | `.md` | Rendered as formatted HTML (headings, lists, code blocks, tables) |
| Plain text / code | `.txt`, `.json`, `.js`, `.jsx`, `.ts`, `.py`, `.css`, `.html`, `.yml`, etc. | Shown in a read-only syntax-highlighted code view |
| HTML | `.html` | Rendered live in a sandboxed `<iframe>` (so it displays as a real page, not as code) — toggle between "rendered" and "source" view |
| PDF | `.pdf` | Rendered in-browser via native browser PDF viewer (`<iframe>`/`<embed>` pointing at the file URL) or PDF.js |
| Word docs | `.docx` | Converted to HTML server-side (e.g. via `mammoth`) and rendered read-only |
| Images | `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.svg` | Rendered directly as `<img>` |
| Video | `.mp4`, `.webm`, `.mov`, `.mkv` (browser-codec-dependent) | Streamed via Range requests into `<video>` |
| Audio | `.mp3`, `.wav`, `.ogg`, `.m4a` | Streamed via Range requests into `<audio>` |
| Everything else | any | No inline preview — show file info + prominent "Download" button |

## 7. Non-functional requirements

- NFR-1: **Zero-config startup.** `npm install && npm start` should be enough on the host machine. Storage folder path configurable via a single `.env` value, with a sane default (`./storage`).
- NFR-2: **Path traversal protection.** Every file operation (read, preview, upload, download) must resolve and verify the target path is inside the configured storage root before touching the filesystem. Reject anything else with a 400/403 — this applies to both read paths (`?path=`) and upload target paths.
- NFR-3: **No full-file memory loads.** All file reads for preview/stream/download must use Node streams (`fs.createReadStream`), not `fs.readFile`, for anything above a small size threshold (exception: tiny text/markdown files can be read fully since they're small).
- NFR-4: Server must correctly respond to `Range` headers with `206 Partial Content`, `Content-Range`, `Accept-Ranges: bytes`, and correct `Content-Length` for the requested chunk.
- NFR-5: Reasonably graceful under multiple simultaneous clients (e.g. 2–3 phones + 1 laptop streaming/browsing at once on a home network) — this is a LAN tool for a handful of devices, not a production CDN.
- NFR-6: Clear error handling — a broken/missing file, unsupported type, or failed upload should produce a readable message in the UI, not a raw stack trace or hung request.
- NFR-7: Works over plain HTTP on the local network (no TLS requirement for v1, since it's LAN-only and not internet-exposed).

## 8. API contract (for the build plan to implement against)

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/files?path=<relative-path>` | List contents (files + folders) of a directory inside the storage root |
| `GET` | `/api/preview?path=<relative-path>` | Returns preview-ready content: rendered HTML for markdown/docx, raw text for code, or redirects to `/api/stream` for binary/media types |
| `GET` | `/api/stream?path=<relative-path>` | Streams the raw file, Range-aware (used for video/audio/PDF/images and the `<video>`/`<audio>` `src`) |
| `GET` | `/api/download?path=<relative-path>` | Same as stream but forces `Content-Disposition: attachment` |
| `POST` | `/api/upload?path=<relative-path>` | Multipart upload; saves incoming file(s) into that directory |
| `GET` | `/` | Serves the SPA shell |

All `path` query params are relative paths from the storage root — never absolute host filesystem paths — and must be validated per NFR-2.

## 9. Open questions to settle before/while building

1. **Duplicate upload filenames** — auto-rename vs. overwrite vs. prompt the user? (Recommendation: auto-rename, safest default.)
2. **Max upload size** — any cap, or unlimited (bounded only by disk space)?
3. **Folder creation from the UI** — needed for v1, or is browsing/uploading into existing folders enough?
4. **Delete capability** — the original didn't mention delete; confirm if that's wanted, since it's a meaningfully different risk profile (destructive action from any device on the network).
5. **Persistent "recent uploads" or activity log** — nice-to-have, not required.

## 10. Definition of done (v1)

- Host runs `npm start`, prints the LAN URL to visit (e.g. `Server running at http://192.168.1.42:3000`).
- From a second device on the same Wi-Fi, opening that URL shows the file browser.
- Markdown, code, HTML, PDF, docx, and image files preview inline.
- A video file (e.g. an `.mp4` a few hundred MB) starts playing within ~1–2 seconds and seeking works, confirmed via Range requests in the network tab (`206` responses).
- Uploading a file from a second device makes it appear in the host's actual storage folder on disk.
- Downloading a file from a second device saves the real file, byte-for-byte identical to the source.
- No route allows reading or writing outside the configured storage root.

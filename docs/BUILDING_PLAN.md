# BUILDING PLAN — LANDrop (Local Network File & Media Server)

> Read this alongside `REQUIREMENTS.md` (functional/non-functional spec) and `mockup.html` (target UI look/behavior). This file is the "how to build it, in what order" doc.

## 1. Tech stack decision

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js (LTS) | Chosen ecosystem — see rationale below |
| Server framework | **Express** | Minimal, huge ecosystem, easiest for Range-request + streaming code to stay readable |
| Uploads | **multer** | De facto standard multipart upload handling for Express |
| Markdown rendering | **marked** (or `markdown-it`) | Simple, fast, well-maintained |
| Code/syntax highlighting | **highlight.js** (client-side) | Drop-in, no build step needed |
| DOCX → HTML | **mammoth** | Converts `.docx` to clean HTML server-side |
| PDF preview | Native browser `<iframe>`/`<embed>` pointed at the streamed file URL | No extra library needed — browsers render PDFs natively |
| Frontend | Plain **HTML + CSS + vanilla JS** (no framework) for v1 | Keeps this a zero-build-step project — just `node server.js` and open a browser. A framework (React/Vite) can be a v2 upgrade if the UI grows complex enough to need componentization |
| File streaming | Node's built-in `fs.createReadStream` + manual Range parsing (or Express `res.sendFile`/`send` package, which already handles Range) | Core requirement — see NFR-3/NFR-4 in requirements doc |
| Env config | **dotenv** | Storage path + port configurable via `.env` |

**Why Express + vanilla JS over anything fancier:** this app's hard problems are all backend (safe path resolution, Range requests, streaming uploads) — not frontend state complexity. Keeping the frontend framework-free keeps the whole thing a folder you can `git clone` and run with zero build tooling, which matches the "point a browser at an IP and it just works" spirit of the original.

## 2. Project structure

```
landrop/
├── .env                      # PORT, STORAGE_ROOT
├── .env.example
├── .gitignore                # node_modules, .env, /storage (or keep storage/.gitkeep)
├── package.json
├── server.js                 # entry point — creates Express app, starts listener, prints LAN URL
├── src/
│   ├── routes/
│   │   ├── files.js          # GET /api/files
│   │   ├── preview.js        # GET /api/preview
│   │   ├── stream.js         # GET /api/stream, GET /api/download
│   │   └── upload.js         # POST /api/upload
│   ├── lib/
│   │   ├── safePath.js       # resolves + validates a relative path stays inside STORAGE_ROOT (NFR-2) — used by every route
│   │   ├── fileTypes.js      # extension → category map (markdown/code/image/video/audio/pdf/docx/other)
│   │   ├── rangeStream.js    # Range-header parsing + partial-content response helper (NFR-4)
│   │   └── renderers.js      # markdown→HTML, docx→HTML conversion helpers
│   └── middleware/
│       └── errorHandler.js   # central error handler → readable JSON errors (NFR-6)
├── public/                   # served statically — the frontend
│   ├── index.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── app.js            # app shell, routing between folder view / preview view
│       ├── fileBrowser.js     # directory listing rendering, breadcrumbs
│       ├── preview.js         # preview panel logic (dispatch by file type)
│       └── upload.js          # drag-and-drop + picker + progress bar
└── storage/                  # DEFAULT storage root (gitignored, holds actual files)
```

## 3. Core building blocks — implement in this order

### Phase 1: Skeleton + safe file listing
1. `npm init`, install `express`, `dotenv`.
2. `server.js`: Express app, serves `public/` statically, listens on `PORT` from `.env`, logs the LAN-accessible URL (use Node's `os.networkInterfaces()` to print the actual local IP, not just `localhost` — this matters since clients are *other* devices).
3. `src/lib/safePath.js`: a function `resolveSafePath(storageRoot, relativePath)` that:
   - Joins root + relative path, resolves it, and checks the result is still inside `storageRoot` (compare resolved absolute paths, not string prefixes, to avoid `../` tricks).
   - Throws/returns an error object if it's not.
   - **Every single route below must run its `path` param through this before touching the filesystem.**
4. `GET /api/files?path=`: use `fs.readdir(..., { withFileTypes: true })`, return JSON array of `{ name, type: 'file'|'folder', size, modifiedAt }`.
5. Smoke test: start server, hit `/api/files` from `curl` and from a second device's browser on the same Wi-Fi.

### Phase 2: Raw streaming + download (the trickiest part — do this early, not last)
6. `src/lib/rangeStream.js`: helper that takes `req`, `res`, absolute file path, and mime type; parses the `Range` header (format: `bytes=start-end`), computes the byte slice, and responds with `206` + correct headers + `fs.createReadStream(path, { start, end })`. If no `Range` header is present, fall back to a normal `200` full-file stream.
7. `GET /api/stream?path=`: resolves safe path → detects mime type (use the `mime-types`/`mime` package) → calls the range helper.
8. `GET /api/download?path=`: same as stream, but sets `Content-Disposition: attachment; filename="..."` first.
9. Test explicitly with a large video file: open it directly via `<video src="/api/stream?path=...">` in a browser, confirm (via browser DevTools → Network tab) you see `206 Partial Content` responses and that seeking triggers new range requests instead of re-downloading from byte 0.

### Phase 3: Preview rendering by type
10. `src/lib/fileTypes.js`: extension → category lookup table matching the support matrix in `REQUIREMENTS.md` §6.
11. `src/lib/renderers.js`: `markdownToHtml(text)` via `marked`; `docxToHtml(absolutePath)` via `mammoth.convertToHtml({ path })`.
12. `GET /api/preview?path=`:
    - category = markdown → read file (small, fine to read fully), render via `marked`, return `{ type: 'markdown', html }`.
    - category = code/text → read file, return `{ type: 'code', content, language }` (language inferred from extension for highlight.js).
    - category = docx → convert via mammoth, return `{ type: 'docx', html }`.
    - category = html → return `{ type: 'html', streamUrl: '/api/stream?path=...' }` (frontend renders it in a sandboxed iframe).
    - category = image/video/audio/pdf → return `{ type: <category>, streamUrl: '/api/stream?path=...' }` (frontend uses native `<img>`/`<video>`/`<audio>`/`<iframe>`).
    - category = other/unknown → return `{ type: 'unsupported', downloadUrl: '/api/download?path=...' }`.
13. Wire the frontend `preview.js` to call `/api/preview`, switch on `type`, and render the right element — this directly mirrors the support matrix table, keep them in sync.

### Phase 4: Upload
14. Install `multer`. Configure disk storage with a **dynamic destination function** that resolves `req.query.path` through `safePath.js` before saving there (never trust the client-sent path directly).
15. Handle duplicate filenames per the decision in Requirements §9.1 (recommended default: auto-rename with `(1)`, `(2)`... suffix — implement this in the multer `filename` function).
16. `POST /api/upload?path=`: accepts `multipart/form-data`, one or more files under a `files` field, returns the list of saved filenames.
17. Frontend `upload.js`: drag-and-drop zone + file input, use `XMLHttpRequest` (not `fetch`) specifically because `XMLHttpRequest.upload.onprogress` gives real progress events for the progress bar — `fetch` doesn't expose upload progress as easily.

### Phase 5: Frontend polish
18. Build out `public/` per `mockup.html` — reuse its CSS tokens/structure directly rather than re-deriving the design.
19. Responsive pass: test at phone width (this app is explicitly used from phones).
20. Empty states, error states (NFR-6): failed preview, failed upload, empty folder.

### Phase 6: Hardening pass
21. Re-verify NFR-2 explicitly: try `path=../../../etc/passwd`-style requests against every route and confirm they're rejected.
22. Confirm large-file behavior doesn't spike server memory (check with a multi-GB test file if available — Activity Monitor / Task Manager while streaming).
23. Write the top-level `README.md`: `npm install`, `npm start`, how to find the LAN URL, how to change the storage folder via `.env`.

## 4. package.json dependencies (target)

```json
{
  "dependencies": {
    "express": "^4.x",
    "multer": "^1.x",
    "marked": "^12.x",
    "mammoth": "^1.x",
    "mime-types": "^2.x",
    "dotenv": "^16.x"
  }
}
```
(`highlight.js` is loaded client-side via a `<script>` tag or copied into `public/js/vendor/` — no need to bundle it.)

## 5. Things to explicitly double-check while building (don't skip)

- Every route that takes a `path` query param calls `safePath.js` — grep for `req.query.path` at the end and confirm each usage is guarded.
- Range parsing handles the edge cases: no `Range` header, `Range: bytes=0-`, `Range: bytes=-500` (last 500 bytes), and an out-of-bounds range (should respond `416 Range Not Satisfiable`).
- Upload destination path is validated server-side, not just trusted from the frontend's current folder state.
- `.env` is gitignored; `.env.example` documents `PORT` and `STORAGE_ROOT` with sane defaults.
- The printed startup URL uses the machine's actual LAN IP, not `localhost` — that's the whole point (other devices need a reachable address).

## 6. Suggested first message to Claude Code

> "Read REQUIREMENTS.md, BUILDING_PLAN.md, and mockup.html in this folder, then implement Phase 1 and Phase 2 of the build plan (skeleton + safe file listing + Range-based streaming/download). Ask me before starting Phase 3 if anything in the requirements is ambiguous."

Starting with just Phases 1–2 first (rather than "build the whole thing") keeps the hardest, most safety-critical part (path safety + streaming) reviewable before the rest of the app is layered on top of it.

# Integrating the Annotatable PDF Viewer

This document explains how to mount the viewer in your app and swap the sandbox storage (`localStorage` + static files) for Firebase.

**Apryse version:** 11.13.0 (must match your production license/build).

---

## Architecture

```
Your app
  ├── PdfSource          → PDF bytes (Firebase Storage)
  ├── AnnotationStore    → XFDF sidecar record (Firestore / Storage)
  ├── ViewerUser         → author + read-only flag
  └── PdfViewer (React)  → thin wrapper
        └── createAnnotatablePdfViewer()  → framework-agnostic core
```

The PDF file is **never rewritten**. Only a separate `AnnotationRecord` (JSON envelope + XFDF string) is loaded and saved.

---

## Interfaces you must implement

Defined in [`src/lib/annotationContract.ts`](src/lib/annotationContract.ts):

```ts
export type PdfKey = string;

export interface PdfSource {
  getPdfBytes(key: PdfKey): Promise<ArrayBuffer | Blob>;
}

export interface AnnotationRecord {
  schemaVersion: number;   // start at 1
  pdfKey: PdfKey;
  xfdf: string;            // full XFDF from exportAnnotations()
  updatedAt: string;       // ISO-8601
  updatedBy?: string;
}

export interface AnnotationStore {
  load(key: PdfKey): Promise<AnnotationRecord | null>;
  save(record: AnnotationRecord): Promise<void>;
}

export interface ViewerUser {
  id: string;
  displayName: string;
  readOnly?: boolean;
}
```

### Where they are injected

| Interface | Inject at |
|-----------|-----------|
| `PdfSource` | `PdfViewer` prop `source`, or `createAnnotatablePdfViewer({ source })` |
| `AnnotationStore` | `PdfViewer` prop `store`, or `createAnnotatablePdfViewer({ store })` |
| `ViewerUser` | `PdfViewer` prop `user`, or `createAnnotatablePdfViewer({ user })` |
| `licenseKey` | prop / factory config (do not hardcode in the core) |
| `assetPath` | prop / factory config — URL path where Apryse `core/` + `ui/` are served |

The core module (`annotatablePdfViewer.ts`) depends **only** on these interfaces. Swap `LocalAnnotationStore` / `StaticPdfSource` for your Firebase implementations at the app boundary.

---

## Factory signature

```ts
import { createAnnotatablePdfViewer } from './lib/annotatablePdfViewer';

const viewer = await createAnnotatablePdfViewer({
  container: document.getElementById('viewer')!,
  source: myPdfSource,
  store: myAnnotationStore,
  user: { id: 'AM', displayName: 'Ahmed M' },
  licenseKey: 'YOUR_APRYSE_KEY',
  assetPath: '/lib/webviewer',
});

await viewer.openPdf('Canadian Electrical Code 2021.pdf');
// … user edits annotations (auto-saved, debounced) …
await viewer.saveNow();   // optional explicit flush
await viewer.destroy();   // flush + dispose
```

Returned handle:

| Method | Purpose |
|--------|---------|
| `openPdf(key)` | Fetch bytes via `PdfSource`, load document, import saved XFDF |
| `loadBytes(bytes, key)` | Same load path for local files / custom byte sources |
| `saveNow()` | Flush pending debounced save immediately |
| `destroy()` | Save, remove listeners, dispose WebViewer |

---

## React mount example (~15 lines)

```tsx
import { useRef } from 'react';
import PdfViewer from './components/PdfViewer';
import { FirebasePdfSource } from './firebase/FirebasePdfSource';
import { FirebaseAnnotationStore } from './firebase/FirebaseAnnotationStore';

const source = new FirebasePdfSource();
const store = new FirebaseAnnotationStore();
const user = { id: 'uid-123', displayName: 'Ahmed M' };

function DocumentPage({ pdfKey }) {
  const ref = useRef(null);
  return (
    <PdfViewer
      ref={ref}
      source={source}
      store={store}
      user={user}
      licenseKey={import.meta.env.VITE_APRYSE_LICENSE_KEY}
      assetPath="/apryse/webviewer"
      onReady={({ error }) => { if (error) console.error(error); }}
    />
  );
}
// After onReady: ref.current.openPdf(pdfKey)
```

`PdfViewer` preserves a StrictMode-safe mount/dispose pattern (fresh DOM node per mount, `mountId` guard). Imperative ref API: `openPdf`, `loadDocument(file)`, `saveNow`, `isReady`.

---

## Asset hosting

Apryse needs its static assets served from the path you pass as `assetPath`.

### Sandbox (this repo)

On `npm install`, [`scripts/copy-webviewer.mjs`](scripts/copy-webviewer.mjs) copies from `node_modules/@pdftron/webviewer/public` to:

```
public/lib/webviewer/
  core/
  ui/
```

Pass `assetPath: '/lib/webviewer'`.

### Your app

1. Copy the same `core/` and `ui/` folders into your app's static host (e.g. `public/apryse/webviewer/`).
2. Re-run the copy script after upgrading `@pdftron/webviewer`, or automate it in your build.
3. Pass the public URL path: `assetPath: '/apryse/webviewer'`.

The path must be reachable by the browser (same origin or CDN). Apryse loads these assets independently of your PDF bytes.

---

## Annotation record shape

Stored per `PdfKey` as JSON:

```json
{
  "schemaVersion": 1,
  "pdfKey": "Sample-A.pdf",
  "xfdf": "<?xml version=\"1.0\" encoding=\"UTF-8\"?>…",
  "updatedAt": "2026-06-05T12:00:00.000Z",
  "updatedBy": "AM"
}
```

- **`xfdf`** — full XFDF snapshot from `annotationManager.exportAnnotations()`. Do not hand-roll geometry JSON.
- **`schemaVersion`** — start at `1`. When the envelope changes, bump the version and branch in your `AnnotationStore.load()` / migration layer. XFDF itself is versioned by Apryse; the envelope version is for *your* metadata/wrapping only.
- **`updatedAt` / `updatedBy`** — audit fields; the core sets them on each save.

### Firebase mapping (suggested)

| Piece | Option A | Option B |
|-------|----------|----------|
| PDF bytes | Storage `pdfs/{key}` | same |
| Annotations | Firestore `annotations/{key}` doc | Storage `pdfs/{key}.annotations.json` |

Implement `getPdfBytes` with `getBytes()` / `ref.getDownloadURL()` + `fetch` → `arrayBuffer()`. Implement `load`/`save` with Firestore or Storage; keep the `AnnotationRecord` shape identical.

---

## Multi-user caveat (v1)

A single shared XFDF record per PDF is **last-write-wins**. Two users editing simultaneously may overwrite each other. Acceptable for v1; consider per-user records or merge strategies later.

Read-only sessions: pass `user.readOnly: true` — annotations import but edits and saves are blocked (`enableReadOnlyMode()`).

---

## Known gotchas

1. **Import before ready** — Import XFDF only after `documentViewer` fires `annotationsLoaded`. Importing too early silently drops annotations. The core registers this listener before each `loadDocument`.

2. **Save loop** — On `annotationChanged`, ignore events where `info.imported` is true. Otherwise load → import → save → reload loops. The core guards this.

3. **StrictMode double-mount** — React 18/19 dev runs effects twice. `PdfViewer.jsx` uses a `mountId` guard and disposes stale instances; preserve this if you fork the wrapper.

4. **Asset path** — `assetPath` must point to deployed `core/` + `ui/`. Wrong path = blank viewer or 404s in network tab.

5. **Load from bytes, not URLs** — `openPdf` uses `PdfSource.getPdfBytes()` then `loadDocument(blob, { filename, extension: 'pdf' })`. Avoid passing Firebase signed URLs directly to Apryse (CORS/range issues). Fetch bytes yourself, then load the `Blob`.

6. **Firebase CORS** — Configure Storage bucket CORS for your app origin on the *byte fetch*. Loading the resulting `Blob` into Apryse does not need range requests.

7. **License** — Pass `licenseKey` into the factory/props. Sandbox uses `.env`; production uses your real key.

8. **PDF is immutable** — Never embed annotations back into the PDF or re-upload the file. Only persist the sidecar `AnnotationRecord`.

9. **Download not required** — Export/print/download UI is disabled via `webviewerSecurity.js`. Saving annotations uses `exportAnnotations()` → your store; it does not require re-enabling Download.

10. **Flush on exit** — The core debounces saves (~1s) and flushes on `visibilitychange → hidden` and `destroy()`. Call `saveNow()` before navigation if you need an immediate write.

---

## Sandbox reference implementations

| Class | File | Behavior |
|-------|------|----------|
| `LocalAnnotationStore` | `src/lib/LocalAnnotationStore.ts` | `localStorage["annots:" + key]` |
| `StaticPdfSource` | `src/lib/StaticPdfSource.ts` | `fetch('/samples/' + key)` |

Replace with `FirebaseAnnotationStore` + `FirebasePdfSource` implementing the same interfaces.

---

## Acceptance checks

With the dev server running:

```bash
npm run dev          # terminal 1
npm run check:viewer # terminal 2 — Playwright Phase H assertions
```

Tests cover seeded annotation render, debounced save, reload persistence, sample switching without bleed-over, import-not-save, and read-only mode (`?readOnly=1`).

---

## Files to copy into your app

Minimum set for integration:

```
src/lib/annotationContract.ts
src/lib/annotatablePdfViewer.ts
src/lib/webviewerInit.js
src/lib/webviewerSecurity.js
src/components/PdfViewer.jsx   (or call the factory directly without React)
public/lib/webviewer/          (core + ui assets, via copy script)
```

Add your own `PdfSource` and `AnnotationStore` implementations; do not ship `LocalAnnotationStore` in production unless you want offline dev tooling.

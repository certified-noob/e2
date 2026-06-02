# PDF Viewer (React + Vite + Apryse WebViewer)

In-browser PDF viewing and editing powered by [Apryse WebViewer](https://apryse.com/products/webviewer), with export controls disabled (no download, print, share, or save-as from the viewer UI).

## Prerequisites

- Node.js 20+
- Apryse license key ([free trial](https://dev.apryse.com))

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and add your license key:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set `VITE_APRYSE_LICENSE_KEY`.

3. Start the dev server:

   ```bash
   npm run dev
   ```

4. Open the URL shown in the terminal, click **Open PDF**, and select a local PDF.

## Security note

Download, print, share, save-as, copy, and the built-in file picker are disabled via Apryse `disableFeatures` and `disableElements`. This is **client-side UI lockdown**, not DRM. For highly sensitive documents, combine with server-side access control, watermarks, and document permissions.

## Scripts

| Command           | Description              |
| ----------------- | ------------------------ |
| `npm run dev`     | Development server       |
| `npm run build`   | Production build         |
| `npm run preview` | Preview production build |

## Project structure

- `src/components/PdfViewer.jsx` — WebViewer mount and document loading
- `src/lib/webviewerSecurity.js` — Export/print/share lockdown configuration
- `scripts/copy-webviewer.mjs` — Copies WebViewer assets to `public/lib/webviewer` (runs on `npm install`)

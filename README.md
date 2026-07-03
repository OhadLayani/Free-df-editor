# Free PDF Editor

A fully browser-based PDF editor. No installation, no account, no uploads — everything runs on your machine.

**Live app:** https://ohadlayani.github.io/Free-df-editor/

---

## Features

- **View & navigate** — open any PDF, zoom, page through it
- **Annotate** — highlight text, draw freehand, add text labels
- **Edit text** — click any text on a page and retype it
- **Add images** — insert PNG/JPEG images anywhere on a page
- **Fill forms** — fill and flatten PDF form fields
- **Merge PDFs** — combine multiple PDFs into one
- **Split PDF** — extract a page range into a new file
- **Reorder / delete / rotate pages** — full page management via the sidebar
- **Export as images** — render pages to PNG or JPEG (downloaded as ZIP)
- **Compress PDF** — reduce file size using object stream compression
- **Resume builder** — multi-step wizard with 5 templates, font and accent colour choices
- **Signatures** — draw a signature and stamp it onto a page
- **Password removal** — unlock password-protected PDFs
- **Dark / light theme** — toggle in the toolbar, persists across sessions
- **Keyboard shortcuts** — press `?` to see them all

## Privacy

All processing happens in your browser using [pdf-lib](https://github.com/Hopding/pdf-lib) and [PDF.js](https://mozilla.github.io/pdf.js/). Your files are never uploaded anywhere.

## Run locally

```bash
cd frontend
npm install
npm run dev
```

Then open http://localhost:5173.

## Tech stack

- React 18 + TypeScript + Vite
- pdf-lib (PDF generation & editing)
- pdfjs-dist (PDF rendering)
- JSZip (image export)
- Hosted on GitHub Pages via GitHub Actions

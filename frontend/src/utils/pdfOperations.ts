/**
 * Client-side PDF operations — all run in the browser.
 * No data is ever sent to a server; everything stays on the user's machine.
 */
import { PDFDocument, degrees, rgb, StandardFonts } from 'pdf-lib'
import type { TextEdit } from '../App'

async function loadDoc(file: File): Promise<{ doc: PDFDocument; bytes: ArrayBuffer }> {
  const bytes = await file.arrayBuffer()
  const doc = await PDFDocument.load(bytes)
  return { doc, bytes }
}

async function toFile(doc: PDFDocument, name: string): Promise<File> {
  const out = await doc.save()
  return new File([out], name, { type: 'application/pdf' })
}

// ── Reorder pages ────────────────────────────────────────────────────────────
export async function reorderPages(file: File, newOrder: number[]): Promise<File> {
  const srcBytes = await file.arrayBuffer()
  const srcDoc = await PDFDocument.load(srcBytes)
  const newDoc = await PDFDocument.create()
  const zeroIdx = newOrder.map(n => n - 1)
  const copied = await newDoc.copyPages(srcDoc, zeroIdx)
  copied.forEach(p => newDoc.addPage(p))
  return toFile(newDoc, file.name)
}

// ── Delete a page ────────────────────────────────────────────────────────────
export async function deletePage(file: File, pageNum: number): Promise<File> {
  const { doc } = await loadDoc(file)
  doc.removePage(pageNum - 1)
  return toFile(doc, file.name)
}

// ── Rotate a page ────────────────────────────────────────────────────────────
export async function rotatePage(file: File, pageNum: number, angle: number): Promise<File> {
  const { doc } = await loadDoc(file)
  const page = doc.getPage(pageNum - 1)
  const current = page.getRotation().angle
  page.setRotation(degrees((current + angle) % 360))
  return toFile(doc, file.name)
}

// ── Apply text edits ─────────────────────────────────────────────────────────
// Whiteouts the original text region, draws new text on top.
// Works perfectly on white-background PDFs; for coloured backgrounds the
// whiteout box will be white — good enough for the vast majority of documents.
export async function applyTextEdits(file: File, edits: TextEdit[]): Promise<File> {
  const { doc } = await loadDoc(file)
  const pages = doc.getPages()
  const fontCache = new Map<string, Awaited<ReturnType<typeof doc.embedFont>>>()
  const getFont = async () => {
    let f = fontCache.get('hv')
    if (!f) { f = await doc.embedFont(StandardFonts.Helvetica); fontCache.set('hv', f) }
    return f
  }

  // Group edits by page
  const byPage = new Map<number, TextEdit[]>()
  for (const edit of edits) {
    if (!byPage.has(edit.page)) byPage.set(edit.page, [])
    byPage.get(edit.page)!.push(edit)
  }

  for (const [pageNum, pageEdits] of byPage) {
    const page = pages[pageNum - 1]
    if (!page) continue
    const { height: ph } = page.getSize()

    for (const edit of pageEdits) {
      const rs = edit.renderScale
      const pdfX        = edit.canvasX / rs
      const pdfY_top    = edit.canvasY / rs
      const pdfW        = edit.canvasW / rs + 4
      const pdfH        = edit.fontSize / rs * 1.5 + 4
      const pdfYFlipped = ph - pdfY_top - pdfH

      // Whiteout box over original text
      page.drawRectangle({
        x: pdfX - 2, y: pdfYFlipped - 2,
        width: pdfW + 4, height: pdfH + 4,
        color: rgb(1, 1, 1), opacity: 1,
      })

      // Draw replacement text
      const font = await getFont()
      page.drawText(edit.newText, {
        x: pdfX,
        y: pdfYFlipped + (pdfH - edit.fontSize / rs) / 2,
        size: edit.fontSize / rs,
        font, color: rgb(0, 0, 0),
      })
    }
  }

  return toFile(doc, file.name)
}

// ── Merge multiple PDFs into one ─────────────────────────────────────────────
export async function mergePDFs(files: File[]): Promise<File> {
  const merged = await PDFDocument.create()
  for (const file of files) {
    const src = await PDFDocument.load(await file.arrayBuffer())
    const pages = await merged.copyPages(src, src.getPageIndices())
    pages.forEach(p => merged.addPage(p))
  }
  return toFile(merged, 'merged.pdf')
}

// ── Extract a page range from a PDF ──────────────────────────────────────────
export async function splitPDF(file: File, from: number, to: number): Promise<File> {
  const src = await PDFDocument.load(await file.arrayBuffer())
  const newDoc = await PDFDocument.create()
  const indices = Array.from({ length: to - from + 1 }, (_, i) => from - 1 + i)
  const pages = await newDoc.copyPages(src, indices)
  pages.forEach(p => newDoc.addPage(p))
  return toFile(newDoc, `split_p${from}-${to}.pdf`)
}

// ── Re-save PDF to reduce file size (removes unused objects) ─────────────────
export async function compressPDF(file: File): Promise<File> {
  const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
  const out = await doc.save({ useObjectStreams: true })
  return new File([out], file.name.replace(/\.pdf$/i, '') + '_compressed.pdf', { type: 'application/pdf' })
}

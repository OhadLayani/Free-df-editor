import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import type { Annotation, TextEdit, ImageAnnotation, FormFieldValue } from '../App'
import { standardFontFor } from './fonts'
import { applyTextEdits } from './pdfOperations'

function hexToRgb(hex: string) {
  const clean = hex.startsWith('#') ? hex : '#000000'
  const r = parseInt(clean.slice(1, 3), 16) / 255
  const g = parseInt(clean.slice(3, 5), 16) / 255
  const b = parseInt(clean.slice(5, 7), 16) / 255
  return rgb(r, g, b)
}

export async function savePDF(file: File, annotations: Annotation[], textEdits: TextEdit[] = [], images: ImageAnnotation[] = [], formValues: FormFieldValue[] = []) {
  let workingFile = file

  // ── Step 1: Apply text edits client-side (whiteout + redraw) ────────────────
  if (textEdits.length > 0) {
    try {
      workingFile = await applyTextEdits(workingFile, textEdits)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const proceed = confirm(`Could not apply text edits (${msg}).\n\nProceed without text edits?`)
      if (!proceed) return
    }
  }

  // ── Step 2: Apply annotations + form values via pdf-lib ──────────────────────
  const bytes = await workingFile.arrayBuffer()
  const doc   = await PDFDocument.load(bytes)
  const pages = doc.getPages()
  const font  = await doc.embedFont(StandardFonts.Helvetica)
  const fontCache = new Map<string, Awaited<ReturnType<typeof doc.embedFont>>>()
  const getFont = async (family: string | undefined, bold?: boolean, italic?: boolean) => {
    const std = standardFontFor(family, bold, italic)
    let f = fontCache.get(std)
    if (!f) { f = await doc.embedFont(std); fontCache.set(std, f) }
    return f
  }

  // Form values
  try {
    const form = doc.getForm()
    for (const fv of formValues) {
      try {
        const field = form.getField(fv.fieldName)
        if (field.constructor.name === 'PDFTextField') {
          form.getTextField(fv.fieldName).setText(fv.value)
        } else if (field.constructor.name === 'PDFCheckBox') {
          const cb = form.getCheckBox(fv.fieldName)
          fv.value === 'Yes' || fv.value === 'On' ? cb.check() : cb.uncheck()
        }
      } catch { /* skip unknown fields */ }
    }
    if (formValues.length) form.flatten()
  } catch { /* PDF has no form */ }

  for (const ann of annotations) {
    const page = pages[ann.page - 1]
    if (!page) continue
    const { height: pageH, width: pageW } = page.getSize()

    const canvas = document.querySelector('canvas.pdf-canvas') as HTMLCanvasElement | null
    const canvasH = canvas?.height ?? pageH
    const canvasW = canvas?.width  ?? pageW
    const scaleX  = pageW / canvasW
    const scaleY  = pageH / canvasH
    const color   = hexToRgb(ann.color)

    if (ann.type === 'highlight' && ann.x != null) {
      page.drawRectangle({
        x: ann.x! * scaleX,
        y: pageH - (ann.y! + ann.height!) * scaleY,
        width: ann.width! * scaleX, height: ann.height! * scaleY,
        color, opacity: 0.35,
      })
    } else if (ann.type === 'draw' && ann.points?.length) {
      for (let i = 1; i < ann.points.length; i++) {
        const a = ann.points[i - 1], b = ann.points[i]
        page.drawLine({
          start: { x: a.x * scaleX, y: pageH - a.y * scaleY },
          end:   { x: b.x * scaleX, y: pageH - b.y * scaleY },
          thickness: 2, color, opacity: 1,
        })
      }
    } else if (ann.type === 'text' && ann.content) {
      // Pick the closest matching font for the chosen family + bold/italic
      let textFont = font
      try {
        textFont = await getFont(ann.fontFamily, ann.bold, ann.italic)
      } catch { /* fallback */ }
      page.drawText(ann.content, {
        x: ann.tx! * scaleX,
        y: pageH - ann.ty! * scaleY,
        size: (ann.fontSize ?? 16) * scaleY,
        font: textFont, color,
      })
    }
  }

  // ── Images ──────────────────────────────────────────────────────────────────
  for (const img of images) {
    const page = pages[img.page - 1]; if (!page) continue
    const { height: pageH, width: pageW } = page.getSize()
    const canvas = document.querySelector('canvas.pdf-canvas') as HTMLCanvasElement | null
    const canvasH = canvas?.height ?? pageH, canvasW = canvas?.width ?? pageW
    const scaleX = pageW / canvasW, scaleY = pageH / canvasH

    // Fetch image bytes from dataUrl
    const res2 = await fetch(img.dataUrl)
    const arrBuf = await res2.arrayBuffer()
    const isJpeg = img.dataUrl.startsWith('data:image/jpeg') || img.dataUrl.startsWith('data:image/jpg')
    const embedded = isJpeg ? await doc.embedJpg(arrBuf) : await doc.embedPng(arrBuf)

    page.drawImage(embedded, {
      x: img.x * scaleX,
      y: pageH - (img.y + img.height) * scaleY,
      width:  img.width  * scaleX,
      height: img.height * scaleY,
    })
  }

  const out  = await doc.save()
  const blob = new Blob([out], { type: 'application/pdf' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = file.name.replace(/\.pdf$/i, '') + '_edited.pdf'
  a.click()
  URL.revokeObjectURL(url)
}

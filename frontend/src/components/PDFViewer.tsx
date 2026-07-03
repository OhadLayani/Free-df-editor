import { useEffect, useRef, useCallback, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import type { Tool, Annotation, TextEdit, ImageAnnotation, FormFieldValue, SearchMatch, TextStyle } from '../App'
import AnnotationLayer from './AnnotationLayer'
import TextEditLayer from './TextEditLayer'
import './PDFViewer.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString()

interface RawTextItem { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL: boolean }

// PDF.js annotation shape (minimal)
interface PDFAnnotation {
  fieldType?: string; fieldName?: string; subtype: string
  rect: number[]; readOnly?: boolean; multiLine?: boolean
  buttonValue?: string; fieldValue?: string | string[]
}

interface Props {
  pdfFile: File | null; currentPage: number; numPages: number; activeTool: Tool
  activeColor: string; textStyle: TextStyle
  annotations: Annotation[]; textEdits: TextEdit[]
  images: ImageAnnotation[]; formValues: FormFieldValue[]
  searchMatches: SearchMatch[]; searchIdx: number
  pendingImage: string | null
  onPendingImagePlace: (img: ImageAnnotation) => void
  onAnnotationAdd: (a: Annotation) => void; onAnnotationRemove: (id: string) => void
  onAnnotationUpdate: (id: string, patch: Partial<Annotation>) => void
  onTextEditAdd: (te: TextEdit) => void; onTextEditRemove: (id: string) => void
  onImageRemove: (id: string) => void; onImageUpdate: (id: string, patch: Partial<ImageAnnotation>) => void
  onFormValueChange: (fv: FormFieldValue) => void
  onDocumentLoad: (n: number) => void; onPageChange: (p: number) => void; zoom: number
  onFileOpen: (f: File) => void
}

function uid() { return Math.random().toString(36).slice(2) }

export default function PDFViewer({
  pdfFile, currentPage, numPages, activeTool, activeColor, textStyle,
  annotations, textEdits, images, formValues, searchMatches, searchIdx,
  pendingImage, onPendingImagePlace,
  onAnnotationAdd, onAnnotationRemove, onAnnotationUpdate,
  onTextEditAdd, onTextEditRemove, onImageRemove, onImageUpdate,
  onFormValueChange, onDocumentLoad, onPageChange, zoom, onFileOpen,
}: Props) {
  const [dragOver, setDragOver] = useState(false)
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false)
    const file = [...e.dataTransfer.files].find(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    if (file) onFileOpen(file)
  }
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setDragOver(true) }
  const handleDragLeave = () => setDragOver(false)
  const canvasRef        = useRef<HTMLCanvasElement>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement>(null)
  const renderTaskRef    = useRef<pdfjsLib.RenderTask | null>(null)
  const [textItems, setTextItems]     = useState<RawTextItem[]>([])
  const [viewport, setViewport]       = useState<pdfjsLib.PageViewport | null>(null)
  const [formFields, setFormFields]   = useState<PDFAnnotation[]>([])
  const [renderKey, setRenderKey]     = useState(0)
  const renderScale = zoom * 1.5

  const imgDragRef   = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null)
  const imgResizeRef = useRef<{ id: string; startX: number; startY: number; origW: number; origH: number } | null>(null)

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const rect = canvasRef.current?.getBoundingClientRect(); if (!rect) return
      const mx = e.clientX - rect.left, my = e.clientY - rect.top
      if (imgDragRef.current) {
        const d = imgDragRef.current
        onImageUpdate(d.id, { x: d.origX+(mx-d.startX), y: d.origY+(my-d.startY) })
      }
      if (imgResizeRef.current) {
        const r = imgResizeRef.current
        onImageUpdate(r.id, { width: Math.max(20, r.origW+(mx-r.startX)), height: Math.max(20, r.origH+(my-r.startY)) })
      }
    }
    const onUp = () => { imgDragRef.current = null; imgResizeRef.current = null }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
  }, [onImageUpdate])

  const renderPage = useCallback(async (file: File, pageNum: number, scale: number) => {
    const canvas = canvasRef.current; if (!canvas) return
    if (renderTaskRef.current) { renderTaskRef.current.cancel(); renderTaskRef.current = null }
    const url = URL.createObjectURL(file)
    try {
      const doc  = await pdfjsLib.getDocument(url).promise
      onDocumentLoad(doc.numPages)
      const page = await doc.getPage(pageNum)
      const vp   = page.getViewport({ scale })
      canvas.width = vp.width; canvas.height = vp.height
      setViewport(vp)
      const task = page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp })
      renderTaskRef.current = task
      await task.promise
      const tc = await page.getTextContent()
      setTextItems(tc.items.filter((i): i is RawTextItem => 'str' in i))
      const annots = await page.getAnnotations()
      setFormFields(annots.filter((a: PDFAnnotation) => a.subtype === 'Widget' && a.fieldType))
      setRenderKey(k => k+1)
    } catch (e: unknown) {
      if (e instanceof Error && e.name !== 'RenderingCancelledException') throw e
    } finally { URL.revokeObjectURL(url) }
  }, [onDocumentLoad])

  useEffect(() => { if (pdfFile) renderPage(pdfFile, currentPage, renderScale) },
    [pdfFile, currentPage, zoom, renderPage, renderScale])

  // Text-edit preview overlay
  useEffect(() => {
    const src = canvasRef.current; const dst = previewCanvasRef.current
    if (!src || !dst) return
    dst.width = src.width; dst.height = src.height
    const dstCtx = dst.getContext('2d')!
    dstCtx.clearRect(0, 0, dst.width, dst.height)
    const srcCtx = src.getContext('2d')
    for (const edit of textEdits.filter(e => e.page === currentPage)) {
      const x = Math.round(edit.canvasX), y = Math.round(edit.canvasY)
      const w = Math.ceil(edit.canvasW)+6, h = Math.ceil(edit.canvasH)+2
      let bg = 'white'
      if (srcCtx) {
        try {
          const sx = Math.max(0, Math.min(x+2, src.width-1)), sy = Math.max(0, Math.min(y+2, src.height-1))
          const sw = Math.min(8, src.width-sx), sh = Math.min(4, src.height-sy)
          if (sw>0 && sh>0) {
            const d = srcCtx.getImageData(sx,sy,sw,sh).data
            let r=0,g=0,b=0; for (let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2]}
            const n=d.length/4; bg=`rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`
          }
        } catch { /* cross-origin */ }
      }
      dstCtx.fillStyle = bg; dstCtx.fillRect(x-2,y-1,w,h+2)
      dstCtx.fillStyle = '#111'; dstCtx.font = `${edit.fontSize}px Helvetica,Arial,sans-serif`
      dstCtx.textBaseline = 'bottom'; dstCtx.fillText(edit.newText, x, y+h-1)
    }
  }, [textEdits, currentPage, renderKey])

  const placePendingImage = (e: React.MouseEvent) => {
    if (!pendingImage) return
    const rect = canvasRef.current!.getBoundingClientRect()
    const x = e.clientX-rect.left, y = e.clientY-rect.top
    const w = 150, h = 80
    onPendingImagePlace({ id: uid(), page: currentPage, dataUrl: pendingImage, x: x-w/2, y: y-h/2, width: w, height: h })
  }

  const pageAnnotations = annotations.filter(a => a.page === currentPage)
  const pageTextEdits   = textEdits.filter(e => e.page === currentPage)
  const pageImages      = images.filter(i => i.page === currentPage)
  const pageMatches     = searchMatches.filter(m => m.page === currentPage)
  const canvasW = canvasRef.current?.width ?? 0
  const canvasH = canvasRef.current?.height ?? 0

  // Convert PDF form field rect to canvas coords
  const fieldToCanvas = (rect: number[]) => {
    if (!viewport) return null
    const [x1, y1, x2, y2] = rect
    const [cx1, cy2] = viewport.convertToViewportPoint(x1, y1)
    const [cx2, cy1] = viewport.convertToViewportPoint(x2, y2)
    return { left: cx1, top: cy1, width: cx2-cx1, height: cy2-cy1 }
  }

  if (!pdfFile) return (
    <div className={`viewer-empty ${dragOver ? 'drag-over' : ''}`}
      onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      <div className="drop-hint">
        <span>📄</span>
        <p>Open a PDF file to get started</p>
        <p className="sub">Use the Open button in the toolbar, or drag and drop a PDF here</p>
      </div>
    </div>
  )

  return (
    <div className="viewer-scroll" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {dragOver && <div className="drag-overlay"><span>Drop PDF to open</span></div>}
      <div className="viewer-canvas-wrap"
        style={{ cursor: activeTool === 'image' && pendingImage ? 'crosshair' : undefined }}>
        <canvas ref={canvasRef} className="pdf-canvas" />
        <canvas ref={previewCanvasRef} className="preview-canvas" />

        {/* Search highlights */}
        {canvasW > 0 && pageMatches.length > 0 && (
          <svg className="search-overlay" width={canvasW} height={canvasH}>
            {pageMatches.map((m,i) => (
              <rect key={i} x={m.x} y={m.y} width={m.width} height={m.height}
                fill={i===searchIdx ? 'rgba(255,213,0,0.55)' : 'rgba(255,213,0,0.25)'}
                stroke={i===searchIdx ? '#f9a825' : 'none'} strokeWidth={1.5} rx={2} />
            ))}
          </svg>
        )}

        {/* Form fields */}
        {formFields.map((field, i) => {
          const pos = fieldToCanvas(field.rect); if (!pos) return null
          const val = formValues.find(f => f.fieldName === field.fieldName)?.value ?? (field.fieldValue as string ?? '')
          const baseStyle: React.CSSProperties = {
            position: 'absolute', left: pos.left, top: pos.top,
            width: pos.width, height: pos.height,
            background: 'rgba(219, 234, 254, 0.5)', border: '1px solid #3b82f6',
            borderRadius: 2, fontSize: Math.max(pos.height * 0.55, 9),
            padding: '0 3px', boxSizing: 'border-box', outline: 'none',
            fontFamily: 'sans-serif', color: '#111', zIndex: 8,
          }
          if (field.fieldType === 'Tx') return (
            <input key={i} style={baseStyle} value={val}
              onChange={e => onFormValueChange({ fieldName: field.fieldName!, value: e.target.value, page: currentPage })} />
          )
          if (field.fieldType === 'Btn') return (
            <input key={i} type="checkbox" style={{ ...baseStyle, cursor: 'pointer', accentColor: '#3b82f6' }}
              checked={val === 'Yes' || val === 'On'}
              onChange={e => onFormValueChange({ fieldName: field.fieldName!, value: e.target.checked ? 'Yes' : 'Off', page: currentPage })} />
          )
          return null
        })}

        {/* Text-edit remove buttons */}
        {pageTextEdits.map(edit => (
          <button key={edit.id} className="edit-remove-btn"
            style={{ left: edit.canvasX+edit.canvasW+2, top: edit.canvasY-10 }}
            onClick={() => onTextEditRemove(edit.id)} title="Undo this edit">✕</button>
        ))}

        {/* Placed images */}
        {pageImages.map(img => {
          const getXY = (e: React.MouseEvent) => { const r = canvasRef.current!.getBoundingClientRect(); return { x: e.clientX-r.left, y: e.clientY-r.top } }
          return (
            <div key={img.id}
              className={`placed-image ${activeTool==='select' ? 'selectable' : ''}`}
              style={{ left: img.x, top: img.y, width: img.width, height: img.height }}
              onMouseDown={e => {
                if (activeTool !== 'select') return
                e.preventDefault(); e.stopPropagation()
                const {x,y} = getXY(e)
                imgDragRef.current = { id: img.id, startX: x, startY: y, origX: img.x, origY: img.y }
              }}>
              <img src={img.dataUrl} style={{ width:'100%', height:'100%', display:'block' }} draggable={false} />
              {activeTool === 'select' && <>
                <button className="img-remove-btn" onMouseDown={e => e.stopPropagation()} onClick={() => onImageRemove(img.id)}>✕</button>
                <div className="img-resize-handle"
                  onMouseDown={e => { e.preventDefault(); e.stopPropagation(); const {x,y}=getXY(e); imgResizeRef.current={id:img.id,startX:x,startY:y,origW:img.width,origH:img.height} }} />
              </>}
            </div>
          )
        })}

        {/* Image placement overlay */}
        {pendingImage && canvasW > 0 && (
          <div className="image-placement-overlay" style={{ width: canvasW, height: canvasH }} onClick={placePendingImage}>
            <span className="placement-hint">Click to place image</span>
          </div>
        )}

        <AnnotationLayer
          pageAnnotations={pageAnnotations} activeTool={activeTool}
          activeColor={activeColor} textStyle={textStyle}
          currentPage={currentPage} onAnnotationAdd={onAnnotationAdd}
          onAnnotationRemove={onAnnotationRemove} onAnnotationUpdate={onAnnotationUpdate}
          canvasRef={canvasRef} />

        {activeTool === 'edit-pdf' && (
          <TextEditLayer textItems={textItems} viewport={viewport} textEdits={textEdits}
            currentPage={currentPage} renderScale={renderScale}
            onTextEditAdd={onTextEditAdd} onTextEditRemove={onTextEditRemove} canvasRef={canvasRef} />
        )}
      </div>

      {numPages > 0 && (
        <div className="page-nav">
          <button className="page-nav-btn" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)} title="Previous page">‹</button>
          <input className="page-nav-input" type="number" min={1} max={numPages} value={currentPage}
            onChange={e => {
              const v = Number(e.target.value)
              if (v >= 1 && v <= numPages) onPageChange(v)
            }} />
          <span className="page-nav-total">/ {numPages}</span>
          <button className="page-nav-btn" disabled={currentPage >= numPages} onClick={() => onPageChange(currentPage + 1)} title="Next page">›</button>
        </div>
      )}
    </div>
  )
}

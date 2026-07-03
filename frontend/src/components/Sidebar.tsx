import { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import './Sidebar.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.mjs', import.meta.url
).toString()

interface Props {
  pdfFile: File | null; numPages: number; currentPage: number
  onPageSelect: (p: number) => void
  onReorder: (newOrder: number[]) => void
  onDeletePage: (p: number) => void
  onRotatePage: (p: number, angle: number) => void
}

export default function Sidebar({ pdfFile, numPages, currentPage, onPageSelect, onReorder, onDeletePage, onRotatePage }: Props) {
  const [thumbnails, setThumbnails] = useState<string[]>([])
  const [pageOrder, setPageOrder]   = useState<number[]>([])
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null)
  const [reordering, setReordering] = useState(false)
  const dragIdx = useRef<number | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    if (!pdfFile) { setThumbnails([]); setPageOrder([]); return }
    const url = URL.createObjectURL(pdfFile)
    pdfjsLib.getDocument(url).promise.then(async doc => {
      const thumbs: string[] = []
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        const vp = page.getViewport({ scale: 0.2 })
        const canvas = document.createElement('canvas')
        canvas.width = vp.width; canvas.height = vp.height
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
        thumbs.push(canvas.toDataURL())
      }
      if (mountedRef.current) {
        setThumbnails(thumbs)
        setPageOrder(thumbs.map((_, i) => i + 1))
      }
      URL.revokeObjectURL(url)
    })
    return () => { mountedRef.current = false }
  }, [pdfFile])

  if (!pdfFile) return (
    <div className="sidebar sidebar-empty"><p>Open a PDF to begin</p></div>
  )

  const onDragStart = (idx: number) => { dragIdx.current = idx }
  const onDragOver  = (e: React.DragEvent, idx: number) => { e.preventDefault(); setDragOverIdx(idx) }
  const onDrop      = (e: React.DragEvent, toIdx: number) => {
    e.preventDefault()
    const from = dragIdx.current
    if (from === null || from === toIdx) { setDragOverIdx(null); return }
    const next = [...pageOrder]
    const [moved] = next.splice(from, 1); next.splice(toIdx, 0, moved)
    setPageOrder(next); setDragOverIdx(null); dragIdx.current = null
  }
  const onDragEnd = () => setDragOverIdx(null)

  const applyReorder = async () => {
    setReordering(true); await onReorder(pageOrder); setReordering(false)
  }
  const orderChanged = pageOrder.join(',') !== pageOrder.map((_, i) => i + 1).join(',')

  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <span>{numPages} pages</span>
        {orderChanged && (
          <button className="apply-reorder-btn" onClick={applyReorder} disabled={reordering}>
            {reordering ? '…' : '✓ Apply'}
          </button>
        )}
      </div>
      <div className="thumbnails">
        {pageOrder.map((origPage, idx) => (
          <div key={origPage} draggable
            onDragStart={() => onDragStart(idx)}
            onDragOver={e => onDragOver(e, idx)}
            onDrop={e => onDrop(e, idx)}
            onDragEnd={onDragEnd}
            className={`thumb-wrap ${dragOverIdx === idx ? 'drag-over' : ''}`}
          >
            <button className={`thumb ${currentPage === origPage ? 'active' : ''}`}
              onClick={() => onPageSelect(origPage)}>
              <img src={thumbnails[origPage - 1]} alt={`Page ${origPage}`} />
              <span className="thumb-num">{idx + 1}</span>
            </button>
            {/* Page action buttons — shown on hover via CSS */}
            <div className="thumb-actions">
              <button className="thumb-action" title="Rotate left"
                onClick={e => { e.stopPropagation(); onRotatePage(origPage, -90) }}>↺</button>
              <button className="thumb-action" title="Rotate right"
                onClick={e => { e.stopPropagation(); onRotatePage(origPage, 90) }}>↻</button>
              <button className="thumb-action danger" title="Delete page"
                onClick={e => { e.stopPropagation(); if (confirm(`Delete page ${idx + 1}?`)) onDeletePage(origPage) }}>🗑</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

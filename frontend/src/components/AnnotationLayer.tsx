import { useRef, useState, useCallback, useEffect, RefObject } from 'react'
import type { Tool, Annotation, TextStyle } from '../App'
import './AnnotationLayer.css'

interface Props {
  pageAnnotations: Annotation[]
  activeTool: Tool
  activeColor: string
  textStyle: TextStyle
  currentPage: number
  onAnnotationAdd: (a: Annotation) => void
  onAnnotationRemove: (id: string) => void
  onAnnotationUpdate: (id: string, patch: Partial<Annotation>) => void
  canvasRef: RefObject<HTMLCanvasElement | null>
}

function uid() { return Math.random().toString(36).slice(2) }

export default function AnnotationLayer({
  pageAnnotations, activeTool, activeColor, textStyle, currentPage,
  onAnnotationAdd, onAnnotationRemove, onAnnotationUpdate, canvasRef,
}: Props) {
  const overlayRef = useRef<HTMLDivElement>(null)

  // Drawing state
  const [drawing, setDrawing] = useState(false)
  const [drawPoints, setDrawPoints] = useState<{ x: number; y: number }[]>([])
  const [highlightDraft, setHighlightDraft] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)

  // Text editing state
  const [editingText, setEditingText] = useState<{ x: number; y: number; id?: string } | null>(null)
  const [textContent, setTextContent] = useState('')

  // Selection / move state
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; id: string } | null>(null)
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number; origX: number; origY: number; id: string } | null>(null)

  // Deselect on tool change
  useEffect(() => { setSelectedId(null) }, [activeTool])

  // Delete selected with keyboard
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && activeTool === 'select') {
        onAnnotationRemove(selectedId)
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [selectedId, activeTool, onAnnotationRemove])

  const relPos = useCallback((e: React.MouseEvent) => {
    const rect = overlayRef.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }, [])

  const canvasSize = () => {
    const c = canvasRef.current
    return c ? { w: c.width, h: c.height } : { w: 1, h: 1 }
  }

  // ── Mouse handlers ──────────────────────────────────────────────────────────

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    const pos = relPos(e)

    if (activeTool === 'select') {
      // Check if we clicked on an annotation — handled by SVG element onMouseDown
      // If we get here we clicked on empty space → deselect
      setSelectedId(null)
      return
    }
    if (activeTool === 'erase') return
    if (activeTool === 'text') {
      setEditingText(pos)
      setTextContent('')
      return
    }

    startRef.current = pos
    setDrawing(true)
    if (activeTool === 'draw') setDrawPoints([pos])
  }

  const onMouseMove = (e: React.MouseEvent) => {
    // Move selected annotation
    if (dragRef.current) {
      const pos = relPos(e)
      const dx = pos.x - dragRef.current.startX
      const dy = pos.y - dragRef.current.startY
      const ann = pageAnnotations.find(a => a.id === dragRef.current!.id)
      if (!ann) return
      if (ann.type === 'highlight') {
        onAnnotationUpdate(ann.id, { x: dragRef.current.origX + dx, y: dragRef.current.origY + dy })
      } else if (ann.type === 'draw' && ann.points) {
        onAnnotationUpdate(ann.id, {
          points: ann.points.map(p => ({ x: p.x + dx, y: p.y + dy }))
        })
        dragRef.current.origX += dx; dragRef.current.origY += dy
        dragRef.current.startX = pos.x; dragRef.current.startY = pos.y
      } else if (ann.type === 'text') {
        onAnnotationUpdate(ann.id, { tx: dragRef.current.origX + dx, ty: dragRef.current.origY + dy })
      }
      return
    }

    // Resize highlight
    if (resizeRef.current) {
      const pos = relPos(e)
      const dx = pos.x - resizeRef.current.startX
      const dy = pos.y - resizeRef.current.startY
      onAnnotationUpdate(resizeRef.current.id, {
        width: Math.max(8, resizeRef.current.origW + dx),
        height: Math.max(8, resizeRef.current.origH + dy),
      })
      return
    }

    if (!drawing || !startRef.current) return
    const pos = relPos(e)
    if (activeTool === 'draw') {
      setDrawPoints(prev => [...prev, pos])
    } else if (activeTool === 'highlight') {
      const s = startRef.current!
      setHighlightDraft({
        x: Math.min(s.x, pos.x), y: Math.min(s.y, pos.y),
        width: Math.abs(pos.x - s.x), height: Math.abs(pos.y - s.y),
      })
    }
  }

  const onMouseUp = () => {
    dragRef.current = null
    resizeRef.current = null

    if (!drawing) return
    setDrawing(false)
    if (activeTool === 'draw' && drawPoints.length > 1) {
      onAnnotationAdd({ id: uid(), type: 'draw', page: currentPage, color: activeColor, points: drawPoints })
    } else if (activeTool === 'highlight' && highlightDraft && highlightDraft.width > 4 && highlightDraft.height > 4) {
      onAnnotationAdd({ id: uid(), type: 'highlight', page: currentPage, color: activeColor, ...highlightDraft })
    }
    setDrawPoints([])
    setHighlightDraft(null)
    startRef.current = null
  }

  const startDrag = (e: React.MouseEvent, ann: Annotation) => {
    if (activeTool !== 'select') return
    e.stopPropagation()
    setSelectedId(ann.id)
    const pos = relPos(e)
    if (ann.type === 'highlight') {
      dragRef.current = { startX: pos.x, startY: pos.y, origX: ann.x!, origY: ann.y!, id: ann.id }
    } else if (ann.type === 'draw') {
      const first = ann.points![0]
      dragRef.current = { startX: pos.x, startY: pos.y, origX: first.x, origY: first.y, id: ann.id }
    } else if (ann.type === 'text') {
      dragRef.current = { startX: pos.x, startY: pos.y, origX: ann.tx!, origY: ann.ty!, id: ann.id }
    }
  }

  const startResize = (e: React.MouseEvent, ann: Annotation) => {
    e.stopPropagation()
    const pos = relPos(e)
    resizeRef.current = { startX: pos.x, startY: pos.y, origW: ann.width!, origH: ann.height!, origX: ann.x!, origY: ann.y!, id: ann.id }
  }

  const commitText = () => {
    if (!editingText) return
    if (editingText.id) {
      // editing existing
      if (textContent.trim()) onAnnotationUpdate(editingText.id, { content: textContent })
      else onAnnotationRemove(editingText.id)
    } else if (textContent.trim()) {
      onAnnotationAdd({ id: uid(), type: 'text', page: currentPage, color: activeColor, tx: editingText.x, ty: editingText.y, content: textContent, fontSize: textStyle.fontSize, fontFamily: textStyle.fontFamily, bold: textStyle.bold, italic: textStyle.italic })
    }
    setEditingText(null)
    setTextContent('')
  }

  const { w, h } = canvasSize()
  const cursor = activeTool === 'select' ? 'default'
    : activeTool === 'erase' ? 'cell'
    : activeTool === 'text' ? 'text'
    : 'crosshair'

  return (
    <div
      ref={overlayRef}
      className="annotation-layer"
      style={{ width: w, height: h, cursor }}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
    >
      <svg width={w} height={h} className="ann-svg">
        {pageAnnotations.map(ann => {
          const selected = selectedId === ann.id
          if (ann.type === 'highlight') return (
            <g key={ann.id}>
              <rect
                x={ann.x} y={ann.y} width={ann.width} height={ann.height}
                fill={ann.color} opacity={0.35}
                className={`ann-shape ${activeTool === 'select' ? 'selectable' : ''} ${activeTool === 'erase' ? 'erasable' : ''}`}
                onMouseDown={e => activeTool === 'select' ? startDrag(e, ann) : undefined}
                onClick={() => activeTool === 'erase' && onAnnotationRemove(ann.id)}
              />
              {selected && <>
                <rect x={ann.x! - 1} y={ann.y! - 1} width={ann.width! + 2} height={ann.height! + 2}
                  fill="none" stroke="#4fc3f7" strokeWidth={1.5} strokeDasharray="4 2" pointerEvents="none" />
                {/* resize handle */}
                <rect
                  x={ann.x! + ann.width! - 5} y={ann.y! + ann.height! - 5} width={10} height={10}
                  fill="#4fc3f7" rx={2} className="resize-handle"
                  onMouseDown={e => startResize(e, ann)}
                />
              </>}
            </g>
          )
          if (ann.type === 'draw' && ann.points) return (
            <g key={ann.id}>
              <polyline
                points={ann.points.map(p => `${p.x},${p.y}`).join(' ')}
                fill="none" stroke={ann.color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
                className={`ann-shape ${activeTool === 'select' ? 'selectable' : ''} ${activeTool === 'erase' ? 'erasable' : ''}`}
                onMouseDown={e => activeTool === 'select' ? startDrag(e, ann) : undefined}
                onClick={() => activeTool === 'erase' && onAnnotationRemove(ann.id)}
              />
              {selected && <polyline
                points={ann.points.map(p => `${p.x},${p.y}`).join(' ')}
                fill="none" stroke="#4fc3f7" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round"
                opacity={0.35} pointerEvents="none"
              />}
            </g>
          )
          return null
        })}

        {/* In-progress draw */}
        {drawing && activeTool === 'draw' && drawPoints.length > 1 && (
          <polyline points={drawPoints.map(p => `${p.x},${p.y}`).join(' ')}
            fill="none" stroke={activeColor} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        )}
        {/* In-progress highlight */}
        {drawing && activeTool === 'highlight' && highlightDraft && (
          <rect x={highlightDraft.x} y={highlightDraft.y} width={highlightDraft.width} height={highlightDraft.height}
            fill={activeColor} opacity={0.35} />
        )}
      </svg>

      {/* Text annotations */}
      {pageAnnotations.filter(a => a.type === 'text').map(ann => {
        const selected = selectedId === ann.id
        if (editingText?.id === ann.id) return null
        return (
          <span
            key={ann.id}
            className={`text-ann ${activeTool === 'select' ? 'selectable' : ''} ${activeTool === 'erase' ? 'erasable' : ''} ${selected ? 'selected' : ''}`}
            style={{ left: ann.tx, top: ann.ty, color: ann.color, fontSize: ann.fontSize, fontFamily: ann.fontFamily, fontWeight: ann.bold ? 'bold' : 'normal', fontStyle: ann.italic ? 'italic' : 'normal' }}
            onMouseDown={e => activeTool === 'select' ? startDrag(e, ann) : undefined}
            onDoubleClick={e => {
              if (activeTool === 'select') {
                e.stopPropagation()
                setEditingText({ x: ann.tx!, y: ann.ty!, id: ann.id })
                setTextContent(ann.content ?? '')
              }
            }}
            onClick={() => activeTool === 'erase' && onAnnotationRemove(ann.id)}
          >
            {ann.content}
          </span>
        )
      })}

      {/* Text input box */}
      {editingText && (
        <input
          autoFocus
          className="text-input"
          style={{ left: editingText.x, top: editingText.y, color: activeColor, fontSize: textStyle.fontSize, fontFamily: textStyle.fontFamily, fontWeight: textStyle.bold ? 'bold' : 'normal', fontStyle: textStyle.italic ? 'italic' : 'normal' }}
          value={textContent}
          onChange={e => setTextContent(e.target.value)}
          onBlur={commitText}
          onKeyDown={e => {
            if (e.key === 'Enter') commitText()
            if (e.key === 'Escape') { setEditingText(null); setTextContent('') }
          }}
        />
      )}
    </div>
  )
}

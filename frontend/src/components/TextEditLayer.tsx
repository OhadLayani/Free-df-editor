import { useState, RefObject } from 'react'
import type * as pdfjsLib from 'pdfjs-dist'
import type { TextEdit } from '../App'
import './TextEditLayer.css'

// pdfjs TextItem shape
interface RawTextItem {
  str: string
  transform: number[]   // [a,b,c,d,e,f]
  width: number
  height: number
  fontName: string
  hasEOL: boolean
}

interface PositionedItem extends RawTextItem {
  cx: number; cy: number   // canvas top-left
  cw: number; ch: number   // canvas size
  fontSize: number
}

interface Props {
  textItems: RawTextItem[]
  viewport: pdfjsLib.PageViewport | null
  textEdits: TextEdit[]
  currentPage: number
  renderScale: number
  onTextEditAdd: (te: TextEdit) => void
  onTextEditRemove: (id: string) => void
  canvasRef: RefObject<HTMLCanvasElement | null>
}

function uid() { return Math.random().toString(36).slice(2) }

function positionItems(items: RawTextItem[], viewport: pdfjsLib.PageViewport): PositionedItem[] {
  return items
    .filter(item => item.str.trim().length > 0)
    .map(item => {
      const [, , , d, e, f] = item.transform
      const fontSize = Math.abs(d)
      // convertToViewportPoint handles the PDF→canvas coordinate flip
      const [cx, cy] = viewport.convertToViewportPoint(e, f)
      const cw = item.width * viewport.scale
      const ch = (item.height || fontSize) * viewport.scale
      return { ...item, cx, cy: cy - ch, cw: Math.max(cw, 4), ch: Math.max(ch, 8), fontSize: fontSize * viewport.scale }
    })
}

export default function TextEditLayer({
  textItems, viewport, textEdits, currentPage, renderScale,
  onTextEditAdd, onTextEditRemove, canvasRef,
}: Props) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null)
  const [draftText, setDraftText] = useState('')

  const canvasW = canvasRef.current?.width ?? 0
  const canvasH = canvasRef.current?.height ?? 0

  if (!viewport || !canvasW) return null

  const positioned = positionItems(textItems, viewport)

  const startEdit = (idx: number, item: PositionedItem) => {
    // Check if there's already an edit for this position
    const existing = textEdits.find(t =>
      t.page === currentPage &&
      Math.abs(t.canvasX - item.cx) < 4 &&
      Math.abs(t.canvasY - item.cy) < 4
    )
    setDraftText(existing?.newText ?? item.str)
    setEditingIdx(idx)
  }

  const commitEdit = (item: PositionedItem) => {
    if (draftText !== item.str && draftText.trim() !== '') {
      onTextEditAdd({
        id: uid(),
        page: currentPage,
        newText: draftText,
        canvasX: item.cx,
        canvasY: item.cy,
        canvasW: item.cw,
        canvasH: item.ch,
        renderScale,
        fontSize: item.fontSize,
      })
    } else if (draftText.trim() === '') {
      // Remove if user blanked it out (treated as erase)
      const existing = textEdits.find(t =>
        t.page === currentPage &&
        Math.abs(t.canvasX - item.cx) < 4 &&
        Math.abs(t.canvasY - item.cy) < 4
      )
      if (existing) onTextEditRemove(existing.id)
    }
    setEditingIdx(null)
    setDraftText('')
  }

  return (
    <div className="text-edit-layer" style={{ width: canvasW, height: canvasH }}>
      {positioned.map((item, idx) => {
        const edit = textEdits.find(t =>
          t.page === currentPage &&
          Math.abs(t.canvasX - item.cx) < 4 &&
          Math.abs(t.canvasY - item.cy) < 4
        )
        const isEditing = editingIdx === idx

        return (
          <div
            key={idx}
            className={`text-item ${edit ? 'edited' : ''} ${isEditing ? 'editing' : ''}`}
            style={{
              left: item.cx,
              top: item.cy,
              width: item.cw,
              height: item.ch,
              fontSize: item.fontSize,
            }}
            title={edit ? `Edited: "${edit.newText}"` : `Click to edit: "${item.str}"`}
            onClick={() => !isEditing && startEdit(idx, item)}
          >
            {isEditing ? (
              <input
                autoFocus
                className="text-item-input"
                value={draftText}
                style={{ fontSize: item.fontSize }}
                onChange={e => setDraftText(e.target.value)}
                onBlur={() => commitEdit(item)}
                onKeyDown={e => {
                  if (e.key === 'Enter') commitEdit(item)
                  if (e.key === 'Escape') { setEditingIdx(null); setDraftText('') }
                }}
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <span className="text-item-label">
                {edit ? edit.newText : item.str}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

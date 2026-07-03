import { useRef, useState, useCallback } from 'react'
import type { Tool, Annotation, TextEdit, ImageAnnotation, FormFieldValue, Modal, SearchMatch, TextStyle } from '../App'
import { savePDF } from '../utils/pdfExport'
import { FONT_NAMES } from '../utils/fonts'
import * as pdfjsLib from 'pdfjs-dist'
import './Toolbar.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString()

const COLORS = ['#ffeb3b', '#4caf50', '#2196f3', '#f44336', '#e91e63', '#ff9800']
const FONTS  = FONT_NAMES

interface Props {
  activeTool: Tool; activeColor: string; textStyle: TextStyle
  onToolChange: (t: Tool) => void; onColorChange: (c: string) => void; onTextStyleChange: (s: TextStyle) => void
  onFileOpen: (f: File) => void; pdfFile: File | null
  annotations: Annotation[]; textEdits: TextEdit[]; images: ImageAnnotation[]; formValues: FormFieldValue[]
  currentPage: number; numPages: number; zoom: number
  onZoomChange: (z: number) => void; onOpenModal: (m: Modal) => void
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void
  searchQuery: string; onSearchChange: (q: string) => void
  searchMatches: SearchMatch[]; onSearchMatchesChange: (m: SearchMatch[]) => void
  searchIdx: number; onSearchIdxChange: (i: number) => void
  onCurrentPageChange: (p: number) => void; onPendingImage: (url: string) => void
  theme: 'dark' | 'light'; onThemeChange: (t: 'dark' | 'light') => void; onShowShortcuts: () => void
}

export default function Toolbar({
  activeTool, activeColor, textStyle, onToolChange, onColorChange, onTextStyleChange,
  onFileOpen, pdfFile, annotations, textEdits, images, formValues,
  zoom, onZoomChange, onOpenModal, canUndo, canRedo, onUndo, onRedo,
  searchQuery, onSearchChange, searchMatches, onSearchMatchesChange,
  searchIdx, onSearchIdxChange, onCurrentPageChange, onPendingImage,
  theme, onThemeChange, onShowShortcuts,
}: Props) {
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const imgInputRef = useRef<HTMLInputElement>(null)
  const [searching, setSearching] = useState(false)
  const [showSearch, setShowSearch] = useState(false)

  const tools: { id: Tool; icon: string; label: string; hotkey: string }[] = [
    { id: 'select',   icon: '↖',  label: 'Select',        hotkey: '1' },
    { id: 'edit-pdf', icon: '📝', label: 'Edit PDF text', hotkey: '2' },
    { id: 'highlight',icon: '▬',  label: 'Highlight',     hotkey: '3' },
    { id: 'draw',     icon: '✏',  label: 'Draw',          hotkey: '4' },
    { id: 'text',     icon: 'T',  label: 'Add text',      hotkey: '5' },
    { id: 'image',    icon: '🖼',  label: 'Place image',   hotkey: '6' },
    { id: 'erase',    icon: '⌫',  label: 'Erase',         hotkey: '7' },
  ]

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const reader = new FileReader()
    reader.onload = ev => { onPendingImage(ev.target!.result as string); onToolChange('image') }
    reader.readAsDataURL(file); e.target.value = ''
  }

  const runSearch = useCallback(async (query: string) => {
    if (!pdfFile || !query.trim()) { onSearchMatchesChange([]); return }
    setSearching(true)
    const url = URL.createObjectURL(pdfFile)
    const matches: SearchMatch[] = []
    try {
      const doc = await pdfjsLib.getDocument(url).promise
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p)
        const vp = page.getViewport({ scale: 1.5 })
        const tc = await page.getTextContent()
        const lq = query.toLowerCase()
        for (const item of tc.items) {
          if (!('str' in item)) continue
          const str = (item as { str: string }).str
          if (str.toLowerCase().includes(lq)) {
            const [,,,d,e,f] = (item as { transform: number[] }).transform
            const [cx,cy] = vp.convertToViewportPoint(e,f)
            const h = Math.abs(d)*vp.scale, w = (item as { width:number }).width*vp.scale
            matches.push({ page: p, x: cx, y: cy-h, width: w, height: h })
          }
        }
      }
    } finally { URL.revokeObjectURL(url); setSearching(false) }
    onSearchMatchesChange(matches); onSearchIdxChange(0)
    if (matches.length) onCurrentPageChange(matches[0].page)
  }, [pdfFile, onSearchMatchesChange, onSearchIdxChange, onCurrentPageChange])

  const gotoMatch = (delta: number) => {
    if (!searchMatches.length) return
    const next = (searchIdx + delta + searchMatches.length) % searchMatches.length
    onSearchIdxChange(next); onCurrentPageChange(searchMatches[next].page)
  }

  const showFontPicker = activeTool === 'text'

  return (
    <div className="toolbar">
      {/* Top row: brand + file actions + undo/redo */}
      <div className="toolbar-row toolbar-row-top">
        <div className="toolbar-section toolbar-brand">
          <span className="brand-icon">📄</span>
          <span className="brand-name">PDF Editor</span>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-section">
          <button className="toolbar-btn new-btn" onClick={() => onOpenModal('new-pdf')}>✨ New</button>
          <button className="toolbar-btn new-btn" onClick={() => onOpenModal('resume')}>📋 Resume</button>
          <label className="toolbar-btn" onClick={() => pdfInputRef.current?.click()}>📂 Open</label>
          <input ref={pdfInputRef} type="file" accept=".pdf" onChange={e => e.target.files?.[0] && onFileOpen(e.target.files[0])} />
          <button className="toolbar-btn" disabled={!pdfFile}
            onClick={() => pdfFile && savePDF(pdfFile, annotations, textEdits, images, formValues)}>
            💾 Save
          </button>
          <button className="toolbar-btn" disabled={!pdfFile} onClick={() => onOpenModal('export')} title="Export as images / compress">⬆ Export</button>
          <button className="toolbar-btn" onClick={() => onOpenModal('merge')}>⊕ Merge</button>
          <button className="toolbar-btn" disabled={!pdfFile} onClick={() => onOpenModal('split')}>✂ Split</button>
          <button className="toolbar-btn" disabled={!pdfFile} onClick={() => onOpenModal('password')}>🔒 Security</button>
        </div>

        <div className="toolbar-spacer" />

        <div className="toolbar-section">
          <button className="toolbar-btn" disabled={!canUndo} onClick={onUndo} title="Undo (Ctrl+Z)">↩ Undo</button>
          <button className="toolbar-btn" disabled={!canRedo} onClick={onRedo} title="Redo (Ctrl+Y)">↪ Redo</button>
          <div className="toolbar-divider" />
          <button className="toolbar-btn tool-btn" onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            {theme === 'dark' ? '☀' : '🌙'}
          </button>
          <button className="toolbar-btn tool-btn" onClick={onShowShortcuts} title="Keyboard shortcuts (?)">⌨</button>
        </div>
      </div>

      {/* Bottom row: tools, style options, zoom, search */}
      <div className="toolbar-row toolbar-row-bottom">
        <div className="toolbar-section">
          {tools.map(t => (
            <button key={t.id}
              className={`toolbar-btn tool-btn ${activeTool === t.id ? 'active' : ''}`}
              onClick={() => { if (t.id === 'image') { imgInputRef.current?.click(); return } onToolChange(t.id) }}
              title={`${t.label} [${t.hotkey}]`}>
              {t.icon}
            </button>
          ))}
          <input ref={imgInputRef} type="file" accept="image/*" onChange={handleImageFile} />
          <button className="toolbar-btn tool-btn" onClick={() => onOpenModal('signature')} title="Draw signature">✍</button>
        </div>

        {/* Font picker — only shown when text tool is active */}
        {showFontPicker && (
          <>
            <div className="toolbar-divider" />
            <div className="toolbar-section font-section">
              <select className="font-select" value={textStyle.fontFamily}
                onChange={e => onTextStyleChange({ ...textStyle, fontFamily: e.target.value })}
                style={{ fontFamily: textStyle.fontFamily }}>
                {FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
              </select>
              <input type="number" className="font-size-input" min={6} max={144}
                value={textStyle.fontSize}
                onChange={e => onTextStyleChange({ ...textStyle, fontSize: Number(e.target.value) })} />
              <button className={`toolbar-btn tool-btn font-btn ${textStyle.bold ? 'active' : ''}`}
                onClick={() => onTextStyleChange({ ...textStyle, bold: !textStyle.bold })} title="Bold"><b>B</b></button>
              <button className={`toolbar-btn tool-btn font-btn ${textStyle.italic ? 'active' : ''}`}
                onClick={() => onTextStyleChange({ ...textStyle, italic: !textStyle.italic })} title="Italic"><i>I</i></button>
            </div>
          </>
        )}

        <div className="toolbar-divider" />

        {/* Colours */}
        <div className="toolbar-section color-section">
          {COLORS.map(c => (
            <button key={c} className={`color-swatch ${activeColor === c ? 'active' : ''}`}
              style={{ background: c }} onClick={() => onColorChange(c)} />
          ))}
          <input type="color" value={activeColor} onChange={e => onColorChange(e.target.value)}
            title="Custom color" className="color-picker" />
        </div>

        <div className="toolbar-spacer" />

        {/* Search */}
        <div className="toolbar-section search-section">
          <button className={`toolbar-btn tool-btn ${showSearch ? 'active' : ''}`}
            onClick={() => { setShowSearch(s => !s); if (showSearch) { onSearchChange(''); onSearchMatchesChange([]) } }}
            title="Search text">🔍</button>
          {showSearch && (<>
            <input className="search-input" placeholder="Search…" value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && runSearch(searchQuery)} />
            <button className="toolbar-btn" onClick={() => runSearch(searchQuery)} disabled={searching}>
              {searching ? '…' : 'Go'}
            </button>
            {searchMatches.length > 0 && (<>
              <span className="search-count">{searchIdx+1}/{searchMatches.length}</span>
              <button className="toolbar-btn" onClick={() => gotoMatch(-1)}>‹</button>
              <button className="toolbar-btn" onClick={() => gotoMatch(1)}>›</button>
            </>)}
          </>)}
        </div>

        <div className="toolbar-divider" />

        {/* Zoom */}
        <div className="toolbar-section zoom-section">
          <button className="toolbar-btn" onClick={() => onZoomChange(Math.max(0.25, zoom-0.25))}>−</button>
          <span className="zoom-label">{Math.round(zoom*100)}%</span>
          <button className="toolbar-btn" onClick={() => onZoomChange(Math.min(4, zoom+0.25))}>+</button>
          <button className="toolbar-btn" onClick={() => onZoomChange(1)} title="Reset zoom">⊡</button>
        </div>
      </div>
    </div>
  )
}

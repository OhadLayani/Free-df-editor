import { useState, useCallback, useEffect } from 'react'
import Toolbar from './components/Toolbar'
import PDFViewer from './components/PDFViewer'
import Sidebar from './components/Sidebar'
import MergeModal from './components/MergeModal'
import SplitModal from './components/SplitModal'
import SignatureModal from './components/SignatureModal'
import PasswordModal from './components/PasswordModal'
import NewPDFModal from './components/NewPDFModal'
import ExportModal from './components/ExportModal'
import ResumeModal from './components/ResumeModal'
import ShortcutsModal from './components/ShortcutsModal'
import { useHistory } from './hooks/useHistory'
import { reorderPages, deletePage, rotatePage, applyTextEdits } from './utils/pdfOperations'
import './App.css'

export type Tool = 'select' | 'highlight' | 'draw' | 'text' | 'erase' | 'edit-pdf' | 'image'
export type Modal = 'merge' | 'split' | 'signature' | 'password' | 'new-pdf' | 'export' | 'resume' | null

export interface TextStyle {
  fontFamily: string
  fontSize: number
  bold: boolean
  italic: boolean
}

export interface TextEdit {
  id: string; page: number; newText: string
  canvasX: number; canvasY: number; canvasW: number; canvasH: number
  renderScale: number; fontSize: number
}

export interface ImageAnnotation {
  id: string; page: number
  dataUrl: string
  x: number; y: number; width: number; height: number
}

export interface Annotation {
  id: string; type: 'highlight' | 'draw' | 'text'; page: number; color: string
  x?: number; y?: number; width?: number; height?: number
  points?: { x: number; y: number }[]
  content?: string; tx?: number; ty?: number; fontSize?: number
  fontFamily?: string; bold?: boolean; italic?: boolean
}

export interface FormFieldValue {
  fieldName: string
  value: string
  page: number
}

export interface SearchMatch {
  page: number
  x: number; y: number; width: number; height: number
}

// Snapshot of all editable state — what gets pushed to history
interface EditorSnapshot {
  annotations: Annotation[]
  textEdits: TextEdit[]
  images: ImageAnnotation[]
  formValues: FormFieldValue[]
}

const EMPTY_SNAPSHOT: EditorSnapshot = {
  annotations: [], textEdits: [], images: [], formValues: [],
}

const SETTINGS_KEY = 'pdfeditor.settings'

interface SavedSettings {
  theme?: 'dark' | 'light'
  textStyle?: TextStyle
  activeColor?: string
  zoom?: number
}

function loadSettings(): SavedSettings {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') } catch { return {} }
}

export default function App() {
  const initialSettings = loadSettings()
  const [pdfFile, setPdfFile]           = useState<File | null>(null)
  const [numPages, setNumPages]         = useState(0)
  const [currentPage, setCurrentPage]   = useState(1)
  const [activeTool, setActiveTool]     = useState<Tool>('select')
  const [activeColor, setActiveColor]   = useState(initialSettings.activeColor ?? '#ffeb3b')
  const [textStyle, setTextStyle]       = useState<TextStyle>(initialSettings.textStyle ?? { fontFamily: 'Helvetica', fontSize: 16, bold: false, italic: false })
  const [zoom, setZoom]                 = useState(initialSettings.zoom ?? 1)
  const [theme, setTheme]               = useState<'dark' | 'light'>(initialSettings.theme ?? 'dark')
  const [modal, setModal]               = useState<Modal>(null)
  const [pendingImage, setPendingImage] = useState<string | null>(null)
  const [searchQuery, setSearchQuery]   = useState('')
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([])
  const [searchIdx, setSearchIdx]       = useState(0)
  const [showShortcuts, setShowShortcuts] = useState(false)

  // Apply + persist theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  // Persist user preferences
  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ theme, textStyle, activeColor, zoom }))
  }, [theme, textStyle, activeColor, zoom])

  // All editable state lives in one history-tracked snapshot
  const { value: snap, set: setSnap, undo, redo, canUndo, canRedo } = useHistory<EditorSnapshot>(EMPTY_SNAPSHOT)

  const handleFileOpen = useCallback((file: File) => {
    setPdfFile(file); setCurrentPage(1); setNumPages(0)
    setSnap(EMPTY_SNAPSHOT)
    setSearchMatches([]); setSearchQuery('')
  }, [setSnap])

  // Helpers to mutate the snapshot (each call pushes to history)
  const addAnnotation    = useCallback((a: Annotation)    => setSnap(s => ({ ...s, annotations: [...s.annotations, a] })), [setSnap])
  const removeAnnotation = useCallback((id: string)        => setSnap(s => ({ ...s, annotations: s.annotations.filter(a => a.id !== id) })), [setSnap])
  const updateAnnotation = useCallback((id: string, p: Partial<Annotation>) =>
    setSnap(s => ({ ...s, annotations: s.annotations.map(a => a.id === id ? { ...a, ...p } : a) })), [setSnap])

  const addTextEdit    = useCallback((te: TextEdit) =>
    setSnap(s => ({ ...s, textEdits: [...s.textEdits.filter(x => !(x.page === te.page && Math.abs(x.canvasX - te.canvasX) < 2 && Math.abs(x.canvasY - te.canvasY) < 2)), te] })), [setSnap])
  const removeTextEdit = useCallback((id: string) => setSnap(s => ({ ...s, textEdits: s.textEdits.filter(t => t.id !== id) })), [setSnap])

  const addImage    = useCallback((img: ImageAnnotation) => setSnap(s => ({ ...s, images: [...s.images, img] })), [setSnap])
  const removeImage = useCallback((id: string)            => setSnap(s => ({ ...s, images: s.images.filter(i => i.id !== id) })), [setSnap])
  const updateImage = useCallback((id: string, p: Partial<ImageAnnotation>) =>
    setSnap(s => ({ ...s, images: s.images.map(i => i.id === id ? { ...i, ...p } : i) })), [setSnap])

  const setFormValue = useCallback((fv: FormFieldValue) =>
    setSnap(s => ({ ...s, formValues: [...s.formValues.filter(f => f.fieldName !== fv.fieldName), fv] })), [setSnap])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'z') { e.preventDefault(); undo() }
        if (e.key === 'y' || (e.shiftKey && e.key === 'z')) { e.preventDefault(); redo() }
        if (e.key === 's') { e.preventDefault(); /* save handled in toolbar */ }
      }
      // Tool hotkeys
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const isTyping = (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA'
        const map: Record<string, Tool> = { '1':'select','2':'edit-pdf','3':'highlight','4':'draw','5':'text','6':'image','7':'erase' }
        if (map[e.key] && !isTyping) {
          setActiveTool(map[e.key])
        }
        if (e.key === '?' && !isTyping) {
          e.preventDefault(); setShowShortcuts(s => !s)
        }
        if (e.key === 'Escape' && showShortcuts) setShowShortcuts(false)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [undo, redo, showShortcuts])

  // Page operations — fully client-side, no backend needed
  const handleReorder = useCallback(async (newOrder: number[]) => {
    if (!pdfFile) return
    try {
      const newFile = await reorderPages(pdfFile, newOrder)
      const pageMap: Record<number,number> = {}; newOrder.forEach((orig,i) => { pageMap[orig] = i+1 })
      setSnap(s => ({
        annotations: s.annotations.map(a => ({ ...a, page: pageMap[a.page] ?? a.page })),
        textEdits:   s.textEdits.map(t   => ({ ...t, page: pageMap[t.page] ?? t.page })),
        images:      s.images.map(i      => ({ ...i, page: pageMap[i.page] ?? i.page })),
        formValues:  s.formValues.map(f  => ({ ...f, page: pageMap[f.page] ?? f.page })),
      }))
      setPdfFile(newFile); setCurrentPage(1)
    } catch (e) { alert(e instanceof Error ? e.message : 'Reorder failed') }
  }, [pdfFile, setSnap])

  const handleDeletePage = useCallback(async (pageNum: number) => {
    if (!pdfFile) return
    try {
      const newFile = await deletePage(pdfFile, pageNum)
      setSnap(s => ({
        annotations: s.annotations.filter(a => a.page !== pageNum).map(a => a.page > pageNum ? { ...a, page: a.page-1 } : a),
        textEdits:   s.textEdits.filter(t   => t.page !== pageNum).map(t => t.page > pageNum ? { ...t, page: t.page-1 } : t),
        images:      s.images.filter(i      => i.page !== pageNum).map(i => i.page > pageNum ? { ...i, page: i.page-1 } : i),
        formValues:  s.formValues.filter(f  => f.page !== pageNum).map(f => f.page > pageNum ? { ...f, page: f.page-1 } : f),
      }))
      setPdfFile(newFile); setCurrentPage(p => Math.min(p, numPages-1))
    } catch (e) { alert(e instanceof Error ? e.message : 'Delete failed') }
  }, [pdfFile, numPages, setSnap])

  const handleRotatePage = useCallback(async (pageNum: number, angle: number) => {
    if (!pdfFile) return
    try { setPdfFile(await rotatePage(pdfFile, pageNum, angle)) }
    catch (e) { alert(e instanceof Error ? e.message : 'Rotate failed') }
  }, [pdfFile])

  return (
    <div className="app">
      <Toolbar
        activeTool={activeTool} activeColor={activeColor} textStyle={textStyle}
        onToolChange={setActiveTool} onColorChange={setActiveColor} onTextStyleChange={setTextStyle}
        onFileOpen={handleFileOpen} pdfFile={pdfFile}
        annotations={snap.annotations} textEdits={snap.textEdits} images={snap.images} formValues={snap.formValues}
        currentPage={currentPage} numPages={numPages} zoom={zoom} onZoomChange={setZoom}
        onOpenModal={setModal}
        canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo}
        searchQuery={searchQuery} onSearchChange={setSearchQuery}
        searchMatches={searchMatches} onSearchMatchesChange={setSearchMatches}
        searchIdx={searchIdx} onSearchIdxChange={setSearchIdx}
        onCurrentPageChange={setCurrentPage} onPendingImage={setPendingImage}
        theme={theme} onThemeChange={setTheme} onShowShortcuts={() => setShowShortcuts(true)}
      />
      <div className="workspace">
        <Sidebar
          numPages={numPages} currentPage={currentPage}
          onPageSelect={setCurrentPage} onReorder={handleReorder}
          onDeletePage={handleDeletePage} onRotatePage={handleRotatePage}
          pdfFile={pdfFile}
        />
        <PDFViewer
          pdfFile={pdfFile} currentPage={currentPage} numPages={numPages}
          activeTool={activeTool} activeColor={activeColor} textStyle={textStyle}
          annotations={snap.annotations} textEdits={snap.textEdits}
          images={snap.images} formValues={snap.formValues}
          searchMatches={searchMatches} searchIdx={searchIdx}
          pendingImage={pendingImage} onPendingImagePlace={img => { addImage(img); setPendingImage(null) }}
          onAnnotationAdd={addAnnotation} onAnnotationRemove={removeAnnotation} onAnnotationUpdate={updateAnnotation}
          onTextEditAdd={addTextEdit} onTextEditRemove={removeTextEdit}
          onImageRemove={removeImage} onImageUpdate={updateImage}
          onFormValueChange={setFormValue}
          onDocumentLoad={setNumPages} onPageChange={setCurrentPage} zoom={zoom}
          onFileOpen={handleFileOpen}
        />
      </div>

      {modal === 'new-pdf'   && <NewPDFModal    onClose={() => setModal(null)} onCreated={handleFileOpen} />}
      {modal === 'merge'     && <MergeModal     onClose={() => setModal(null)} />}
      {modal === 'split'     && <SplitModal     pdfFile={pdfFile} numPages={numPages} onClose={() => setModal(null)} />}
      {modal === 'signature' && <SignatureModal  onClose={() => setModal(null)} onConfirm={url => { setPendingImage(url); setActiveTool('image'); setModal(null) }} />}
      {modal === 'password'  && <PasswordModal  pdfFile={pdfFile} onClose={() => setModal(null)} onNewFile={handleFileOpen} />}
      {modal === 'export'    && <ExportModal    pdfFile={pdfFile} onClose={() => setModal(null)} />}
      {modal === 'resume'    && <ResumeModal    onClose={() => setModal(null)} onCreated={handleFileOpen} />}
      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </div>
  )
}

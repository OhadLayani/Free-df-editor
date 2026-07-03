import { useState, useRef } from 'react'
import { PDFDocument, rgb, StandardFonts, PageSizes } from 'pdf-lib'
import './Modal.css'
import './NewPDFModal.css'

interface Props {
  onClose: () => void
  onCreated: (file: File) => void
}

type Tab = 'blank' | 'images' | 'text'

const PAGE_SIZES: Record<string, [number, number]> = {
  'A4':      PageSizes.A4,
  'Letter':  PageSizes.Letter,
  'Legal':   PageSizes.Legal,
  'A3':      PageSizes.A3,
  'A5':      PageSizes.A5,
}

export default function NewPDFModal({ onClose, onCreated }: Props) {
  const [tab, setTab] = useState<Tab>('blank')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Blank options
  const [pageSize, setPageSize] = useState('A4')
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait')
  const [pageCount, setPageCount] = useState(1)
  const [filename, setFilename] = useState('document')

  // From images
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const imgInputRef = useRef<HTMLInputElement>(null)

  // From text
  const [textContent, setTextContent] = useState('')
  const [fontSize, setFontSize] = useState(12)
  const [textFilename, setTextFilename] = useState('document')

  const addImages = (files: FileList | null) => {
    if (!files) return
    setImageFiles(prev => [...prev, ...Array.from(files)])
  }
  const removeImage = (i: number) => setImageFiles(prev => prev.filter((_, idx) => idx !== i))
  const moveUp   = (i: number) => { if (i === 0) return; setImageFiles(p => { const a=[...p];[a[i-1],a[i]]=[a[i],a[i-1]];return a }) }
  const moveDown = (i: number) => { if (i === imageFiles.length-1) return; setImageFiles(p => { const a=[...p];[a[i],a[i+1]]=[a[i+1],a[i]];return a }) }

  const getSize = (): [number, number] => {
    const [w, h] = PAGE_SIZES[pageSize] ?? PageSizes.A4
    return orientation === 'landscape' ? [h, w] : [w, h]
  }

  const createBlank = async () => {
    const doc = await PDFDocument.create()
    const [w, h] = getSize()
    for (let i = 0; i < pageCount; i++) doc.addPage([w, h])
    return doc
  }

  const createFromImages = async () => {
    const doc = await PDFDocument.create()
    for (const file of imageFiles) {
      const buf = await file.arrayBuffer()
      const isJpeg = file.type === 'image/jpeg' || file.type === 'image/jpg'
      const img = isJpeg ? await doc.embedJpg(buf) : await doc.embedPng(buf)
      const page = doc.addPage([img.width, img.height])
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height })
    }
    return doc
  }

  const createFromText = async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const [w, h] = getSize()
    const margin = 50
    const lineH = fontSize * 1.4
    const maxWidth = w - margin * 2

    // Wrap text into lines
    const rawLines = textContent.split('\n')
    const wrapped: string[] = []
    for (const raw of rawLines) {
      if (!raw.trim()) { wrapped.push(''); continue }
      let line = ''
      for (const word of raw.split(' ')) {
        const test = line ? `${line} ${word}` : word
        const tw = font.widthOfTextAtSize(test, fontSize)
        if (tw > maxWidth && line) { wrapped.push(line); line = word }
        else line = test
      }
      if (line) wrapped.push(line)
    }

    // Paginate
    let page = doc.addPage([w, h])
    let y = h - margin
    for (const line of wrapped) {
      if (y < margin + lineH) { page = doc.addPage([w, h]); y = h - margin }
      if (line) page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0,0,0) })
      y -= lineH
    }
    return doc
  }

  const create = async () => {
    setError(''); setLoading(true)
    try {
      let doc: PDFDocument
      let name: string

      if (tab === 'blank') {
        doc = await createBlank()
        name = `${filename || 'document'}.pdf`
      } else if (tab === 'images') {
        if (!imageFiles.length) { setError('Add at least one image'); setLoading(false); return }
        doc = await createFromImages()
        name = `${filename || 'document'}.pdf`
      } else {
        if (!textContent.trim()) { setError('Enter some text'); setLoading(false); return }
        doc = await createFromText()
        name = `${textFilename || 'document'}.pdf`
      }

      const bytes = await doc.save()
      onCreated(new File([bytes], name, { type: 'application/pdf' }))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create PDF')
    } finally { setLoading(false) }
  }

  const tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'blank',  icon: '📄', label: 'Blank' },
    { id: 'images', icon: '🖼', label: 'From Images' },
    { id: 'text',   icon: '📝', label: 'From Text' },
  ]

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal new-pdf-modal">
        <div className="modal-header">
          <h2>✨ New PDF</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {/* Tab bar */}
          <div className="npdf-tabs">
            {tabs.map(t => (
              <button key={t.id} className={`npdf-tab ${tab === t.id ? 'active' : ''}`}
                onClick={() => { setTab(t.id); setError('') }}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          {/* ── Blank ── */}
          {tab === 'blank' && (
            <div className="tab-content">
              <div className="form-row">
                <label className="field-label">
                  Filename
                  <input className="field-input" value={filename}
                    onChange={e => setFilename(e.target.value)} placeholder="document" />
                </label>
              </div>
              <div className="form-row two-col">
                <label className="field-label">
                  Page size
                  <select className="field-input" value={pageSize} onChange={e => setPageSize(e.target.value)}>
                    {Object.keys(PAGE_SIZES).map(s => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label className="field-label">
                  Orientation
                  <select className="field-input" value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')}>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
              </div>
              <div className="form-row">
                <label className="field-label">
                  Number of pages
                  <input type="number" className="field-input" min={1} max={100}
                    value={pageCount} onChange={e => setPageCount(Math.max(1, Number(e.target.value)))} />
                </label>
              </div>
              <p className="modal-hint">
                Creates a blank {pageSize} {orientation} PDF with {pageCount} page{pageCount !== 1 ? 's' : ''}.
                Use the editor tools to add text, images, drawings, and annotations.
              </p>
            </div>
          )}

          {/* ── From Images ── */}
          {tab === 'images' && (
            <div className="tab-content">
              <p className="modal-hint">Each image becomes one page, sized to fit the image exactly.</p>
              <button className="add-btn" onClick={() => imgInputRef.current?.click()}>+ Add Images</button>
              <input ref={imgInputRef} type="file" accept="image/*" multiple
                onChange={e => addImages(e.target.files)} />
              {imageFiles.length > 0 && (
                <ul className="file-list">
                  {imageFiles.map((f, i) => (
                    <li key={i} className="file-item">
                      <span className="file-icon">🖼</span>
                      <span className="file-name">{f.name}</span>
                      <div className="file-actions">
                        <button onClick={() => moveUp(i)}   disabled={i === 0}>↑</button>
                        <button onClick={() => moveDown(i)} disabled={i === imageFiles.length-1}>↓</button>
                        <button onClick={() => removeImage(i)} className="remove-btn">✕</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* ── From Text ── */}
          {tab === 'text' && (
            <div className="tab-content">
              <div className="form-row two-col">
                <label className="field-label">
                  Filename
                  <input className="field-input" value={textFilename}
                    onChange={e => setTextFilename(e.target.value)} placeholder="document" />
                </label>
                <label className="field-label">
                  Font size
                  <input type="number" className="field-input" min={6} max={72}
                    value={fontSize} onChange={e => setFontSize(Number(e.target.value))} />
                </label>
              </div>
              <div className="form-row two-col">
                <label className="field-label">
                  Page size
                  <select className="field-input" value={pageSize} onChange={e => setPageSize(e.target.value)}>
                    {Object.keys(PAGE_SIZES).map(s => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label className="field-label">
                  Orientation
                  <select className="field-input" value={orientation} onChange={e => setOrientation(e.target.value as 'portrait' | 'landscape')}>
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </label>
              </div>
              <label className="field-label">
                Text content
                <textarea className="text-area" rows={10} value={textContent}
                  onChange={e => setTextContent(e.target.value)}
                  placeholder="Type or paste your text here…" />
              </label>
            </div>
          )}

          {error && <p className="modal-error">{error}</p>}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={create} disabled={loading}>
            {loading ? 'Creating…' : '✨ Create PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}

import { useState, useRef } from 'react'
import { mergePDFs } from '../utils/pdfOperations'
import './Modal.css'

interface Props { onClose: () => void }

export default function MergeModal({ onClose }: Props) {
  const [files, setFiles] = useState<File[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return
    setFiles(prev => [...prev, ...Array.from(incoming)])
  }

  const remove = (i: number) => setFiles(prev => prev.filter((_, idx) => idx !== i))
  const moveUp   = (i: number) => { if (i === 0) return; setFiles(p => { const a = [...p]; [a[i-1], a[i]] = [a[i], a[i-1]]; return a }) }
  const moveDown = (i: number) => { if (i === files.length - 1) return; setFiles(p => { const a = [...p]; [a[i], a[i+1]] = [a[i+1], a[i]]; return a }) }

  const merge = async () => {
    if (files.length < 2) { setError('Add at least 2 PDFs'); return }
    setError(''); setLoading(true)
    try {
      const merged = await mergePDFs(files)
      const url = URL.createObjectURL(merged)
      const a = document.createElement('a'); a.href = url; a.download = 'merged.pdf'; a.click()
      URL.revokeObjectURL(url)
      onClose()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Merge failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <h2>⊕ Merge PDFs</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <p className="modal-hint">Add PDFs in the order you want them merged.</p>

          <button className="add-btn" onClick={() => inputRef.current?.click()}>
            + Add PDFs
          </button>
          <input ref={inputRef} type="file" accept=".pdf" multiple onChange={e => addFiles(e.target.files)} />

          {files.length > 0 && (
            <ul className="file-list">
              {files.map((f, i) => (
                <li key={i} className="file-item">
                  <span className="file-icon">📄</span>
                  <span className="file-name">{f.name}</span>
                  <div className="file-actions">
                    <button onClick={() => moveUp(i)} disabled={i === 0} title="Move up">↑</button>
                    <button onClick={() => moveDown(i)} disabled={i === files.length - 1} title="Move down">↓</button>
                    <button onClick={() => remove(i)} title="Remove" className="remove-btn">✕</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {error && <p className="modal-error">{error}</p>}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={merge} disabled={loading || files.length < 2}>
            {loading ? 'Merging…' : `Merge ${files.length} PDFs`}
          </button>
        </div>
      </div>
    </div>
  )
}

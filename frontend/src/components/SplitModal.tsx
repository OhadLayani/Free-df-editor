import { useState } from 'react'
import { splitPDF } from '../utils/pdfOperations'
import './Modal.css'

interface Props {
  pdfFile: File | null
  numPages: number
  onClose: () => void
}

export default function SplitModal({ pdfFile, numPages, onClose }: Props) {
  const [from, setFrom] = useState(1)
  const [to, setTo] = useState(numPages || 1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const split = async () => {
    if (!pdfFile) return
    if (from < 1 || to > numPages || from > to) { setError('Invalid page range'); return }
    setError(''); setLoading(true)
    try {
      const result = await splitPDF(pdfFile, from, to)
      const url = URL.createObjectURL(result)
      const a = document.createElement('a'); a.href = url; a.download = `split_p${from}-${to}.pdf`; a.click()
      URL.revokeObjectURL(url)
      onClose()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Split failed')
    } finally { setLoading(false) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm">
        <div className="modal-header">
          <h2>✂ Split PDF</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <p className="modal-hint">
            Extract a range of pages from <strong>{pdfFile?.name}</strong>
            {numPages > 0 && <> ({numPages} pages total)</>}.
          </p>

          <div className="range-row">
            <label>
              From page
              <input type="number" min={1} max={numPages || 1} value={from}
                onChange={e => setFrom(Number(e.target.value))} />
            </label>
            <span className="range-dash">→</span>
            <label>
              To page
              <input type="number" min={1} max={numPages || 1} value={to}
                onChange={e => setTo(Number(e.target.value))} />
            </label>
          </div>

          <p className="range-preview">
            Extracting {Math.max(0, to - from + 1)} page{to - from !== 0 ? 's' : ''}
          </p>

          {error && <p className="modal-error">{error}</p>}
        </div>

        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={split} disabled={loading || !pdfFile}>
            {loading ? 'Splitting…' : 'Extract & Download'}
          </button>
        </div>
      </div>
    </div>
  )
}

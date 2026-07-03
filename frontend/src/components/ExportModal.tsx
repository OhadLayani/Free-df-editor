import { useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import { compressPDF } from '../utils/pdfOperations'
import './Modal.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).toString()

interface Props { pdfFile: File | null; onClose: () => void }

type Mode = 'images' | 'compress'

export default function ExportModal({ pdfFile, onClose }: Props) {
  const [mode, setMode]       = useState<Mode>('images')
  const [format, setFormat]   = useState<'png' | 'jpeg'>('png')
  const [quality, setQuality] = useState(90)
  const [scale, setScale]     = useState(2)   // render scale for image export
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError]     = useState('')

  const exportImages = async () => {
    if (!pdfFile) return
    setLoading(true); setError(''); setProgress('Loading PDF…')
    const url = URL.createObjectURL(pdfFile)
    try {
      const doc = await pdfjsLib.getDocument(url).promise
      // Dynamically import JSZip only when needed
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      const folder = zip.folder('pages')!

      for (let p = 1; p <= doc.numPages; p++) {
        setProgress(`Rendering page ${p} / ${doc.numPages}…`)
        const page = await doc.getPage(p)
        const vp = page.getViewport({ scale })
        const canvas = document.createElement('canvas')
        canvas.width = vp.width; canvas.height = vp.height
        await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise
        const dataUrl = canvas.toDataURL(format === 'jpeg' ? 'image/jpeg' : 'image/png', quality / 100)
        const base64 = dataUrl.split(',')[1]
        folder.file(`page-${String(p).padStart(3,'0')}.${format}`, base64, { base64: true })
      }

      setProgress('Creating ZIP…')
      const blob = await zip.generateAsync({ type: 'blob' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
      a.download = pdfFile.name.replace(/\.pdf$/i, '') + '_pages.zip'; a.click()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed')
    } finally { URL.revokeObjectURL(url); setLoading(false); setProgress('') }
  }

  const compress = async () => {
    if (!pdfFile) return
    setLoading(true); setError(''); setProgress('Compressing…')
    try {
      const result = await compressPDF(pdfFile)
      const origKB = Math.round(pdfFile.size / 1024)
      const newKB  = Math.round(result.size / 1024)
      const a = document.createElement('a'); a.href = URL.createObjectURL(result)
      a.download = result.name; a.click()
      setProgress(`Done! ${origKB} KB → ${newKB} KB (${Math.round((1-result.size/pdfFile.size)*100)}% smaller)`)
      setLoading(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Compression failed')
      setLoading(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm">
        <div className="modal-header">
          <h2>⬆ Export</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="mode-tabs">
            <button className={`mode-tab ${mode==='images' ? 'active':''}`} onClick={() => { setMode('images'); setError(''); setProgress('') }}>
              🖼 Export as Images
            </button>
            <button className={`mode-tab ${mode==='compress' ? 'active':''}`} onClick={() => { setMode('compress'); setError(''); setProgress('') }}>
              🗜 Compress PDF
            </button>
          </div>

          {mode === 'images' && (
            <>
              <p className="modal-hint">Render each page as an image and download as a ZIP file.</p>
              <div style={{ display:'flex', gap:12 }}>
                <label className="field-label" style={{ flex:1 }}>
                  Format
                  <select className="field-input" value={format} onChange={e => setFormat(e.target.value as 'png'|'jpeg')}>
                    <option value="png">PNG (lossless)</option>
                    <option value="jpeg">JPEG (smaller)</option>
                  </select>
                </label>
                <label className="field-label" style={{ flex:1 }}>
                  Scale (resolution)
                  <select className="field-input" value={scale} onChange={e => setScale(Number(e.target.value))}>
                    <option value={1}>1× (72 dpi)</option>
                    <option value={2}>2× (144 dpi)</option>
                    <option value={3}>3× (216 dpi)</option>
                    <option value={4}>4× (288 dpi)</option>
                  </select>
                </label>
              </div>
              {format === 'jpeg' && (
                <label className="field-label">
                  JPEG quality: {quality}%
                  <input type="range" min={10} max={100} step={5} value={quality}
                    onChange={e => setQuality(Number(e.target.value))}
                    style={{ marginTop:6, width:'100%', accentColor:'var(--accent)' }} />
                </label>
              )}
            </>
          )}

          {mode === 'compress' && (
            <p className="modal-hint">
              Reduce file size using object stream compression.
              Works best on PDFs with lots of unused objects. Runs entirely in your browser — no upload needed.
            </p>
          )}

          {progress && <p style={{ fontSize:13, color: 'var(--accent2)' }}>{progress}</p>}
          {error    && <p className="modal-error">{error}</p>}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={loading || !pdfFile}
            onClick={mode === 'images' ? exportImages : compress}>
            {loading ? progress || '…' : mode === 'images' ? 'Export ZIP' : 'Compress & Download'}
          </button>
        </div>
      </div>
    </div>
  )
}

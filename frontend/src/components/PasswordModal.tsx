import { useState } from 'react'
import './Modal.css'

interface Props {
  pdfFile: File | null
  onClose: () => void
  onNewFile: (f: File) => void
}

type Mode = 'protect' | 'unlock'

export default function PasswordModal({ pdfFile, onClose, onNewFile }: Props) {
  const [mode, setMode] = useState<Mode>('protect')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setError('')
    if (mode === 'protect' && password !== confirm) { setError('Passwords do not match'); return }
    if (!password) { setError('Enter a password'); return }
    if (!pdfFile && mode === 'protect') { setError('No PDF open'); return }

    setLoading(true)
    try {
      const endpoint = mode === 'protect' ? '/protect' : '/unlock'
      const fd = new FormData()
      if (pdfFile) fd.append('file', pdfFile)
      fd.append('password', password)
      const res = await fetch(`http://localhost:8000${endpoint}`, { method: 'POST', body: fd })
      if (res.status === 401) throw new Error('Wrong password')
      if (!res.ok) throw new Error(`Server error ${res.status}`)
      const blob = await res.blob()
      const name = pdfFile?.name ?? 'document.pdf'
      onNewFile(new File([blob], name, { type: 'application/pdf' }))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed — is the backend running?')
    } finally { setLoading(false) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm">
        <div className="modal-header">
          <h2>🔒 Security</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="mode-tabs">
            <button className={`mode-tab ${mode === 'protect' ? 'active' : ''}`} onClick={() => { setMode('protect'); setError('') }}>
              🔒 Protect
            </button>
            <button className={`mode-tab ${mode === 'unlock' ? 'active' : ''}`} onClick={() => { setMode('unlock'); setError('') }}>
              🔓 Unlock
            </button>
          </div>

          <p className="modal-hint">
            {mode === 'protect'
              ? 'Encrypt the current PDF with a password. You will need it to open the file.'
              : 'Remove password protection from an encrypted PDF.'}
          </p>

          {mode === 'unlock' && (
            <label className="field-label">
              PDF file
              <input type="file" accept=".pdf" style={{ display: 'block', marginTop: 6, color: 'var(--text)', fontSize: 13 }}
                onChange={e => e.target.files?.[0] && onNewFile(e.target.files[0])} />
            </label>
          )}

          <label className="field-label">
            Password
            <input type="password" className="field-input" value={password}
              onChange={e => setPassword(e.target.value)} placeholder="Enter password…"
              onKeyDown={e => e.key === 'Enter' && submit()} />
          </label>

          {mode === 'protect' && (
            <label className="field-label">
              Confirm password
              <input type="password" className="field-input" value={confirm}
                onChange={e => setConfirm(e.target.value)} placeholder="Repeat password…"
                onKeyDown={e => e.key === 'Enter' && submit()} />
            </label>
          )}

          {error && <p className="modal-error">{error}</p>}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={loading}>
            {loading ? '…' : mode === 'protect' ? 'Encrypt & Download' : 'Unlock & Load'}
          </button>
        </div>
      </div>
    </div>
  )
}

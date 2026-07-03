import { useRef, useEffect, useState } from 'react'
import './Modal.css'
import './SignatureModal.css'

interface Props {
  onClose: () => void
  onConfirm: (dataUrl: string) => void
}

export default function SignatureModal({ onClose, onConfirm }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [drawing, setDrawing] = useState(false)
  const [isEmpty, setIsEmpty] = useState(true)
  const [color, setColor] = useState('#000000')
  const lastPos = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = color
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
  }, [color])

  const getPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    const src = 'touches' in e ? e.touches[0] : e
    return { x: src.clientX - rect.left, y: src.clientY - rect.top }
  }

  const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
    setDrawing(true); setIsEmpty(false)
    const pos = getPos(e); lastPos.current = pos
    const ctx = canvasRef.current!.getContext('2d')!
    ctx.beginPath(); ctx.arc(pos.x, pos.y, 1.2, 0, Math.PI * 2); ctx.fill()
  }

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    if (!drawing || !lastPos.current) return
    e.preventDefault()
    const pos = getPos(e)
    const ctx = canvasRef.current!.getContext('2d')!
    ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(lastPos.current.x, lastPos.current.y)
    ctx.lineTo(pos.x, pos.y); ctx.stroke()
    lastPos.current = pos
  }

  const clear = () => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    setIsEmpty(true)
  }

  const confirm = () => {
    const dataUrl = canvasRef.current!.toDataURL('image/png')
    onConfirm(dataUrl)
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm">
        <div className="modal-header">
          <h2>✍ Draw Signature</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <p className="modal-hint">Draw your signature below, then click Confirm to place it on the PDF.</p>
          <div className="sig-canvas-wrap">
            <canvas ref={canvasRef} width={400} height={160} className="sig-canvas"
              onMouseDown={startDraw} onMouseMove={draw} onMouseUp={() => { setDrawing(false); lastPos.current = null }}
              onMouseLeave={() => { setDrawing(false); lastPos.current = null }}
              onTouchStart={startDraw} onTouchMove={draw} onTouchEnd={() => { setDrawing(false); lastPos.current = null }}
            />
          </div>
          <div className="sig-controls">
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-muted)' }}>
              Colour
              <input type="color" value={color} onChange={e => setColor(e.target.value)} className="color-picker" />
            </label>
            <button className="btn-secondary" onClick={clear}>Clear</button>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={confirm} disabled={isEmpty}>Confirm & Place</button>
        </div>
      </div>
    </div>
  )
}

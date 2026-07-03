import './Modal.css'

interface Props { onClose: () => void }

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: '1', desc: 'Select tool' },
  { keys: '2', desc: 'Edit PDF text' },
  { keys: '3', desc: 'Highlight' },
  { keys: '4', desc: 'Draw' },
  { keys: '5', desc: 'Add text' },
  { keys: '6', desc: 'Place image' },
  { keys: '7', desc: 'Erase' },
  { keys: 'Ctrl + Z', desc: 'Undo' },
  { keys: 'Ctrl + Y / Ctrl + Shift + Z', desc: 'Redo' },
  { keys: '?', desc: 'Toggle this help panel' },
  { keys: 'Esc', desc: 'Close dialogs' },
]

export default function ShortcutsModal({ onClose }: Props) {
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-sm">
        <div className="modal-header">
          <h2>⌨ Keyboard shortcuts</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <table className="shortcuts-table">
            <tbody>
              {SHORTCUTS.map(s => (
                <tr key={s.keys}>
                  <td><kbd>{s.keys}</kbd></td>
                  <td>{s.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="modal-hint">Tool hotkeys are disabled while typing in a text field.</p>
        </div>
      </div>
    </div>
  )
}

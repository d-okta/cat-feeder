import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { useFeeder } from '../hooks/FeederContext'

const ICONS = { success: CheckCircle2, error: XCircle, warn: AlertTriangle, info: Info }

export default function Toasts() {
  const { toasts, dismissToast } = useFeeder()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.type] || Info
        return (
          <div key={t.id} className={`toast toast-${t.type}`}>
            <Icon size={20} />
            <p>{t.text}</p>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Tutup notifikasi"><X size={16} /></button>
          </div>
        )
      })}
    </div>
  )
}

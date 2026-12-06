import { useState } from 'react'
import { PERIODS } from '../utils/time'
import Modal from './Modal'
import Segmented from './Segmented'

export default function ScheduleForm({ initial, others, onSave, onClose }) {
  const [period, setPeriod] = useState(initial?.period || 'morning')
  const [time, setTime] = useState(initial?.time || PERIODS.morning.time)
  const [cycles, setCycles] = useState(initial?.cycles || 1)
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [error, setError] = useState('')

  const pickPeriod = (p) => {
    setPeriod(p)
    if (p !== 'custom') setTime(PERIODS[p].time)
  }

  const submit = (e) => {
    e.preventDefault()
    if (!/^\d{2}:\d{2}$/.test(time)) return setError('Pilih jam pemberian makan.')
    if (enabled && others.some((o) => o.enabled && o.time === time)) return setError('Sudah ada jadwal aktif pada jam yang sama.')
    onSave({ period, time, cycles, enabled })
  }

  return (
    <Modal
      title={initial ? 'Edit jadwal' : 'Tambah jadwal'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>Batal</button>
          <button type="submit" form="schedule-form" className="btn primary">Simpan</button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={submit} className="form">
        <div className="field">
          <span className="label">Waktu makan</span>
          <Segmented label="Waktu makan" value={period} onChange={pickPeriod} options={Object.entries(PERIODS).map(([value, p]) => ({ value, label: p.label }))} />
        </div>
        <label className="field">
          <span className="label">Jam</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
        <div className="field">
          <span className="label">Jumlah siklus</span>
          <Segmented label="Jumlah siklus" value={cycles} onChange={setCycles} options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))} />
        </div>
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Jadwal aktif
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  )
}

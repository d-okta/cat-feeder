import { useState } from 'react'
import { CheckCircle2, Download, Loader2, Moon, Pencil, Plus, Send, Sun, Sunrise, Timer, Trash2, TriangleAlert } from 'lucide-react'
import ScheduleForm from '../components/ScheduleForm'
import { useFeeder } from '../hooks/FeederContext'
import { PERIODS } from '../utils/time'

const ICONS = { morning: Sunrise, afternoon: Sun, evening: Moon, custom: Timer }

export default function Schedule() {
  const f = useFeeder()
  const { schedules, scheduleMeta, scheduleCheck, profile, conn, device, syncing } = f
  const [editing, setEditing] = useState(null) // null | 'new' | item
  const full = schedules.length >= profile.maxSlots
  const canImport = !!device.status?.slots?.length && profile.ackFromStatus

  const save = (data) => {
    if (editing === 'new') f.addSchedule(data)
    else f.updateSchedule(editing.id, data)
    setEditing(null)
  }
  const remove = (item) => {
    if (window.confirm(`Hapus jadwal ${item.time}? Perubahan baru dikirim ke ESP32 saat Anda menekan “Kirim ke ESP32”.`)) f.removeSchedule(item.id)
  }

  return (
    <>
      <header className="page-head">
        <div><h1>Jadwal makan</h1><p>Atur jam pemberian makan otomatis di ESP32</p></div>
        <div className="head-actions">
          {canImport && <button type="button" className="btn ghost" onClick={f.importFromDevice}><Download size={16} /> Ambil dari ESP32</button>}
          <button type="button" className="btn primary" onClick={() => setEditing('new')} disabled={full}><Plus size={16} /> Tambah jadwal</button>
        </div>
      </header>

      {full && <p className="hint">Firmware mendukung maksimal {profile.maxSlots} jadwal. Hapus salah satu untuk menambah yang baru.</p>}

      <div className={`sync-bar ${scheduleMeta.dirty ? 'dirty' : ''}`}>
        <div>
          {scheduleMeta.dirty ? <strong>Ada perubahan yang belum dikirim ke ESP32.</strong> : scheduleMeta.sentAt ? <strong>Jadwal sudah dikirim.</strong> : <strong>Belum ada jadwal yang dikirim.</strong>}
          <small>{conn.state === 'connected' ? 'Jadwal tersimpan lokal; tekan kirim untuk menerapkannya di perangkat.' : 'Hubungkan MQTT di Pengaturan untuk mengirim jadwal. Perubahan tetap tersimpan lokal.'}</small>
        </div>
        <button type="button" className="btn primary" onClick={f.syncSchedules} disabled={syncing || conn.state !== 'connected' || (!schedules.length && !scheduleMeta.dirty)}>
          {syncing ? <Loader2 size={16} className="spin" /> : <Send size={16} />} Kirim ke ESP32
        </button>
      </div>

      {!schedules.length ? (
        <section className="card empty">
          <Sunrise size={34} />
          <p>Belum ada jadwal. Tambahkan jadwal pagi, siang, atau malam.</p>
        </section>
      ) : (
        <ul className="schedule-list">
          {schedules.map((item, i) => {
            const Icon = ICONS[item.period] || Timer
            const outOfSlot = i >= profile.maxSlots
            const ok = scheduleCheck && !scheduleMeta.dirty ? scheduleCheck[i] : null
            return (
              <li key={item.id} className={`card schedule-item ${item.enabled ? '' : 'off'}`}>
                <span className="period-icon"><Icon size={22} /></span>
                <div className="schedule-main">
                  <div className="schedule-time">{item.time}</div>
                  <div className="schedule-meta">
                    {PERIODS[item.period]?.label || 'Kustom'} · {item.cycles} siklus
                    {profile.ackFromStatus && <> · slot {i + 1}</>}
                  </div>
                  {outOfSlot ? (
                    <span className="tag warn"><TriangleAlert size={13} /> Di luar kapasitas, tidak dikirim</span>
                  ) : ok === true ? (
                    <span className="tag ok"><CheckCircle2 size={13} /> Terverifikasi di ESP32</span>
                  ) : ok === false ? (
                    <span className="tag warn">Belum sama dengan ESP32</span>
                  ) : null}
                </div>
                <label className="switch" title={item.enabled ? 'Nonaktifkan' : 'Aktifkan'}>
                  <input type="checkbox" checked={item.enabled} onChange={(e) => f.updateSchedule(item.id, { enabled: e.target.checked })} aria-label={`Jadwal ${item.time} aktif`} />
                  <span />
                </label>
                <button type="button" className="icon-btn" onClick={() => setEditing(item)} aria-label="Edit jadwal"><Pencil size={17} /></button>
                <button type="button" className="icon-btn danger" onClick={() => remove(item)} aria-label="Hapus jadwal"><Trash2 size={17} /></button>
              </li>
            )
          })}
        </ul>
      )}

      {editing && (
        <ScheduleForm
          initial={editing === 'new' ? null : editing}
          others={schedules.filter((s) => editing === 'new' || s.id !== editing.id)}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

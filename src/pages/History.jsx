import { useState } from 'react'
import { History as HistoryIcon, Trash2 } from 'lucide-react'
import { useFeeder } from '../hooks/FeederContext'
import { dayKey, fmtDateShort, fmtHM } from '../utils/time'

const STATUS_TONE = { Selesai: 'ok', Diproses: 'warn', Mengirim: 'warn', Terkirim: 'info', Gagal: 'bad', 'Tidak terkonfirmasi': 'warn' }

export default function History() {
  const { history, clearHistory } = useFeeder()
  const [date, setDate] = useState('')

  const rows = [...history]
    .sort((a, b) => b.at - a.at)
    .filter((h) => !date || dayKey(new Date(h.at)) === date)

  const wipe = () => {
    if (window.confirm('Hapus seluruh riwayat yang tersimpan di browser ini?')) clearHistory()
  }

  return (
    <>
      <header className="page-head">
        <div><h1>Riwayat pemberian makan</h1><p>{rows.length} catatan{date ? ' pada tanggal terpilih' : ''}</p></div>
        <div className="head-actions">
          <label className="inline-field">
            <span>Tanggal</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button type="button" className="btn ghost" onClick={() => setDate(dayKey(new Date()))}>Hari ini</button>
          <button type="button" className="btn ghost" onClick={() => setDate('')} disabled={!date}>Semua</button>
        </div>
      </header>

      {!rows.length ? (
        <section className="card empty">
          <HistoryIcon size={34} />
          <p>{history.length ? 'Tidak ada catatan pada tanggal ini.' : 'Belum ada riwayat.'}</p>
          {!history.length && <small>Pemberian manual dari aplikasi ini tercatat otomatis. Pemberian otomatis hanya muncul jika ESP32 mengirim ke topic riwayat (lihat README).</small>}
        </section>
      ) : (
        <section className="card table-card">
          <table className="table">
            <thead>
              <tr><th>Tanggal</th><th>Jam</th><th>Jenis</th><th>Status</th><th>Keterangan</th></tr>
            </thead>
            <tbody>
              {rows.map((h) => {
                const d = new Date(h.at)
                return (
                  <tr key={h.id}>
                    <td data-label="Tanggal">{fmtDateShort(d)}</td>
                    <td data-label="Jam">{fmtHM(d)}</td>
                    <td data-label="Jenis"><span className={`badge ${h.type === 'Otomatis' ? 'info' : 'neutral'}`}>{h.type}</span></td>
                    <td data-label="Status"><span className={`badge ${STATUS_TONE[h.status] || 'neutral'}`}>{h.status}</span></td>
                    <td data-label="Keterangan" className="note">{[h.cycles ? `${h.cycles} siklus` : '', h.note].filter(Boolean).join(' · ') || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}

      {!!history.length && (
        <button type="button" className="btn ghost danger-text" onClick={wipe}><Trash2 size={16} /> Hapus semua riwayat</button>
      )}
    </>
  )
}

import { CalendarClock, Clock, Cpu, History as HistoryIcon, PawPrint, Radio } from 'lucide-react'
import CatIllustration from '../assets/CatIllustration'
import FeedButton from '../components/FeedButton'
import StatusPill, { MQTT_LABEL, esp32Pill } from '../components/StatusPill'
import { useFeeder } from '../hooks/FeederContext'
import useClock from '../hooks/useClock'
import { PERIODS, dayKey, fmtClock, fmtDateLong, fmtDateShort, fmtHM, nextOccurrence, relativeUntil } from '../utils/time'

export default function Dashboard({ go }) {
  const { conn, device, history, schedules, scheduleCheck, scheduleMeta, profile, feed, syncing, maintenance, checkStatus, recoverDevice } = useFeeder()
  const now = useClock()
  const [mTone, mLabel] = MQTT_LABEL[conn.state]
  const [eTone, eLabel] = esp32Pill(conn, device)

  // Jadwal: pakai daftar lokal; bila kosong, pakai slot yang dilaporkan ESP32
  const fromDevice = !schedules.length && device.status?.slots?.length
  const source = fromDevice
    ? device.status.slots.map((s) => ({ enabled: s.enabled, time: `${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`, period: 'custom' }))
    : schedules
  const next = nextOccurrence(source, now)
  const verified = scheduleCheck && scheduleCheck.every(Boolean) && !scheduleMeta.dirty

  const today = dayKey(now)
  const countToday = history.filter((h) => dayKey(new Date(h.at)) === today && !['Gagal', 'Tidak terkonfirmasi'].includes(h.status)).length
  const last = [...history].sort((a, b) => b.at - a.at)[0]
  const deviceClock = device.status?.clock
  const checking = maintenance.phase === 'checking'
  const recovering = maintenance.phase === 'recovering'
  const blocked = conn.state !== 'connected' || !profile.ackFromStatus || syncing || feed.phase !== 'idle' || checking || recovering
  const fresh = device.fresh && now.getTime() - device.statusAt < 60000 && device.availability !== 'offline'
  const canRecover = !blocked && fresh && device.status?.state === 'RECOVERY_REQUIRED' && device.status?.storage === true
  const confirmRecovery = () => {
    if (window.confirm('Penakar sudah diperiksa langsung, dikosongkan, dan tidak macet? Pastikan tangan jauh dari mekanisme. Recovery akan menggerakkan servo ke posisi isi.')) recoverDevice(true)
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>CAT FEEDER</h1>
          <p>Smart Automatic Cat Feeding System</p>
        </div>
        <div className="pills">
          <span className="pill-group"><Cpu size={15} /> ESP32 <StatusPill tone={eTone} label={eLabel} /></span>
          <span className="pill-group"><Radio size={15} /> MQTT <StatusPill tone={mTone} label={mLabel} /></span>
        </div>
      </header>

      {conn.state !== 'connected' && (
        <div className="notice">
          <span>{conn.state === 'idle' ? 'MQTT belum terhubung — dashboard tetap bisa dibuka, tetapi kontrol dan status perangkat belum aktif.' : conn.error || 'Menghubungkan ke broker…'}</span>
          <button type="button" className="btn small" onClick={() => go('pengaturan')}>Buka Pengaturan</button>
        </div>
      )}

      <section className="card hero">
        <div className="hero-text">
          <div className="clock" aria-label="Jam sekarang">{fmtClock(now)}</div>
          <div className="date">{fmtDateLong(now)}</div>
          {deviceClock && (
            <div className="device-clock"><Clock size={14} /> Jam ESP32: {deviceClock.replace('T', ' ')}</div>
          )}
        </div>
        <CatIllustration className="hero-cat" />
      </section>

      <section className="card device-controls" aria-labelledby="device-status-title">
        <h2 id="device-status-title" className="card-title">Status dan pemulihan ESP32</h2>
        {device.status ? (
          <dl className="device-details">
            <div><dt>Mekanisme</dt><dd>{device.status.state || 'Belum diketahui'}</dd></div>
            <div><dt>Penyimpanan</dt><dd>{device.status.storage === true ? 'OK' : device.status.storage === false ? 'ERROR' : 'Belum diketahui'}</dd></div>
            <div><dt>RTC</dt><dd>{device.status.rtc === true ? 'Valid' : device.status.rtc === false ? 'Tidak valid' : 'Belum diketahui'}</dd></div>
          </dl>
        ) : <p>Belum ada status perangkat. Hubungkan MQTT, lalu tekan Cek status.</p>}
        {device.statusAt > 0 && <p className="hint">Data diterima: {new Date(device.statusAt).toLocaleString('id-ID')}.{!fresh && ' Data lama atau tersimpan; tekan Cek status untuk memastikan kondisi saat ini.'}</p>}
        <div className="actions">
          <button type="button" className="btn ghost" disabled={blocked} onClick={checkStatus}>{checking ? 'Mengecek status…' : 'Cek status'}</button>
          <button type="button" className="btn ghost" disabled={!canRecover} onClick={confirmRecovery}>{recovering ? 'Recovery berlangsung…' : 'Recovery'}</button>
        </div>
        <p className="hint">Recovery aktif saat status terbaru RECOVERY_REQUIRED dan penyimpanan OK. Periksa dan kosongkan penakar dahulu. Recovery mengembalikan posisi servo, bukan memperbaiki kemacetan.</p>
        {!profile.ackFromStatus && <p className="hint">Pilih profil firmware proyek di Pengaturan untuk memakai kedua tombol.</p>}
        <p role="status" aria-live="polite" className={maintenance.phase === 'error' ? 'form-error' : ''}>{maintenance.message}</p>
      </section>

      <div className="grid">
        <FeedButton />

        <section className="card stat">
          <div className="card-title"><CalendarClock size={18} /> Jadwal berikutnya</div>
          {next ? (
            <>
              <div className="stat-big">{fmtHM(next.at)}</div>
              <div className="stat-sub">
                {next.at.toDateString() === now.toDateString() ? 'Hari ini' : 'Besok'}
                {next.item.period !== 'custom' ? ` · ${PERIODS[next.item.period]?.label}` : ''} · {relativeUntil(next.at, now)}
              </div>
              <div className="stat-note">{fromDevice ? 'Dari slot yang dilaporkan ESP32' : verified ? 'Sesuai dengan ESP32' : 'Pengaturan lokal, belum terverifikasi di ESP32'}</div>
            </>
          ) : (
            <>
              <div className="stat-empty">Belum ada jadwal aktif</div>
              <button type="button" className="btn small" onClick={() => go('jadwal')}>Atur jadwal</button>
            </>
          )}
        </section>

        <section className="card stat">
          <div className="card-title"><PawPrint size={18} /> Makan hari ini</div>
          <div className="stat-big">{countToday}<span>kali</span></div>
          <div className="stat-note">Dihitung dari riwayat yang tercatat di aplikasi ini</div>
        </section>

        <section className="card stat">
          <div className="card-title"><HistoryIcon size={18} /> Pemberian terakhir</div>
          {last ? (
            <>
              <div className="stat-big small">{fmtHM(new Date(last.at))}</div>
              <div className="stat-sub">{fmtDateShort(new Date(last.at))} · {last.type}</div>
              <div className="stat-note">Status: {last.status}</div>
            </>
          ) : (
            <div className="stat-empty">Belum ada riwayat</div>
          )}
        </section>
      </div>
    </>
  )
}

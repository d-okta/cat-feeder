import { useState } from 'react'
import { Bone, Loader2, Utensils } from 'lucide-react'
import { useFeeder } from '../hooks/FeederContext'
import useLocalStorage from '../hooks/useLocalStorage'
import Modal from './Modal'
import Segmented from './Segmented'

export default function FeedButton() {
  const { conn, device, feed, startFeed } = useFeeder()
  const [open, setOpen] = useState(false)
  const [portion, setPortion] = useLocalStorage('catfeeder.portion', 1)

  const busy = feed.phase !== 'idle'
  let blocked = ''
  if (conn.state !== 'connected') blocked = 'MQTT belum terhubung — buka Pengaturan untuk menghubungkan.'
  else if (device.availability === 'offline') blocked = 'ESP32 sedang offline, perintah tidak akan sampai.'

  const confirm = () => {
    setOpen(false)
    startFeed(portion)
  }

  return (
    <section className="card feed-card">
      <div className="card-title"><Bone size={18} /> Kontrol manual</div>
      <button type="button" className="feed-btn" disabled={busy || !!blocked} onClick={() => setOpen(true)}>
        {busy ? <Loader2 size={26} className="spin" /> : <Utensils size={26} />}
        <span>
          {feed.phase === 'awaitAck' ? 'MENGIRIM PERINTAH…' : feed.phase === 'running' ? 'SEDANG MEMBERI MAKAN…' : 'BERI MAKAN SEKARANG'}
        </span>
      </button>
      <p className="hint">{blocked || (busy ? 'Tombol dikunci sampai proses selesai agar perintah tidak terkirim berulang.' : 'Perintah dikirim lewat MQTT dan langsung menggerakkan servo.')}</p>

      {open && (
        <Modal
          title="Beri makan sekarang?"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Batal</button>
              <button type="button" className="btn primary" onClick={confirm}>Ya, beri makan</button>
            </>
          }
        >
          <p>ESP32 akan menggerakkan penakar sekarang. Pilih jumlah siklus:</p>
          <Segmented label="Jumlah siklus" value={portion} onChange={setPortion} options={[1, 2, 3].map((n) => ({ value: n, label: `${n} siklus` }))} />
          <p className="hint">Satu siklus = satu gerakan penakar, bukan hitungan gram.</p>
        </Modal>
      )}
    </section>
  )
}

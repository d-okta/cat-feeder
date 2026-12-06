import { useState } from 'react'
import { Plug, Unplug, Lock, Trash2 } from 'lucide-react'
import StatusPill, { MQTT_LABEL } from '../components/StatusPill'
import { useFeeder } from '../hooks/FeederContext'
import { PROFILES, TOPIC_LABELS } from '../mqtt/config'
import { resolveTopics } from '../mqtt/protocol'

export default function Settings() {
  const f = useFeeder()
  const { conn, settings, hasPassword } = f
  const [draft, setDraft] = useState({ ...settings, topics: { ...settings.topics } })
  const [password, setPassword] = useState('')
  const set = (key) => (e) => setDraft((d) => ({ ...d, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const setTopic = (key) => (e) => setDraft((d) => ({ ...d, topics: { ...d.topics, [key]: e.target.value } }))

  const busy = conn.state === 'connecting' || conn.state === 'reconnecting'
  const connected = conn.state === 'connected'
  const [tone, label] = MQTT_LABEL[conn.state]
  const defaults = resolveTopics({ ...draft, topics: {} })

  const connect = (e) => {
    e.preventDefault()
    f.saveAndConnect(draft, password)
    setPassword('')
  }
  const saveOnly = () => {
    f.saveSettings(draft, password)
    setPassword('')
  }

  return (
    <>
      <header className="page-head">
        <div><h1>Pengaturan MQTT</h1><p>Koneksi broker lewat WSS. Token perintah diambil otomatis dari ESP32.</p></div>
        <StatusPill tone={tone} label={label} />
      </header>

      {conn.error && <div className="notice bad" role="alert">{conn.error}</div>}

      <form className="card form settings-form" onSubmit={connect}>
        <label className="field wide">
          <span className="label">Broker URL</span>
          <input type="text" inputMode="url" autoComplete="off" spellCheck="false" placeholder="he11801e.ala.us-east-1.emqxsl.com" value={draft.host} onChange={set('host')} />
          <small>Address dari Overview broker, tanpa https://</small>
        </label>
        <label className="field">
          <span className="label">WebSocket Port</span>
          <input type="text" inputMode="numeric" value={draft.port} onChange={set('port')} />
          <small>EMQX Serverless: 8084 (WSS). ESP32 memakai port berbeda, 8883.</small>
        </label>
        <label className="field">
          <span className="label">Path</span>
          <input type="text" value={draft.path} onChange={set('path')} spellCheck="false" />
        </label>
        <label className="field">
          <span className="label">Username</span>
          <input type="text" autoComplete="off" value={draft.username} onChange={set('username')} />
        </label>
        <label className="field">
          <span className="label">Password</span>
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={hasPassword ? '•••••••• (tersimpan)' : ''} />
          <small><Lock size={12} /> Tidak pernah ditampilkan. Kosongkan bila tidak diubah.</small>
        </label>

        <label className="check wide"><input type="checkbox" checked={draft.remember} onChange={set('remember')} /> Ingat password di perangkat ini (localStorage). Bila tidak dicentang, password hanya bertahan selama tab terbuka.</label>
        <label className="check wide"><input type="checkbox" checked={draft.autoConnect} onChange={set('autoConnect')} /> Sambungkan otomatis saat aplikasi dibuka (butuh password tersimpan)</label>

        <div className="actions wide">
          <button type="submit" className="btn primary" disabled={busy}><Plug size={17} /> {busy ? 'Menghubungkan…' : connected ? 'Hubungkan ulang' : 'Connect'}</button>
          <button type="button" className="btn ghost" onClick={f.disconnect} disabled={conn.state === 'idle'}><Unplug size={17} /> Disconnect</button>
          <button type="button" className="btn ghost" onClick={saveOnly}>Simpan saja</button>
        </div>
      </form>

      <section className="card form settings-form">
        <h2 className="wide">Perangkat & topic</h2>
        <label className="field">
          <span className="label">Device ID</span>
          <input type="text" value={draft.deviceId} onChange={set('deviceId')} spellCheck="false" />
        </label>
        <label className="field">
          <span className="label">Format pesan</span>
          <select value={draft.profile} onChange={set('profile')}>
            {Object.entries(PROFILES).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
          </select>
        </label>
        {Object.keys(TOPIC_LABELS).map((key) => (
          <label className="field" key={key}>
            <span className="label">{TOPIC_LABELS[key]}</span>
            <input type="text" spellCheck="false" value={draft.topics[key] || ''} onChange={setTopic(key)} placeholder={defaults[key] || '(tidak dipakai)'} />
          </label>
        ))}
        <p className="hint wide">Kosongkan kolom topic untuk memakai topic bawaan format yang dipilih. Simpan lalu Connect ulang agar subscribe memakai topic baru.</p>
      </section>

      <section className="card form settings-form">
        <h2 className="wide">Data di browser ini</h2>
        <div className="actions wide">
          <button type="button" className="btn ghost danger-text" onClick={f.forgetPassword} disabled={!hasPassword}><Trash2 size={16} /> Hapus password tersimpan</button>
          <button type="button" className="btn ghost danger-text" onClick={() => window.confirm('Hapus jadwal lokal?') && f.clearSchedules()}><Trash2 size={16} /> Hapus jadwal lokal</button>
        </div>
      </section>
    </>
  )
}

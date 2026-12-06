import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { createMqttClient } from '../mqtt/mqttClient'
import { createFirmwareCommands } from '../mqtt/firmwareCommands'
import { DEFAULT_SETTINGS, TIMING } from '../mqtt/config'
import {
  buildBrokerUrl,
  encodeFeed,
  encodeSchedule,
  encodeStatusRequest,
  getProfile,
  parseMessage,
  resolveTopics,
  validateSettings,
  verifySchedule,
} from '../mqtt/protocol'
import { guessPeriod } from '../utils/time'
import useLocalStorage from './useLocalStorage'

const Ctx = createContext(null)
export const useFeeder = () => useContext(Ctx)

const KEYS = {
  settings: 'catfeeder.settings',
  schedules: 'catfeeder.schedules',
  scheduleMeta: 'catfeeder.scheduleMeta',
  history: 'catfeeder.history',
  secret: 'catfeeder.secret',
}
const MAX_HISTORY = 500
const uid = () => Math.random().toString(36).slice(2, 10)

function readSecret() {
  try {
    return localStorage.getItem(KEYS.secret) ?? sessionStorage.getItem(KEYS.secret) ?? ''
  } catch {
    return ''
  }
}
function writeSecret(password, remember) {
  try {
    localStorage.removeItem(KEYS.secret)
    sessionStorage.removeItem(KEYS.secret)
    if (password) (remember ? localStorage : sessionStorage).setItem(KEYS.secret, password)
  } catch {
    /* abaikan */
  }
}

export function FeederProvider({ children }) {
  const [rawSettings, setRawSettings] = useLocalStorage(KEYS.settings, DEFAULT_SETTINGS)
  const [schedules, setSchedules] = useLocalStorage(KEYS.schedules, [])
  const [scheduleMeta, setScheduleMeta] = useLocalStorage(KEYS.scheduleMeta, { dirty: false, sentAt: 0 })
  const [history, setHistory] = useLocalStorage(KEYS.history, [])
  const [password, setPassword] = useState(readSecret)
  const [conn, setConn] = useState({ state: 'idle', error: '' })
  const [device, setDevice] = useState({ availability: 'unknown', status: null, statusAt: 0 })
  const [feed, setFeedState] = useState({ phase: 'idle' })
  const [syncing, setSyncing] = useState(false)
  const [maintenance, setMaintenance] = useState({ phase: 'idle', message: '' })
  const [toasts, setToasts] = useState([])

  const settings = { ...DEFAULT_SETTINGS, ...rawSettings, topics: { ...(rawSettings.topics || {}) } }
  const topics = resolveTopics(settings)
  const profile = getProfile(settings)

  // `live` selalu berisi nilai terbaru agar callback async tidak memakai state basi
  const live = useRef({})
  live.current = { ...live.current, settings, password, schedules, device, conn }
  const handlers = useRef({})
  const feedRef = useRef({ phase: 'idle' })
  const timers = useRef([])
  const operation = useRef(false)
  const ready = useRef(false)
  const firmwareRef = useRef(null)
  const clientRef = useRef(null)
  if (!clientRef.current) {
    clientRef.current = createMqttClient({
      onStatus: (s, e) => handlers.current.onStatus(s, e),
      onMessage: (t, x, packet) => handlers.current.onMessage(t, x, packet),
    })
  }
  const client = clientRef.current
  if (!firmwareRef.current) firmwareRef.current = createFirmwareCommands(
    (payload) => {
      if (!ready.current) throw new Error('Subscription MQTT belum siap.')
      return client.publish(resolveTopics(live.current.settings).command, payload, { qos: 0, retain: false })
    },
  )
  const firmware = firmwareRef.current

  /* ------------------------------ util ------------------------------ */
  const toast = (type, text) => {
    const id = uid()
    setToasts((t) => [...t.slice(-3), { id, type, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200)
  }
  const dismissToast = (id) => setToasts((t) => t.filter((x) => x.id !== id))

  const addHistory = (entry) => {
    const item = { id: uid(), at: Date.now(), source: 'app', ...entry }
    setHistory((h) => [item, ...h].slice(0, MAX_HISTORY))
    return item.id
  }
  const patchHistory = (id, patch) => setHistory((h) => h.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const mergeDeviceHistory = (entry) => {
    const list = live.current.history || []
    if (entry.type === 'Manual') {
      const mine = list.find((x) => x.source === 'app' && !x.deviceConfirmed && Math.abs(x.at - entry.at) < 120000)
      if (mine) return patchHistory(mine.id, { status: entry.status, deviceConfirmed: true, note: entry.note })
    }
    if (list.some((x) => x.source === 'device' && x.type === entry.type && x.at === entry.at)) return
    addHistory({ ...entry, source: 'device' })
  }
  live.current.history = history

  /* --------------------------- alur pemberian makan --------------------------- */
  const setFeed = (next) => {
    feedRef.current = next
    setFeedState(next)
  }
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))

  const finishFeed = (status, note, type, text) => {
    const { entryId } = feedRef.current
    clearTimers()
    if (entryId) patchHistory(entryId, { status, note })
    if (text) toast(type, text)
    setFeed({ phase: 'idle' })
  }

  const requestStatus = () => {
    if (operation.current || !ready.current) return
    const { settings: s } = live.current
    const topicMap = resolveTopics(s)
    encodeStatusRequest(s).forEach((m) => client.publish(topicMap[m.topic], m.payload, { qos: 0, retain: false }).catch(() => {}))
  }

  const checkDevice = async (recover = false) => {
    const { settings: s, conn: c } = live.current
    if (operation.current || feedRef.current.phase !== 'idle') return toast('warn', 'Tunggu proses sebelumnya selesai.')
    if (c.state !== 'connected' || !ready.current) return toast('error', 'Koneksi dan subscription MQTT belum siap.')
    if (!getProfile(s).ackFromStatus) return toast('error', 'Cek status dan recovery memerlukan profil firmware proyek.')
    operation.current = true
    setMaintenance({ phase: recover ? 'recovering' : 'checking', message: recover ? 'Memeriksa status dan menunggu recovery selesai…' : 'Meminta status terbaru dari ESP32…' })
    try {
      if (recover) await firmware.command('recover confirm')
      else await firmware.status()
      setMaintenance({ phase: 'idle', message: recover ? 'Recovery selesai. ESP32 melaporkan IDLE; periksa posisi penakar langsung.' : 'Status terbaru diterima dari ESP32.' })
    } catch (err) {
      setMaintenance({ phase: 'error', message: err.message })
    } finally { operation.current = false }
  }

  const handleFeedStatus = (st) => {
    const f = feedRef.current
    if (f.phase === 'running' && f.ackFromStatus) {
      if (st.state === 'IDLE')
        finishFeed('Selesai', 'Urutan gerak selesai. Periksa mangkuk; ini bukan verifikasi pakan keluar.', 'success', 'Urutan gerak selesai.')
      else if (st.state === 'RECOVERY_REQUIRED')
        finishFeed('Gagal', 'ESP32 masuk RECOVERY_REQUIRED.', 'error', 'ESP32 masuk mode pemulihan. Periksa perangkat.')
    }
  }

  const startFeed = async (portion) => {
    const { settings: s, conn: c } = live.current
    if (feedRef.current.phase !== 'idle' || operation.current) return false
    if (c.state !== 'connected' || !ready.current) {
      toast('error', 'MQTT belum terhubung. Hubungkan dulu di halaman Pengaturan.')
      return false
    }
    const topicMap = resolveTopics(s)
    const prof = getProfile(s)
    if (!Number.isInteger(portion) || portion < 1 || portion > 3) {
      toast('error', 'Porsi harus 1 sampai 3 siklus.'); return false
    }
    operation.current = true
    let feedSent = false
    const entryId = addHistory({ type: 'Manual', status: 'Mengirim', cycles: portion, note: '' })
    setFeed({ phase: 'awaitAck', portion, entryId, ackFromStatus: prof.ackFromStatus })
    try {
      if (prof.ackFromStatus) {
        const current = await firmware.status()
        if (current.manualCycles !== portion) {
          const changed = await firmware.command(`portion ${portion}`)
          if (changed.manualCycles !== portion) throw new Error('Porsi belum terverifikasi di ESP32.')
        }
        const st = await firmware.command('feed', (fresh) => {
          if (fresh.manualCycles !== portion) throw new Error('Porsi perangkat berubah. Periksa status sebelum mencoba lagi.')
          feedSent = true
        })
        patchHistory(entryId, { status: 'Diproses', note: 'ESP32 membalas bahwa urutan manual dimulai.' })
        setFeed({ phase: 'running', portion, entryId, ackFromStatus: true })
        later(() => finishFeed('Tidak terkonfirmasi', 'ESP32 tidak melaporkan selesai.', 'warn', 'Periksa perangkat; hasil gerak belum terkonfirmasi.'), TIMING.doneTimeoutMs)
        later(requestStatus, portion * TIMING.feedCycleMs + 1500)
        handleFeedStatus(st)
      } else {
        for (const m of encodeFeed(s, portion, {}))
          await client.publish(topicMap[m.topic], m.payload, { qos: 0, retain: false })
        patchHistory(entryId, { status: 'Terkirim', note: 'Profil tanpa balasan perangkat.' })
        setFeed({ phase: 'running', portion, entryId, ackFromStatus: false })
        later(() => setFeed({ phase: 'idle' }), 3000)
      }
    } catch (err) {
      finishFeed(feedSent ? 'Tidak terkonfirmasi' : 'Gagal', err.message, 'error', err.message)
      return false
    } finally { operation.current = false }
    return true
  }

  /* ------------------------------ MQTT ------------------------------ */
  handlers.current.onStatus = (state, error) => {
    ready.current = false
    setDevice((d) => ({ ...d, fresh: false }))
    firmware.cancel()
    setConn({ state, error: error || '' })
    if (state === 'connected') {
      const s = live.current.settings
      const t = resolveTopics(s)
      const list = [...new Set([t.status, t.reply, t.availability, t.history].filter(Boolean))]
      toast('success', 'Terhubung ke broker MQTT.')
      client
        .subscribe(list)
        .then(({ denied }) => {
          if (denied.length) return toast('error', `Broker menolak subscribe: ${denied.join(', ')}. Periksa izin kredensial.`)
          ready.current = client.isConnected()
          requestStatus()
        })
        .catch((err) => toast('error', `Gagal subscribe: ${err.message}`))
    } else {
      setDevice((d) => ({ ...d, availability: 'unknown' }))
      if (feedRef.current.phase !== 'idle')
        finishFeed('Tidak terkonfirmasi', 'Koneksi MQTT terputus saat proses.', 'error', 'Koneksi MQTT terputus saat proses berlangsung.')
    }
  }

  handlers.current.onMessage = (topic, text, packet) => {
    const { settings: s, device: dev } = live.current
    const prof = getProfile(s)
    const msg = parseMessage(s, resolveTopics(s), topic, text)
    if (!msg) return
    firmware.receive(msg, !!packet?.retain)
    if (msg.kind === 'reply') {
      if (msg.error && !operation.current) toast('error', msg.message)
      return
    }
    if (msg.kind === 'availability') {
      setDevice((d) => ({ ...d, availability: msg.online ? 'online' : 'offline', fresh: msg.online ? d.fresh : false }))
      if (!msg.online) firmware.cancel('ESP32 offline. Periksa perangkat sebelum mengulang perintah.')
      if (!msg.online && feedRef.current.phase !== 'idle')
        finishFeed('Tidak terkonfirmasi', 'ESP32 offline saat proses.', 'error', 'ESP32 offline saat proses berlangsung.')
    } else if (msg.kind === 'status') {
      live.current.device = { ...dev, status: msg.status, statusAt: Date.now() }
      setDevice((d) => ({
        availability: prof.availabilityFromStatus && msg.status.online !== undefined ? (msg.status.online ? 'online' : 'offline') : d.availability,
        status: msg.status,
        statusAt: Date.now(),
        fresh: !packet?.retain,
      }))
      if (!packet?.retain) handleFeedStatus(msg.status)
    } else if (msg.kind === 'history') mergeDeviceHistory(msg.entry)
    else if (msg.kind === 'error') {
      toast('error', msg.message)
      if (feedRef.current.phase !== 'idle') finishFeed('Gagal', msg.message)
    }
  }

  const connectWith = (s, pw) => {
    const err = validateSettings(s, pw)
    if (err) {
      setConn({ state: 'error', error: err })
      return false
    }
    live.current.settings = s
    live.current.password = pw
    client.connect({ url: buildBrokerUrl(s), username: s.username.trim(), password: pw, clientId: `catfeeder-web-${uid()}` })
    return true
  }

  /** Simpan pengaturan lalu sambungkan. newPassword kosong = pakai password tersimpan. */
  const saveSettings = (next, newPassword) => {
    firmware.cancel('Pengaturan berubah; periksa status perangkat sebelum melanjutkan.')
    client.disconnect()
    const merged = { ...DEFAULT_SETTINGS, ...next }
    setRawSettings(merged)
    const pw = newPassword || live.current.password
    setPassword(pw)
    writeSecret(pw, merged.remember)
    return { settings: merged, password: pw }
  }
  const saveAndConnect = (next, newPassword) => {
    const { settings: s, password: pw } = saveSettings(next, newPassword)
    return connectWith(s, pw)
  }
  const disconnect = () => {
    clearTimers()
    client.disconnect()
    setDevice({ availability: 'unknown', status: null, statusAt: 0 })
  }
  const forgetPassword = () => {
    setPassword('')
    writeSecret('', false)
    toast('info', 'Password dihapus dari perangkat ini.')
  }

  useEffect(() => {
    const s = live.current.settings
    if (s.autoConnect && live.current.password && !validateSettings(s, live.current.password)) connectWith(s, live.current.password)
    return () => { firmware.cancel(); clearTimers(); client.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ------------------------------ jadwal ------------------------------ */
  const markDirty = () => setScheduleMeta((m) => ({ ...m, dirty: true }))
  const addSchedule = (item) => {
    setSchedules((l) => [...l, { ...item, id: uid() }])
    markDirty()
  }
  const updateSchedule = (id, patch) => {
    setSchedules((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
    markDirty()
  }
  const removeSchedule = (id) => {
    setSchedules((l) => l.filter((x) => x.id !== id))
    markDirty()
  }
  const importFromDevice = () => {
    if (operation.current) return toast('warn', 'Tunggu perintah sebelumnya selesai.')
    const slots = live.current.device.status?.slots || []
    if (!slots.length) return toast('error', 'Belum ada data jadwal dari ESP32.')
    setSchedules(
      slots.map((s) => ({
        id: uid(),
        period: guessPeriod(s.hour),
        time: `${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`,
        cycles: s.cycles || 1,
        enabled: s.enabled,
      })),
    )
    setScheduleMeta({ dirty: false, sentAt: Date.now() })
    toast('success', 'Jadwal diambil dari ESP32.')
  }

  const syncSchedules = async () => {
    const { settings: s, conn: c } = live.current
    if (c.state !== 'connected' || !ready.current) return toast('error', 'Koneksi dan subscription MQTT belum siap.')
    if (operation.current) return toast('warn', 'Tunggu perintah sebelumnya selesai.')
    if (feedRef.current.phase !== 'idle') return toast('warn', 'Tunggu pemberian makan selesai sebelum mengubah jadwal.')
    const topicMap = resolveTopics(s)
    const snapshot = live.current.schedules.map((item) => ({ ...item }))
    operation.current = true
    setSyncing(true)
    try {
      const { messages, warnings } = encodeSchedule(s, snapshot)
      let status
      if (getProfile(s).ackFromStatus) {
        status = await firmware.status()
        if (status.state !== 'IDLE' || status.storage !== true || status.rtc !== true)
          throw new Error('ESP32 harus IDLE, penyimpanan siap, dan RTC valid sebelum sinkronisasi.')
        const minute = status.clock?.slice(11, 16)
        if (snapshot.some((item) => item.enabled && item.time === minute))
          throw new Error('Jadwal tidak boleh sama dengan menit RTC saat ini.')
      }
      for (const m of messages) {
        if (getProfile(s).ackFromStatus) status = await firmware.command(m.payload)
        else await client.publish(topicMap[m.topic], m.payload, { qos: 0, retain: !!m.retain })
      }
      warnings.forEach((w) => toast('warn', w))
      if (getProfile(s).ackFromStatus) {
        const check = verifySchedule(s, snapshot, status)
        if (!check || !check.every(Boolean)) throw new Error('Jadwal belum sama dengan status ESP32.')
        toast('success', 'Jadwal terverifikasi di ESP32.')
      } else toast('success', 'Jadwal terkirim ke ESP32.')
      setScheduleMeta({ dirty: JSON.stringify(snapshot) !== JSON.stringify(live.current.schedules), sentAt: Date.now() })
    } catch (err) {
      setScheduleMeta((m) => ({ ...m, dirty: true }))
      toast('error', `Sinkronisasi berhenti: ${err.message} Sebagian slot mungkin sudah berubah; periksa status ESP32.`)
    } finally {
      operation.current = false
      setSyncing(false)
    }
  }

  const clearHistory = () => setHistory([])
  const clearSchedules = () => {
    setSchedules([])
    setScheduleMeta({ dirty: true, sentAt: 0 })
  }

  const scheduleCheck = verifySchedule(settings, schedules, device.status)

  const value = {
    settings,
    topics,
    profile,
    hasPassword: !!password,
    conn,
    device,
    feed,
    syncing,
    maintenance,
    checkStatus: () => checkDevice(),
    recoverDevice: (confirmed) => confirmed === true && checkDevice(true),
    toasts,
    history,
    schedules,
    scheduleMeta,
    scheduleCheck,
    dismissToast,
    saveSettings,
    saveAndConnect,
    disconnect,
    forgetPassword,
    startFeed,
    addSchedule,
    updateSchedule,
    removeSchedule,
    importFromDevice,
    syncSchedules,
    clearHistory,
    clearSchedules,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

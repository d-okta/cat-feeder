/**
 * Format pesan MQTT (encode/parse) — terpisah dari UI dan dari koneksi.
 * Untuk menyesuaikan dengan ESP32 lain: ubah ENCODERS dan parseMessage().
 */
import { PROFILES } from './config.js'

const SLOT_KEYS = ['slot1', 'slot2', 'slot3']

export const getProfile = (settings) => PROFILES[settings.profile] || PROFILES.firmware

export function resolveTopics(settings) {
  const base = getProfile(settings).defaultTopics((settings.deviceId || 'feeder01').trim())
  const out = { ...base }
  for (const key of Object.keys(base)) {
    const custom = settings.topics?.[key]
    if (typeof custom === 'string' && custom.trim()) out[key] = custom.trim()
  }
  return out
}

/** Selalu WSS. Menerima "host", "host:port", atau URL lengkap. */
export function buildBrokerUrl({ host, port, path }) {
  let h = String(host || '').trim().replace(/^[a-z]+:\/\//i, '')
  let embeddedPath = ''
  const slash = h.indexOf('/')
  if (slash >= 0) {
    embeddedPath = h.slice(slash)
    h = h.slice(0, slash)
  }
  let p = String(port || '').trim()
  const m = h.match(/^(.*):(\d+)$/)
  if (m) {
    h = m[1]
    if (!p) p = m[2]
  }
  if (!h) return null
  const pth = embeddedPath || String(path || '/mqtt').trim() || '/mqtt'
  return `wss://${h}:${p || 8084}${pth.startsWith('/') ? pth : `/${pth}`}`
}

export function validateSettings(s, password) {
  if (!buildBrokerUrl(s)) return 'Isi hostname broker dari Overview EMQX.'
  const port = Number(s.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 'Port WebSocket harus berupa angka 1–65535.'
  if (port === 8883 || port === 1883)
    return 'Port 8883/1883 adalah MQTT TCP. Gunakan port WSS broker, misalnya 8084 untuk EMQX.'
  if (!String(s.username || '').trim()) return 'Username wajib diisi.'
  if (!password) return 'Password wajib diisi.'
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(s.deviceId || '')) return 'Device ID harus 1 sampai 40 huruf, angka, tanda minus, atau garis bawah.'
  const topics = Object.values(resolveTopics(s)).filter(Boolean)
  if (topics.some((t) => /[+#\u0000]/.test(t)) || new Set(topics).size !== topics.length)
    return 'Topic harus berbeda dan tidak boleh berisi wildcard + atau #.'
  return ''
}

/* ---------------------------- ENCODE ---------------------------- */
// Setiap encoder mengembalikan pesan: { topic: <kunci topic>, payload, retain? }

const ENCODERS = {
  firmware: {
    feed(portion, ctx) {
      if (!Number.isInteger(portion) || portion < 1 || portion > 3) throw new Error('Porsi harus 1 sampai 3 siklus.')
      const messages = []
      // `portion` disimpan di NVS firmware, jadi hanya dikirim bila berbeda dari yang terakhir dikirim
      if (ctx.lastPortion !== portion) messages.push({ topic: 'command', payload: `portion ${portion}` })
      messages.push({ topic: 'command', payload: 'feed' })
      return messages
    },
    schedule(items, profile) {
      if (items.length > profile.maxSlots) throw new Error('Firmware hanya mendukung dua slot jadwal.')
      const times = new Set()
      for (const item of items) {
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(item.time) ||
            !Number.isInteger(item.cycles) || item.cycles < 1 || item.cycles > 3)
          throw new Error('Jam atau jumlah siklus jadwal tidak valid.')
        if (item.enabled && times.has(item.time)) throw new Error('Dua jadwal aktif tidak boleh memiliki jam sama.')
        if (item.enabled) times.add(item.time)
      }
      const off = []
      const on = []
      const warnings = []
      for (let i = 0; i < profile.maxSlots; i += 1) {
        const item = items[i]
        // Matikan kedua slot dahulu agar pertukaran jam tidak ditolak sebagai duplikat.
        off.push({ topic: 'command', payload: `off ${i + 1}` })
        if (item && item.enabled) {
          const [hh, mm] = item.time.split(':')
          on.push({ topic: 'command', payload: `schedule ${i + 1} ${hh} ${mm} ${item.cycles}` })
        }
      }
      if (items.length > profile.maxSlots)
        warnings.push(`Firmware hanya punya ${profile.maxSlots} slot; jadwal ke-${profile.maxSlots + 1} dan seterusnya tidak dikirim.`)
      return { messages: [...off, ...on], warnings } // `off` dulu agar tidak bentrok validasi duplikat
    },
    statusRequest: () => [{ topic: 'command', payload: 'status' }],
  },

  json: {
    feed: () => [{ topic: 'command', payload: JSON.stringify({ command: 'feed' }) }],
    schedule(items) {
      const byPeriod = {}
      const warnings = []
      for (const item of items) {
        if (!item.enabled) continue
        if (!['morning', 'afternoon', 'evening'].includes(item.period)) {
          warnings.push(`Jadwal kustom ${item.time} dilewati: profil JSON hanya mendukung pagi/siang/malam.`)
        } else if (byPeriod[item.period]) {
          warnings.push(`Jadwal ${item.period} ganda dilewati (${item.time}).`)
        } else byPeriod[item.period] = item.time
      }
      // retained agar ESP32 menerima jadwal terakhir saat baru tersambung
      return { messages: [{ topic: 'schedule', payload: JSON.stringify(byPeriod), retain: true }], warnings }
    },
    statusRequest: () => [],
  },
}

const enc = (settings) => ENCODERS[settings.profile] || ENCODERS.firmware
export const encodeFeed = (settings, portion, ctx) => enc(settings).feed(portion, ctx)
export const encodeSchedule = (settings, items) => enc(settings).schedule(items, getProfile(settings))
export const encodeStatusRequest = (settings) => enc(settings).statusRequest()

/* ----------------------------- PARSE ---------------------------- */

function friendlyError(code) {
  if (code === 'command_not_allowed') return 'Perintah ditolak ESP32 (tidak diizinkan dari jarak jauh).'
  return `ESP32 melaporkan error: ${code}`
}

function parseHistory(text) {
  let d
  try {
    d = JSON.parse(text)
  } catch {
    return null
  }
  if (!d || typeof d !== 'object') return null
  const type = /auto|otomatis|schedule|jadwal/i.test(String(d.type || d.mode || '')) ? 'Otomatis' : 'Manual'
  const failed = /fail|gagal|error|reject|tolak/i.test(String(d.status || d.result || ''))
  let at = null
  if (typeof d.ts === 'number') at = d.ts < 1e12 ? d.ts * 1000 : d.ts
  else {
    const raw = d.clock || d.timestamp || (d.date && d.time ? `${d.date} ${d.time}` : d.time)
    if (raw) {
      const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(raw))
      const parsed = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : Date.parse(raw)
      if (!Number.isNaN(parsed)) at = parsed
    }
  }
  return {
    kind: 'history',
    entry: {
      type,
      status: failed ? 'Gagal' : 'Selesai',
      at: at || Date.now(),
      cycles: Number(d.cycles) || null,
      note: at ? 'Dilaporkan ESP32' : 'Dilaporkan ESP32 (tanpa waktu, memakai waktu terima)',
    },
  }
}

/** Mengubah pesan MQTT masuk menjadi event: availability | status | history | error | null */
export function parseMessage(settings, topics, topic, text) {
  const t = String(text).trim()
  if (topics.reply && topic === topics.reply) {
    const message = t.replace(/^.*? \| /, '')
    return { kind: 'reply', message, error: /^(ERROR:|DITOLAK:)/.test(message) }
  }
  if (topics.history && topic === topics.history) return parseHistory(t)

  if (topics.availability && topic === topics.availability && topic !== topics.status) {
    return { kind: 'availability', online: /^online$/i.test(t) }
  }

  if (topic === topics.status) {
    if (/^(online|offline)$/i.test(t)) return { kind: 'availability', online: /^online$/i.test(t) }
    let d
    try {
      d = JSON.parse(t)
    } catch {
      return null
    }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null
    if (d.error) return { kind: 'error', message: friendlyError(d.error) }

    let online
    if (d.online === true || d.status === 'online') online = true
    else if (d.online === false || d.status === 'offline') online = false

    const slots = SLOT_KEYS.map((key) => {
      const s = d[key]
      return s ? { enabled: !!s.enabled, hour: Number(s.hour), minute: Number(s.minute), cycles: Number(s.cycles) } : null
    })
    while (slots.length && !slots[slots.length - 1]) slots.pop()

    return {
      kind: 'status',
      status: {
        online,
        state: typeof d.state === 'string' ? d.state : undefined,
        storage: d.storage,
        rtc: d.rtc,
        token: typeof d.token === 'string' && /^[a-f0-9]{32}$/.test(d.token) ? d.token : undefined,
        manualCycles: Number.isInteger(d.manualCycles) && d.manualCycles >= 1 && d.manualCycles <= 3 ? d.manualCycles : undefined,
        clock: typeof d.clock === 'string' && d.rtc !== false ? d.clock : undefined,
        slots,
      },
    }
  }
  return null
}

/** Bandingkan jadwal lokal dengan slot yang dilaporkan ESP32. null = tidak bisa diverifikasi. */
export function verifySchedule(settings, items, status) {
  const profile = getProfile(settings)
  if (!profile.ackFromStatus || !status?.slots?.length) return null
  const result = []
  for (let i = 0; i < profile.maxSlots; i += 1) {
    const dev = status.slots[i]
    if (!dev) return null
    const item = items[i]
    if (item && item.enabled) {
      const [h, m] = item.time.split(':').map(Number)
      result.push(dev.enabled && dev.hour === h && dev.minute === m && dev.cycles === item.cycles)
    } else result.push(!dev.enabled)
  }
  return result
}

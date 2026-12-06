export const pad = (n) => String(n).padStart(2, '0')

export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const fmtClock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
export const fmtHM = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`

const longFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const shortFmt = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
export const fmtDateLong = (d) => longFmt.format(d)
export const fmtDateShort = (d) => shortFmt.format(d)

/** Jadwal aktif terdekat setelah `now`. items: [{enabled,time:'HH:MM',...}] */
export function nextOccurrence(items, now = new Date()) {
  let best = null
  for (const item of items) {
    if (!item.enabled || !/^\d{2}:\d{2}$/.test(item.time)) continue
    const [h, m] = item.time.split(':').map(Number)
    const at = new Date(now)
    at.setHours(h, m, 0, 0)
    if (at <= now) at.setDate(at.getDate() + 1)
    if (!best || at < best.at) best = { item, at }
  }
  return best
}

export function relativeUntil(at, now = new Date()) {
  const mins = Math.max(0, Math.round((at - now) / 60000))
  if (mins < 1) return 'kurang dari 1 menit lagi'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h ? `${h} jam ${m} menit lagi` : `${m} menit lagi`
}

/** "2026-11-29 07:00:00" (waktu lokal perangkat) -> Date */
export function parseDeviceClock(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(text || '')
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
}

export const PERIODS = {
  morning: { label: 'Pagi', time: '07:00' },
  afternoon: { label: 'Siang', time: '12:00' },
  evening: { label: 'Malam', time: '17:00' },
  custom: { label: 'Kustom', time: '09:00' },
}

export function guessPeriod(hour) {
  if (hour < 11) return 'morning'
  if (hour < 15) return 'afternoon'
  return 'evening'
}

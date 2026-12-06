export default function StatusPill({ tone = 'idle', label, title }) {
  return (
    <span className={`pill pill-${tone}`} title={title}>
      <span className="dot" aria-hidden="true" />
      {label}
    </span>
  )
}

export const MQTT_LABEL = {
  idle: ['idle', 'Belum terhubung'],
  connecting: ['warn', 'Menghubungkan…'],
  connected: ['ok', 'Terhubung'],
  reconnecting: ['warn', 'Mencoba ulang…'],
  error: ['bad', 'Gagal terhubung'],
}

export function esp32Pill(conn, device) {
  if (conn.state !== 'connected') return ['idle', 'Tidak diketahui']
  if (device.availability === 'online') return ['ok', 'Online']
  if (device.availability === 'offline') return ['bad', 'Offline']
  return ['idle', 'Menunggu status']
}

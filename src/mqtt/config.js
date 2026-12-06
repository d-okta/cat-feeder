/**
 * Konfigurasi MQTT & profil protokol.
 * Jika format program ESP32 berbeda, ubah file ini dan protocol.js.
 */
export const DEFAULT_SETTINGS = {
  host: '',
  port: '8084', // WebSocket Secure EMQX, bukan MQTT TCP 8883.
  path: '/mqtt',
  username: '',
  remember: false, // simpan password di perangkat ini (localStorage)
  autoConnect: false,
  deviceId: 'feeder01',
  profile: 'firmware',
  topics: {}, // override topic dari halaman Pengaturan
}

export const TIMING = {
  feedCycleMs: 2800, // perkiraan durasi satu siklus servo di firmware
  ackTimeoutMs: 8000, // tunggu status balasan setelah perintah feed
  doneTimeoutMs: 40000, // batas tunggu urutan gerak selesai
  publishTimeoutMs: 6000,
  scheduleGapMs: 300, // jeda antar perintah jadwal
}

export const TOPIC_LABELS = {
  command: 'Perintah (manual & jadwal)',
  status: 'Status',
  reply: 'Balasan perintah',
  availability: 'Ketersediaan (online/offline)',
  history: 'Riwayat',
  schedule: 'Jadwal (khusus profil JSON)',
}

export const PROFILES = {
  // Sesuai ../mqtt/feeder/feeder.ino dengan token sekali pakai.
  firmware: {
    label: 'Firmware ESP32 feeder01 (perintah teks)',
    maxSlots: 2,
    ackFromStatus: true, // firmware membalas status setiap menerima perintah
    availabilityFromStatus: false, // online/offline dari topic availability (LWT)
    defaultTopics: (id) => ({
      command: `catfeeder/${id}/cmd`,
      status: `catfeeder/${id}/status`,
      reply: `catfeeder/${id}/reply`,
      availability: `catfeeder/${id}/availability`,
      history: `catfeeder/${id}/history`,
      schedule: '',
    }),
  },
  // Format awal pada spesifikasi webapp
  json: {
    label: 'JSON generik (catfeeder/manual, status, schedule, history)',
    maxSlots: 3,
    ackFromStatus: false,
    availabilityFromStatus: true,
    defaultTopics: () => ({
      command: 'catfeeder/manual',
      status: 'catfeeder/status',
      availability: '',
      history: 'catfeeder/history',
      schedule: 'catfeeder/schedule',
    }),
  },
}

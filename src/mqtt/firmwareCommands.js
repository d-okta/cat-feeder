export function createFirmwareCommands(publish, timeoutMs = 8000) {
  let pending = null
  let lastToken
  let generation = 0

  function cancel(message = 'Koneksi berubah. Hasil perintah belum dapat dipastikan; periksa perangkat.') {
    generation += 1
    lastToken = undefined
    if (pending) pending.finish(new Error(message))
  }

  function receive(event, retained = false) {
    if (retained) return
    if (event.kind === 'status' && event.status.token) lastToken = event.status.token
    const p = pending
    if (!p) return
    if (event.kind === 'reply') {
      if (event.error) return p.finish(new Error(event.message))
      if (event.message.startsWith(p.expected)) p.ack = true
    }
    if (event.kind === 'status' && event.status.token && event.status.token !== p.previousToken) {
      p.status = event.status
      if (p.recovery && (p.status.storage !== true || p.status.state === 'RECOVERY_REQUIRED'))
        return p.finish(new Error('Recovery gagal. Periksa mekanisme dan penyimpanan ESP32.'))
    }
    if (p.ack && p.status && (!p.recovery || p.status.state === 'IDLE')) p.finish(null, p.status)
  }

  function exchange(payload, expected, previousToken = lastToken, recovery = false) {
    if (pending) return Promise.reject(new Error('Perintah lain masih menunggu balasan ESP32.'))
    return new Promise((resolve, reject) => {
      const p = {
        expected, previousToken, recovery, ack: false, status: null,
        finish(error, status) {
          if (pending !== p) return
          clearTimeout(p.timer)
          pending = null
          if (error) reject(error)
          else resolve(status)
        },
      }
      pending = p
      p.timer = setTimeout(() => p.finish(new Error('Balasan ESP32 tidak lengkap. Periksa status/perangkat sebelum mengulang; perintah tidak dikirim ulang otomatis.')), timeoutMs)
      Promise.resolve().then(() => {
        if (pending === p) return publish(payload)
      }).catch((err) => p.finish(err))
    })
  }

  const status = () => exchange('status', 'OK: status diperbarui.')

  async function command(text, beforeSend = () => {}) {
    if (!/^(feed|recover confirm|portion [1-3]|off [12]|schedule [12] \d{2} \d{2} [1-3])$/.test(text))
      throw new Error('Format perintah firmware tidak valid.')
    const started = generation
    const fresh = await status()
    if (started !== generation) throw new Error('Koneksi berubah; perintah dibatalkan.')
    const recovery = text === 'recover confirm'
    const requiredState = recovery ? 'RECOVERY_REQUIRED' : 'IDLE'
    if (fresh.state !== requiredState || fresh.storage !== true)
      throw new Error(`ESP32 belum ${requiredState} atau penyimpanan tidak siap.`)
    if (text.startsWith('schedule ') && fresh.rtc !== true) throw new Error('RTC belum valid. Setel waktu lewat Serial.')
    beforeSend(fresh)
    const expected = recovery ? 'Pemulihan: bergerak ke posisi isi.' : text === 'feed' ? 'Mulai manual:' : 'Konfigurasi tersimpan dan diverifikasi.'
    return exchange(`${fresh.token} ${text}`, expected, fresh.token, recovery)
  }

  // ponytail: firmware belum memiliki request ID; gunakan satu pengendali aktif pada satu waktu.
  return { receive, cancel, status, command }
}

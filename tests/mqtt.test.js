import assert from 'node:assert/strict'
import { createFirmwareCommands } from '../src/mqtt/firmwareCommands.js'
import { DEFAULT_SETTINGS } from '../src/mqtt/config.js'
import { buildBrokerUrl, encodeSchedule, parseMessage, resolveTopics, verifySchedule } from '../src/mqtt/protocol.js'

const settings = { ...DEFAULT_SETTINGS, host: 'example.emqxsl.com' }
const topics = resolveTopics(settings)
assert.equal(buildBrokerUrl(settings), 'wss://example.emqxsl.com:8084/mqtt')
assert.equal(topics.reply, 'catfeeder/feeder01/reply')
assert.equal(parseMessage(settings, topics, topics.reply, '2026-11-29 12:00:00 | DITOLAK: sibuk.').error, true)
assert.equal(parseMessage(settings, topics, topics.status, 'not json'), null)

let tokenIndex = 0
let token = (++tokenIndex).toString(16).padStart(32, '0')
let state = 'IDLE'
let cycles = 1
let dropReply = false
let rejectCommand = false
let ignoreRequest = false
const slots = [
  { enabled: true, hour: 7, minute: 0, cycles: 1 },
  { enabled: true, hour: 17, minute: 0, cycles: 2 },
]
const sent = []
const snapshot = () => ({ state, storage: true, rtc: true, clock: '2026-11-29 12:00:00', token, manualCycles: cycles, slot1: { ...slots[0] }, slot2: { ...slots[1] } })
let commands
function receive(topic, payload, retained = false) {
  commands.receive(parseMessage(settings, topics, topic, payload), retained)
}
commands = createFirmwareCommands(async (payload) => {
  sent.push(payload)
  if (ignoreRequest) return
  const parts = payload.split(' ')
  const cmd = payload === 'status' ? 'status' : parts.slice(1).join(' ')
  if (cmd !== 'status') assert.equal(parts[0], token, 'Every mutation must use the current token')
  token = (++tokenIndex).toString(16).padStart(32, '0')
  let reply = 'OK: status diperbarui.'
  if (cmd !== 'status') {
    if (rejectCommand) reply = 'DITOLAK: token salah/kedaluwarsa.'
    else if (cmd === 'feed') { state = 'MOVING_OUT'; reply = '2026-11-29 12:00:00 | Mulai manual: 2 siklus.' }
    else {
      const [op, a, h, m, n] = cmd.split(' ')
      if (op === 'portion') cycles = Number(a)
      if (op === 'off') slots[Number(a) - 1].enabled = false
      if (op === 'schedule') {
        assert(!slots.some((s, i) => i !== Number(a) - 1 && s.enabled && s.hour === Number(h) && s.minute === Number(m)), 'Slot swap must not create duplicate schedules')
        slots[Number(a) - 1] = { enabled: true, hour: Number(h), minute: Number(m), cycles: Number(n) }
      }
      reply = 'uptime 200 ms | Konfigurasi tersimpan dan diverifikasi.'
    }
  }
  // Exercise status arriving before reply, as well as retained stale data.
  receive(topics.status, JSON.stringify({ ...snapshot(), token: 'f'.repeat(32) }), true)
  receive(topics.status, JSON.stringify(snapshot()))
  if (!dropReply) receive(topics.reply, reply)
}, 30)

const fresh = await commands.status()
assert.equal(fresh.manualCycles, 1)
assert.equal((await commands.command('portion 2')).manualCycles, 2)
assert.equal((await commands.command('feed')).state, 'MOVING_OUT')
const beforeBusy = sent.length
await assert.rejects(commands.command('feed'), /belum IDLE/)
assert.equal(sent.length, beforeBusy + 1, 'Busy state must send only status, never feed')
state = 'IDLE'
rejectCommand = true
await assert.rejects(commands.command('portion 1'), /DITOLAK/)
rejectCommand = false

const schedule = [{ enabled: true, time: '17:00', cycles: 2 }, { enabled: true, time: '07:00', cycles: 1 }]
let final
for (const msg of encodeSchedule(settings, schedule).messages) final = await commands.command(msg.payload)
assert(verifySchedule(settings, schedule, final).every(Boolean))
assert.throws(() => encodeSchedule(settings, [{ ...schedule[0], time: '25:00' }]), /tidak valid/)
assert.throws(() => encodeSchedule(settings, [schedule[0], schedule[0]]), /jam sama/)

dropReply = true
const beforeTimeout = sent.length
await assert.rejects(commands.command('feed'), /Balasan ESP32 tidak lengkap/)
assert.equal(sent.length, beforeTimeout + 1, 'No feed without a fresh acknowledged status')
dropReply = false
ignoreRequest = true
const waiting = commands.status()
await assert.rejects(commands.status(), /Perintah lain/)
commands.cancel('Koneksi terputus')
await assert.rejects(waiting, /Koneksi terputus/)

// A disconnect after status arrives but before command continuation must cancel movement.
ignoreRequest = false
let disconnected
disconnected = createFirmwareCommands(async () => {
  disconnected.receive({ kind: 'reply', message: 'OK: status diperbarui.' })
  disconnected.receive({ kind: 'status', status: { state: 'IDLE', storage: true, token: 'a'.repeat(32) } })
  disconnected.cancel()
}, 30)
await assert.rejects(disconnected.command('feed'), /Koneksi berubah/)
console.log('PASS: tokens, reply parsing, retained rejection, busy, rejection, timeout, disconnect, no retry, slot swap, schedule validation.')

const uncertainSent = []
let uncertain
uncertain = createFirmwareCommands(async (payload) => {
  uncertainSent.push(payload)
  if (payload === 'status') {
    uncertain.receive({ kind: 'reply', message: 'OK: status diperbarui.' })
    uncertain.receive({ kind: 'status', status: { state: 'IDLE', storage: true, token: 'b'.repeat(32) } })
  }
}, 30)
await assert.rejects(uncertain.command('feed'), /Balasan ESP32 tidak lengkap/)
assert.deepEqual(uncertainSent, ['status', `${'b'.repeat(32)} feed`], 'Lost feed reply must never trigger an automatic resend')
console.log('PASS: feed acknowledgment lost, exactly one feed sent.')

for (const initial of [{ state: 'IDLE', storage: true }, { state: 'RECOVERY_REQUIRED', storage: false }]) {
  const published = []
  let guarded
  guarded = createFirmwareCommands(async (payload) => {
    published.push(payload)
    guarded.receive({ kind: 'reply', message: 'OK: status diperbarui.' })
    guarded.receive({ kind: 'status', status: { ...initial, token: 'a'.repeat(32) } })
  }, 30)
  await assert.rejects(guarded.command('recover confirm'), /RECOVERY_REQUIRED.*penyimpanan/)
  assert.deepEqual(published, ['status'])
}

for (const outcome of ['success', 'storage-failure', 'recovery-required', 'lost-reply', 'disconnect']) {
  const published = []
  let recovery
  recovery = createFirmwareCommands(async (payload) => {
    published.push(payload)
    if (payload === 'status') {
      recovery.receive({ kind: 'reply', message: 'OK: status diperbarui.' })
      recovery.receive({ kind: 'status', status: { state: 'RECOVERY_REQUIRED', storage: true, token: 'a'.repeat(32) } })
    } else {
      recovery.receive({ kind: 'status', status: { state: 'MOVING_HOME', storage: true, token: 'b'.repeat(32) } })
      if (outcome !== 'lost-reply') recovery.receive({ kind: 'reply', message: 'Pemulihan: bergerak ke posisi isi.' })
    }
  }, 50)
  let finished = false
  const result = recovery.command('recover confirm').then((st) => { finished = true; return st })
  await new Promise(setImmediate)
  assert.equal(finished, false, 'Starting recovery is not completion')
  const completed = { kind: 'status', status: { state: 'IDLE', storage: true, token: 'b'.repeat(32) } }
  recovery.receive(completed, true)
  await new Promise(setImmediate)
  assert.equal(finished, false, 'Retained IDLE cannot confirm recovery')
  if (outcome === 'disconnect') {
    recovery.cancel('Koneksi terputus')
    await assert.rejects(result, /Koneksi terputus/)
  } else if (outcome === 'lost-reply') {
    recovery.receive(completed)
    await assert.rejects(result, /Balasan ESP32 tidak lengkap/)
  } else if (outcome === 'storage-failure' || outcome === 'recovery-required') {
    recovery.receive({ kind: 'status', status: { ...completed.status, storage: outcome !== 'storage-failure', state: outcome === 'recovery-required' ? 'RECOVERY_REQUIRED' : 'IDLE' } })
    await assert.rejects(result, /Recovery gagal/)
  } else {
    recovery.receive(completed)
    assert.equal((await result).state, 'IDLE')
  }
  assert.deepEqual(published, ['status', `${'a'.repeat(32)} recover confirm`], 'Recovery must never retry automatically')
}
console.log('PASS: recovery state/storage guards, completion, retained rejection, storage failure, timeout, disconnect, no retry.')

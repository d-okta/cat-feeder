/**
 * Pembungkus MQTT.js — tidak tahu apa-apa tentang React atau UI.
 * Callback: onStatus(state, errorText) dan onMessage(topic, text)
 * state: idle | connecting | connected | reconnecting | error
 */
import mqtt from 'mqtt'
import { TIMING } from './config'

const decoder = new TextDecoder()

function explain(err) {
  const msg = String(err?.message || err || '')
  if (/not authorized|bad user|bad username|code 4|code 5/i.test(msg) || [4, 5, 134, 135].includes(err?.code))
    return 'Username/password salah atau tidak punya izin. Periksa Authentication dan Authorization broker.'
  if (/connack timeout|timeout/i.test(msg)) return 'Broker tidak merespons (timeout). Periksa host, port, dan koneksi internet.'
  if (/keepalive/i.test(msg)) return 'Koneksi terputus (keepalive timeout).'
  return msg && msg !== '[object Event]' && msg !== 'undefined'
    ? msg
    : 'Tidak dapat membuka WebSocket. Periksa host, port WSS (EMQX: 8084), path (/mqtt), dan internet.'
}

const isFatal = (err) => [4, 5, 134, 135].includes(err?.code) || /not authorized|bad user/i.test(String(err?.message || ''))

export function createMqttClient({ onStatus, onMessage }) {
  let client = null

  function disconnect() {
    if (!client) return
    const c = client
    client = null
    c.removeAllListeners()
    c.on('error', () => {})
    c.end(true)
    onStatus('idle', '')
  }

  function connect({ url, username, password, clientId }) {
    if (client) {
      const old = client
      client = null
      old.removeAllListeners()
      old.on('error', () => {})
      old.end(true)
    }
    onStatus('connecting', '')
    let c
    try {
      c = mqtt.connect(url, {
        clientId,
        username,
        password,
        clean: true,
        keepalive: 30,
        reconnectPeriod: 4000,
        connectTimeout: 10000,
        protocolVersion: 4,
        resubscribe: true,
        queueQoSZero: false,
      })
    } catch (err) {
      onStatus('error', explain(err))
      return
    }
    client = c
    let lastError = ''

    c.on('connect', () => {
      lastError = ''
      onStatus('connected', '')
    })
    c.on('reconnect', () => onStatus('connecting', lastError))
    c.on('close', () => {
      if (client === c) onStatus('reconnecting', lastError)
    })
    c.on('error', (err) => {
      if (client !== c) return
      lastError = explain(err)
      if (isFatal(err)) {
        client = null
        c.removeAllListeners()
        c.on('error', () => {})
        c.end(true)
        onStatus('error', lastError)
      } else onStatus(c.connected ? 'connected' : 'reconnecting', lastError)
    })
    c.on('message', (topic, payload, packet) => onMessage(topic, decoder.decode(payload), packet))
  }

  const isConnected = () => !!client && client.connected

  function publish(topic, payload, { qos = 1, retain = false } = {}) {
    return new Promise((resolve, reject) => {
      if (!isConnected()) return reject(new Error('MQTT belum terhubung'))
      if (!topic) return reject(new Error('Topic belum diatur'))
      const timer = setTimeout(() => reject(new Error('Broker tidak mengonfirmasi pesan (timeout)')), TIMING.publishTimeoutMs)
      client.publish(topic, payload, { qos, retain }, (err) => {
        clearTimeout(timer)
        if (err) reject(err)
        else resolve()
      })
    })
  }

  function subscribe(topics) {
    return new Promise((resolve, reject) => {
      if (!isConnected()) return reject(new Error('MQTT belum terhubung'))
      client.subscribe(topics, { qos: 1 }, (err, granted) => {
        if (err) return reject(err)
        resolve({ denied: (granted || []).filter((g) => g.qos === 128).map((g) => g.topic) })
      })
    })
  }

  return { connect, disconnect, publish, subscribe, isConnected }
}

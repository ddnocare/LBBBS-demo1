const net = require('node:net')
const config = require('./config.js')

const enabled = config.redis.enabled
let socket = null
let connected = false
let connecting = null
let buffer = Buffer.alloc(0)
let queue = []
let reconnectTimer = null
let closed = false

let target = null
if (enabled) {
  try {
    const url = new URL(config.redis.url)
    target = {
      host: url.hostname || '127.0.0.1',
      port: Number(url.port) || 6379,
      password: url.password ? decodeURIComponent(url.password) : '',
      db: config.redis.db
    }
  } catch (e) {
    target = null
  }
}

function keyOf(key) { return config.redis.prefix + key }

function encodeCommand(args) {
  const parts = ['*' + args.length + '\r\n']
  args.forEach(a => {
    const value = String(a)
    parts.push('$' + Buffer.byteLength(value) + '\r\n' + value + '\r\n')
  })
  return parts.join('')
}

function readLine(buf, offset) {
  const index = buf.indexOf('\r\n', offset)
  if (index < 0) return null
  return { line: buf.toString('utf8', offset, index), next: index + 2 }
}

function parseReply(buf, offset) {
  if (offset >= buf.length) return null
  const type = String.fromCharCode(buf[offset])
  const lineInfo = readLine(buf, offset + 1)
  if (!lineInfo) return null
  const line = lineInfo.line
  if (type === '+' || type === '-') {
    return type === '-'
      ? { error: new Error(line), offset: lineInfo.next }
      : { value: line, offset: lineInfo.next }
  }
  if (type === ':') return { value: Number(line), offset: lineInfo.next }
  if (type === '$') {
    const length = Number(line)
    if (length < 0) return { value: null, offset: lineInfo.next }
    const start = lineInfo.next
    if (buf.length < start + length + 2) return null
    return { value: buf.toString('utf8', start, start + length), offset: start + length + 2 }
  }
  if (type === '*') {
    const count = Number(line)
    let cursor = lineInfo.next
    const values = []
    for (let i = 0; i < count; i++) {
      const item = parseReply(buf, cursor)
      if (!item) return null
      if (item.error) return item
      values.push(item.value)
      cursor = item.offset
    }
    return { value: values, offset: cursor }
  }
  return { error: new Error('invalid redis reply'), offset: lineInfo.next }
}

function drain() {
  while (queue.length) {
    const reply = parseReply(buffer, 0)
    if (!reply) return
    buffer = buffer.slice(reply.offset)
    const pending = queue.shift()
    if (reply.error) pending.reject(reply.error)
    else pending.resolve(reply.value)
  }
}

function failAll(err) {
  const pending = queue
  queue = []
  pending.forEach(p => p.reject(err))
}

function clearReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = null
}

function scheduleReconnect() {
  if (closed || reconnectTimer) return
  reconnectTimer = setTimeout(() => { reconnectTimer = null; connect().catch(() => {}) }, 2000)
}

function connect() {
  if (!enabled || !target || closed) return Promise.reject(new Error('redis disabled'))
  if (connected && socket && !socket.destroyed) return Promise.resolve()
  if (connecting) return connecting
  connecting = new Promise((resolve, reject) => {
    let settled = false
    socket = net.createConnection({ host: target.host, port: target.port })
    socket.setNoDelay(true)
    socket.once('connect', () => {
      connected = true
      clearReconnect()
      settled = true
      resolve()
      if (target.password) command('AUTH', target.password).catch(() => {})
      if (target.db) command('SELECT', String(target.db)).catch(() => {})
    })
    socket.on('data', chunk => { buffer = Buffer.concat([buffer, chunk]); drain() })
    socket.on('error', err => {
      connected = false
      failAll(err)
      if (!settled) { settled = true; reject(err) }
    })
    socket.on('close', () => {
      connected = false
      failAll(new Error('redis disconnected'))
      if (!closed) scheduleReconnect()
    })
  })
  return connecting.finally(() => { connecting = null })
}

function command(...args) {
  if (!enabled || !target || closed) return Promise.reject(new Error('redis disabled'))
  return connect().then(() => new Promise((resolve, reject) => {
    queue.push({ resolve, reject })
    socket.write(encodeCommand(args))
  }))
}

async function safe(...args) {
  try { return await command(...args) } catch (e) { return null }
}

const get = key => safe('GET', keyOf(key))
const del = key => safe('DEL', keyOf(key))
const set = (key, value, ttlMs) => ttlMs > 0
  ? safe('SET', keyOf(key), String(value), 'PX', String(Math.floor(ttlMs)))
  : safe('SET', keyOf(key), String(value))

async function allow(key, max, windowMs) {
  if (!enabled || !config.rateLimit.enabled || !target) return true
  try {
    const count = await command('INCR', keyOf(key))
    if (count === 1) await command('PEXPIRE', keyOf(key), Math.floor(windowMs))
    return Number(count) <= max
  } catch (e) {
    return true
  }
}

function status() {
  return { enabled, connected, prefix: config.redis.prefix }
}

function close() {
  closed = true
  clearReconnect()
  if (socket && !socket.destroyed) socket.destroy()
  connected = false
}

module.exports = { enabled, get, set, del, allow, status, close, command }

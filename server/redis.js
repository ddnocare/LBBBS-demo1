const net = require('node:net')
const crypto = require('node:crypto')
const config = require('./config.js')

const enabled = config.redis.enabled
let socket = null
let connected = false
let connecting = null
let buffer = Buffer.alloc(0)
let queue = []
let reconnectTimer = null
let reconnectAttempts = 0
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
  reconnectAttempts = Math.min(reconnectAttempts + 1, 6)
  const delay = Math.min(30000, 500 * Math.pow(2, reconnectAttempts - 1))
  reconnectTimer = setTimeout(() => { reconnectTimer = null; connect().catch(() => {}) }, delay)
}

function connect() {
  if (!enabled || !target || closed) return Promise.reject(new Error('redis disabled'))
  if (connected && socket && !socket.destroyed) return Promise.resolve()
  if (connecting) return connecting
  connecting = new Promise((resolve, reject) => {
    let settled = false
    socket = net.createConnection({ host: target.host, port: target.port })
    socket.setNoDelay(true)
    socket.once('connect', async () => {
      try {
        if (target.password) await command('AUTH', target.password)
        if (target.db) await command('SELECT', String(target.db))
        connected = true
        reconnectAttempts = 0
        clearReconnect()
        settled = true
        resolve()
      } catch (err) {
        connected = false
        settled = true
        try { socket.destroy() } catch (e) {}
        reject(err)
      }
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
    const script = "local c=redis.call('INCR',KEYS[1]) if c==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end return c"
    const count = await command('EVAL', script, '1', keyOf(key), Math.floor(windowMs))
    return Number(count) <= max
  } catch (e) {
    console.warn('[redis] 限流不可用，按配置处理:', config.rateLimitFailOpen ? '放行' : '拒绝')
    return config.rateLimitFailOpen
  }
}

function status() {
  return { enabled, connected: connected && !closed, prefix: config.redis.prefix }
}

const localLocks = new Map()
function pruneLocalLocks() {
  const nowMs = Date.now()
  for (const [k, v] of localLocks) if (v.expires <= nowMs) localLocks.delete(k)
}
async function acquireLock(key, ttlMs = 10000) {
  const lockKey = 'lock:' + key
  const token = crypto.randomUUID()
  pruneLocalLocks()
  if (!enabled || !target) {
    if (localLocks.has(lockKey)) return null
    localLocks.set(lockKey, { token, expires: Date.now() + ttlMs })
    return token
  }
  try {
    const ok = await command('SET', keyOf(lockKey), token, 'NX', 'PX', String(ttlMs))
    return ok === 'OK' || ok === true || ok === 1 ? token : null
  } catch (e) {
    if (localLocks.has(lockKey)) return null
    localLocks.set(lockKey, { token, expires: Date.now() + ttlMs })
    return token
  }
}

async function releaseLock(key, token) {
  const lockKey = 'lock:' + key
  pruneLocalLocks()
  const local = localLocks.get(lockKey)
  if (local) {
    if (local.token === token) localLocks.delete(lockKey)
    return
  }
  if (!enabled || !target) return
  try {
    const script = "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end"
    await command('EVAL', script, '1', keyOf(lockKey), token)
  } catch (e) {}
}

function close() {
  closed = true
  clearReconnect()
  if (socket && !socket.destroyed) socket.destroy()
  connected = false
}

module.exports = { enabled, get, set, del, allow, acquireLock, releaseLock, status, close, command }

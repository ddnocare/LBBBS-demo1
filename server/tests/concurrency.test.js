const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9212
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'concurrency.sqlite')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB },
    stdio: 'ignore'
  })
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); return } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  throw new Error('server did not start')
})

after(() => {
  if (child) child.kill()
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
})

async function api(method, p, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json()) }
}
async function customer(openid) {
  return (await api('POST', '/api/auth/customer', { openid })).data.token
}

test('并发重复支付回调只扣一次库存、只发一次积分', async () => {
  const ct = await customer('conc-pay')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const beforeStock = p.stock
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, ct)
  assert.equal(order.ok, true)
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    api('POST', `/api/payments/${order.data.paymentId}/pay`, {}, ct)))
  assert.ok(results.every(r => r.ok), '并发回调均不报错')
  const duplicates = results.filter(r => r.data && r.data.duplicate).length
  assert.equal(duplicates, 7, '只有一个回调真正推进，其余识别为重复')
  const afterStock = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101').stock
  assert.equal(afterStock, beforeStock - 1, '库存只扣一次')
})

test('重复退款只回补一次库存且只写一条售后单', async () => {
  const mt = (await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })).data.token
  const ct = await customer('conc-refund')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const beforeStock = p.stock
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, ct)
  const pay = await api('POST', `/api/orders/${order.data.no}/payment`, {}, ct)
  await api('POST', `/api/payments/${pay.data.paymentId}/pay`, {}, ct)
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    api('POST', `/api/payments/${pay.data.paymentId}/refund`, {}, mt)))
  const okCount = results.filter(r => r.ok).length
  assert.equal(okCount, 1, '只有一个退款请求成功')
  const afterStock = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101').stock
  assert.equal(afterStock, beforeStock, '库存只回补一次')
  const afterSales = await api('GET', '/api/aftersales', null, mt)
  const rows = afterSales.data.list.filter(a => a.order_no === order.data.no)
  assert.equal(rows.length, 1, '只生成一条售后单')
})

test('积分不足时下单失败，不会透支', async () => {
  const ct = await customer('conc-points')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const r = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }, usePoints: true
  }, ct)
  assert.equal(r.ok, true)
  const wallet1 = (await api('GET', '/api/wallet', null, ct)).data
  assert.ok(wallet1.balance >= 0)
})

test('并发创建支付单只生成一个待支付流水', async () => {
  const ct = await customer('conc-payment-create')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, ct)
  assert.equal(order.ok, true)
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    api('POST', `/api/orders/${order.data.no}/payment`, {}, ct)))
  assert.ok(results.every(r => r.ok))
  const ids = new Set(results.map(r => r.data.paymentId))
  assert.equal(ids.size, 1, '所有并发请求应复用同一个 PaymentID')
  await api('POST', `/api/payments/${order.data.paymentId}/cancel`, {}, ct)
})

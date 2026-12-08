const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9198
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'payment.sqlite')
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
after(() => { if (child) child.kill() })

async function api(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const d = await res.json()
  return { ok: d.ok, data: d.data, error: d.error }
}
async function loginCustomer(openid) {
  const r = await api('POST', '/api/auth/customer', { openid, name: '支付测试客户' })
  return r.data.token
}
async function loginMerchant() {
  const r = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  return r.data.token
}
async function restock() {
  const mt = await loginMerchant()
  await api('POST', '/api/products/Z101/update', { stock: 100 }, mt)
}

// 测试 seam：HTTP API —— 客户下单后进入待支付，支付回调推进到待发货
test('客户下单生成待支付订单与支付单，回调后转待发货并扣库存', async () => {
  await restock()
  const ct = await loginCustomer('pay-test-1')
  const before = await api('GET', '/api/products')
  const prod = before.data.list.find(p => p.code === 'Z101')
  const stockBefore = prod.stock

  const created = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: prod.name, price: prod.price, img: prod.img }, qty: 1, color: '原木色' }],
    address: { name: '支付测试', phone: '13800138000', detail: '上海市演示路 1 号' },
    pay: 'wechat'
  }, ct)
  assert.equal(created.ok, true)
  assert.equal(created.data.status, '待支付')
  assert.ok(created.data.paymentId, '订单应关联支付单')

  const stockAfterOrder = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101').stock
  assert.equal(stockAfterOrder, stockBefore, '下单时不应扣库存')

  const paid = await api('POST', `/api/payments/${created.data.paymentId}/pay`, {}, ct)
  assert.equal(paid.ok, true)
  assert.equal(paid.data.orderStatus, '待发货')

  const stockAfterPay = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101').stock
  assert.equal(stockAfterPay, stockBefore - 1, '支付回调后才扣库存')

  const msgs = await api('GET', '/api/messages', null, ct)
  assert.ok(msgs.data.list.some(m => m.title === '支付成功'))
})

test('支付回调幂等：重复支付同一支付单不重复发货、不重复扣库存', async () => {
  await restock()
  const ct = await loginCustomer('pay-test-2')
  const prod = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101')
  const stockBefore = prod.stock

  const created = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: prod.name, price: prod.price, img: prod.img }, qty: 2 }],
    address: { name: '幂等测试', phone: '13800138000', detail: '上海市演示路 2 号' }, pay: 'wechat'
  }, ct)
  const pid = created.data.paymentId

  const first = await api('POST', `/api/payments/${pid}/pay`, {}, ct)
  assert.equal(first.ok, true)
  const second = await api('POST', `/api/payments/${pid}/pay`, {}, ct)
  assert.equal(second.ok, true)
  assert.equal(second.data.duplicate, true, '重复回调应标记 duplicate')
  assert.equal(second.data.orderStatus, '待发货')

  const stock = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101').stock
  assert.equal(stock, stockBefore - 2, '库存只扣一次')
})

test('支付回调金额不符被拒绝，订单保持待支付', async () => {
  await restock()
  const ct = await loginCustomer('pay-test-3')
  const prod = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101')
  const created = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: prod.name, price: prod.price, img: prod.img }, qty: 1 }],
    address: { name: '金额测试', phone: '13800138000', detail: '上海市演示路 3 号' }, pay: 'wechat'
  }, ct)
  const bad = await api('POST', `/api/payments/${created.data.paymentId}/pay`, { amount: 1 }, ct)
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'pay.reject.callback')
  const orders = await api('GET', '/api/orders', null, ct)
  assert.equal(orders.data.list.find(o => o.no === created.data.no).status, '待支付')
})

test('取消支付后订单不发货，商家看板不计数', async () => {
  await restock()
  const ct = await loginCustomer('pay-test-4')
  const mt = await loginMerchant()
  const prod = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101')
  const created = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: prod.name, price: prod.price, img: prod.img }, qty: 1 }],
    address: { name: '取消测试', phone: '13800138000', detail: '上海市演示路 4 号' }, pay: 'wechat'
  }, ct)
  const cancelled = await api('POST', `/api/payments/${created.data.paymentId}/cancel`, {}, ct)
  assert.equal(cancelled.ok, true)
  const orders = await api('GET', '/api/orders?status=待发货', null, mt)
  assert.equal(orders.data.list.some(o => o.no === created.data.no), false)
})

test('退款闭环：支付后退款，订单转售后中并生成双向消息', async () => {
  await restock()
  const ct = await loginCustomer('pay-test-5')
  const mt = await loginMerchant()
  const prod = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101')
  const stockBefore = prod.stock
  const created = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: prod.name, price: prod.price, img: prod.img }, qty: 1 }],
    address: { name: '退款测试', phone: '13800138000', detail: '上海市演示路 5 号' }, pay: 'wechat'
  }, ct)
  await api('POST', `/api/payments/${created.data.paymentId}/pay`, {}, ct)

  const refunded = await api('POST', `/api/payments/${created.data.paymentId}/refund`, {}, mt)
  assert.equal(refunded.ok, true)
  assert.equal(refunded.data.orderStatus, '售后中')

  const stockAfter = (await api('GET', '/api/products')).data.list.find(p => p.code === 'Z101').stock
  assert.equal(stockAfter, stockBefore, '退款后库存归回')

  const cMsgs = await api('GET', '/api/messages', null, ct)
  assert.ok(cMsgs.data.list.some(m => m.title === '退款已受理'))
})

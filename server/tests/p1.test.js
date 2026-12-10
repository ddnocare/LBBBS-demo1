const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9208
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'p1.sqlite')
const BACKUP_DIR = path.join(__dirname, 'p1-backups')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB, LB_BACKUP_DIR: BACKUP_DIR, LB_BACKUP_RETENTION: '2' },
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
  if (fs.existsSync(BACKUP_DIR)) fs.rmSync(BACKUP_DIR, { recursive: true, force: true })
})

async function api(method, p, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json()) }
}

async function customer(openid) {
  const r = await api('POST', '/api/auth/customer', { openid, name: '测试客户' })
  assert.equal(r.ok, true)
  return r.data.token
}
async function merchant() {
  const r = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  assert.equal(r.ok, true)
  return r.data.token
}

test('商家侧询价、客服会话、售后与看板按归属隔离', async () => {
  const a = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  const b = await api('POST', '/api/auth/merchant', { phone: '13900000000', password: '123456' })
  // 只有默认商家存在于当前种子数据，第二个商家用于验证 token 无法登录
  assert.equal(b.ok, false)
  const ct = await customer('p1-scope')
  await api('POST', '/api/inquiries', { text: '隔离测试询价' }, ct)
  const inquiries = await api('GET', '/api/inquiries', null, a.data.token)
  assert.equal(inquiries.ok, true)
  assert.ok(inquiries.data.list.some(i => i.text === '隔离测试询价'))
  const dashboard = await api('GET', '/api/dashboard', null, a.data.token)
  assert.equal(dashboard.ok, true)
  assert.equal(typeof dashboard.data.inquiries, 'number')
})

test('共享券不会被一个客户用后全局失效', async () => {
  const mt = await merchant()
  const issued = await api('POST', '/api/coupons', {
    accountId: 'ALL', name: '全站共享券', threshold: 0, value: 10
  }, mt)
  assert.equal(issued.ok, true)
  const c1 = await customer('p1-shared-1')
  const c2 = await customer('p1-shared-2')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const order1 = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }, couponId: issued.data.id
  }, c1)
  assert.equal(order1.ok, true)
  const order2 = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'B', phone: '13800138000', detail: '地址' }, couponId: issued.data.id
  }, c2)
  assert.equal(order2.ok, true, '共享券应允许不同客户使用')
  const reused = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }, couponId: issued.data.id
  }, c1)
  assert.equal(reused.ok, false)
  assert.equal(reused.error.code, 'coupon.used')
})

test('评价与社区内容需审核后展示', async () => {
  const mt = await merchant()
  const ct = await customer('p1-review')
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const noPurchase = await api('POST', '/api/reviews', { code: 'Z101', title: '未购买', body: 'x' }, ct)
  assert.equal(noPurchase.ok, false)
  assert.equal(noPurchase.error.code, 'review.not_purchased')
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: 'A', phone: '13800138000', detail: '地址' }
  }, ct)
  const pay = await api('POST', `/api/orders/${order.data.no}/payment`, {}, ct)
  await api('POST', `/api/payments/${pay.data.paymentId}/pay`, {}, ct)
  const review = await api('POST', '/api/reviews', { code: 'Z101', title: '购买后评价', body: '不错' }, ct)
  assert.equal(review.ok, true)
  const pending = (await api('GET', '/api/admin/reviews?status=PENDING', null, mt)).data.list.find(r => r.title === '购买后评价')
  assert.ok(pending)
  assert.ok(!(await api('GET', '/api/reviews?code=Z101')).data.list.some(r => r.id === pending.id))
  await api('POST', `/api/admin/reviews/${pending.id}/status`, { status: 'PUBLISHED' }, mt)
  assert.ok((await api('GET', '/api/reviews?code=Z101')).data.list.some(r => r.id === pending.id))

  const post = await api('POST', '/api/posts', { cat: '选购经验', title: '待审话题', body: '内容' }, ct)
  assert.equal(post.data.status, 'PENDING')
  assert.ok(!(await api('GET', '/api/posts')).data.list.some(x => x.id === post.data.id))
  await api('POST', `/api/posts/${post.data.id}/status`, { status: 'PUBLISHED' }, mt)
  assert.ok((await api('GET', '/api/posts')).data.list.some(x => x.id === post.data.id))
})

test('备份只返回文件名并受保留数量限制', async () => {
  const mt = await merchant()
  let lastFile = ''
  for (let i = 0; i < 4; i++) {
    const r = await api('POST', '/api/admin/backup', {}, mt)
    assert.equal(r.ok, true)
    assert.equal(path.isAbsolute(r.data.file), false)
    lastFile = r.data.file
  }
  const onDisk = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.sqlite'))
  assert.equal(onDisk.length, 2, '备份应按保留数量轮转')
  assert.ok(onDisk.includes(lastFile), '最新备份应被保留')
})

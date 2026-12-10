const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')

const PORT = 9197
const BASE = `http://127.0.0.1:${PORT}`
const DB = path.join(__dirname, 'logic.sqlite')
let child

before(async () => {
  for (const f of [DB, DB + '-wal', DB + '-shm']) { try { fs.unlinkSync(f) } catch (e) {} }
  child = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(PORT), LB_DB_PATH: DB, LB_RESERVATION_TTL_MS: '100' },
    stdio: 'ignore'
  })
  for (let i = 0; i < 300; i++) {
    try { await fetch(BASE + '/api/products'); break } catch (e) { await new Promise(r => setTimeout(r, 100)) }
  }
  const mt = await merchant()
  const products = (await api('GET', '/api/admin/products', null, mt)).data.list
  for (const p of products) {
    await api('POST', '/api/admin/products', {
      code: p.code, name: p.name, categoryCode: p.category_code, price: p.price, stock: 1000
    }, mt)
  }
})
after(() => { if (child) child.kill() })

async function api(method, p, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined })
  return { status: res.status, ...(await res.json()) }
}
async function customer(openid) {
  const r = await api('POST', '/api/auth/customer', { openid, name: '逻辑测试客户' })
  return r.data.token
}
async function merchant() {
  const r = await api('POST', '/api/auth/merchant', { phone: '13800000000', password: '123456' })
  return r.data.token
}

test('短信验证码由服务端生成并校验，个人资料服务端持久化', async () => {
  const sent = await api('POST', '/api/auth/sms/send', { phone: '13900000001' })
  assert.equal(sent.ok, true)
  assert.match(sent.data.devCode, /^\d{6}$/)
  const bad = await api('POST', '/api/auth/sms/login', { phone: '13900000001', code: '000000' })
  assert.equal(bad.ok, false)
  assert.equal(bad.error.code, 'auth.sms.invalid')
  const login = await api('POST', '/api/auth/sms/login', { phone: '13900000001', code: sent.data.devCode })
  assert.equal(login.ok, true)
  const changed = await api('PATCH', '/api/me', { name: '短信用户' }, login.data.token)
  assert.equal(changed.data.name, '短信用户')
})

test('收藏、足迹、搜索历史、购物车与地址按客户维度持久化', async () => {
  const ct = await customer('logic-personal')
  const fav = await api('POST', '/api/favorites', { code: 'Z101' }, ct)
  assert.ok(fav.data.list.includes('Z101'))
  const dup = await api('POST', '/api/favorites', { code: 'Z101' }, ct)
  assert.equal(dup.error.code, 'favorite.duplicate')
  await api('POST', '/api/footprints', { code: 'Z101' }, ct)
  const foot = await api('GET', '/api/footprints', null, ct)
  assert.ok(foot.data.list.includes('Z101'))
  await api('POST', '/api/search/history', { keyword: '橡木长桌' }, ct)
  const history = await api('GET', '/api/search/history', null, ct)
  assert.deepEqual(history.data.list, ['橡木长桌'])
  await api('POST', '/api/cart', { code: 'C101', qty: 2, color: '原木色' }, ct)
  const cart = await api('GET', '/api/cart', null, ct)
  assert.equal(cart.data.list[0].qty, 2)
  const addr = await api('POST', '/api/addresses', { name: '张三', phone: '13800138000', detail: '上海市演示路 1 号' }, ct)
  assert.equal(addr.data.list[0].def, true)
  const other = await customer('logic-other')
  assert.deepEqual((await api('GET', '/api/favorites', null, other)).data.list, [])
})

test('询价提交后商家可回复，客户可见回复；消息批量已读与清空服务端生效', async () => {
  const ct = await customer('logic-inquiry')
  const mt = await merchant()
  await api('POST', '/api/inquiries', { text: '咨询橡木长桌定制', source: 'product' }, ct)
  const mine = await api('GET', '/api/inquiries/mine', null, ct)
  const id = mine.data.list[0].id
  assert.equal(mine.data.list[0].desc, '待回复')
  const reply = await api('POST', `/api/inquiries/${id}/reply`, { reply: '支持定制，请联系顾问。' }, mt)
  assert.equal(reply.data.status, 'REPLIED')
  const afterReply = await api('GET', '/api/inquiries/mine', null, ct)
  assert.equal(afterReply.data.list[0].desc, '支持定制，请联系顾问。')
  await api('POST', '/api/messages/read-all', {}, ct)
  const unread = await api('GET', '/api/messages/unread-count', null, ct)
  assert.equal(unread.data.count, 0)
  await api('DELETE', '/api/messages', null, ct)
  assert.equal((await api('GET', '/api/messages', null, ct)).data.list.length, 0)
})

test('客服会话持久化，客户发送后商家回复，客户在会话中可见', async () => {
  const ct = await customer('logic-chat')
  const mt = await merchant()
  const sent = await api('POST', '/api/chat/messages', { content: '这款桌子是什么木材？' }, ct)
  assert.ok(sent.data.list.length >= 2)
  const sessions = await api('GET', '/api/chat/sessions', null, mt)
  const session = sessions.data.list.find(s => s.customer_id === sent.data.list[0].sender_id || s.id === sent.data.sessionId)
  assert.ok(session)
  await api('POST', `/api/chat/sessions/${sent.data.sessionId}/reply`, { content: '白橡木，支持定制。' }, mt)
  const detail = await api('GET', `/api/chat/sessions/${sent.data.sessionId}/messages`, null, ct)
  assert.ok(detail.data.list.some(m => m.content === '白橡木，支持定制。'))
  await api('POST', '/api/chat/rate', { rating: 5 }, ct)
  const rated = await api('GET', '/api/chat/messages', null, ct)
  assert.equal(rated.data.rating, 5)
})

test('优惠券与积分由服务端结算，积分在订单完成后才发放', async () => {
  const ct = await customer('logic-points')
  const mt = await merchant()
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const w0 = await api('GET', '/api/wallet', null, ct)
  const coupon = w0.data.coupons.find(c => c.code === 'WELCOME3000')
  assert.ok(coupon)
  const first = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: '测试', phone: '13800138000', detail: '地址' },
    couponId: coupon.id, couponValue: 99999, usePoints: true, points: 999999
  }, ct)
  assert.equal(first.data.total, 3080, '客户端伪造优惠金额应被忽略')
  assert.equal(first.data.couponDiscount, 200)
  const beforeDone = await api('GET', '/api/wallet', null, ct)
  assert.equal(beforeDone.data.balance, 0, '未确认收货前不发放积分')
  await api('POST', `/api/payments/${first.data.paymentId}/pay`, {}, ct)
  await api('POST', `/api/orders/${first.data.no}/advance`, { to: '待收货' }, mt)
  await api('POST', `/api/orders/${first.data.no}/advance`, { to: '已完成' }, ct)
  const afterDone = await api('GET', '/api/wallet', null, ct)
  assert.equal(afterDone.data.balance, 308)
  assert.equal(afterDone.data.coupons.find(c => c.id === String(coupon.id)).status, 'USED')
  const second = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: '测试', phone: '13800138000', detail: '地址' },
    usePoints: true
  }, ct)
  assert.equal(second.data.pointsUsed, 300)
  assert.equal(second.data.pointsDiscount, 30)
  assert.equal(second.data.total, 3250)
})

test('分类与商品可由商家维护，客户端按服务端分类读取', async () => {
  const mt = await merchant()
  const created = await api('POST', '/api/categories', { code: 'light', name: '灯具类', sort: 9 }, mt)
  assert.equal(created.data.code, 'light')
  const catList = await api('GET', '/api/categories')
  assert.ok(catList.data.list.some(c => c.code === 'light'))
  const saved = await api('POST', '/api/admin/products', {
    code: 'L001', name: '落地灯', categoryCode: 'light', price: 999, stock: 5, img: '/assets/table-oak.jpg'
  }, mt)
  assert.equal(saved.data.category_code, 'light')
  const publicList = await api('GET', '/api/products?category=light')
  assert.ok(publicList.data.list.some(p => p.code === 'L001'))
  await api('POST', '/api/admin/products/L001/status', { active: false }, mt)
  assert.equal((await api('GET', '/api/products?category=light')).data.list.length, 0)
  assert.ok((await api('GET', '/api/admin/products', null, mt)).data.list.some(p => p.code === 'L001'))
})

test('商品部分字段编辑不会清空隐藏字段或误恢复上架', async () => {
  const mt = await merchant()
  const before = (await api('GET', '/api/admin/products', null, mt)).data.list.find(p => p.code === 'Z101')
  await api('POST', '/api/admin/products/Z101/status', { active: false }, mt)
  const updated = await api('POST', '/api/admin/products', {
    code: 'Z101', name: '橡木长桌（编辑）', categoryCode: before.category_code, price: before.price, stock: before.stock
  }, mt)
  assert.equal(updated.data.chip, before.chip)
  assert.equal(updated.data.tag, before.tag)
  assert.equal(updated.data.detail, before.detail)
  assert.equal(updated.data.images, before.images)
  assert.equal(Number(updated.data.sales), Number(before.sales))
  assert.equal(updated.data.rating, before.rating)
  assert.equal(updated.data.active, 0)
  await api('POST', '/api/admin/products/Z101/status', { active: true }, mt)
})

test('评价审核与售后工单走服务端，优惠券可后台发放', async () => {
  const ct = await customer('logic-ops')
  const mt = await merchant()

  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: '测试', phone: '13800138000', detail: '地址' }
  }, ct)
  const pay = await api('POST', `/api/orders/${order.data.no}/payment`, {}, ct)
  await api('POST', `/api/payments/${pay.data.paymentId}/pay`, {}, ct)

  const rejected = await api('POST', '/api/reviews', { code: 'NOT_PURCHASED', title: '未购买', body: '不应允许' }, ct)
  assert.equal(rejected.ok, false)
  assert.equal(rejected.error.code, 'review.not_purchased')
  const review = await api('POST', '/api/reviews', { code: 'Z101', title: '好用', body: '体验不错' }, ct)
  assert.equal(review.ok, true)
  const pendingId = (await api('GET', '/api/admin/reviews?status=PENDING', null, mt)).data.list.find(r => r.code === 'Z101').id
  assert.ok(!(await api('GET', '/api/reviews?code=Z101')).data.list.some(r => r.id === pendingId))
  await api('POST', `/api/admin/reviews/${pendingId}/status`, { status: 'HIDDEN' }, mt)
  assert.ok(!(await api('GET', '/api/reviews?code=Z101')).data.list.some(r => r.id === pendingId))

  await api('POST', `/api/orders/${order.data.no}/aftersale`, {}, ct)
  const after = await api('GET', '/api/aftersales?scope=mine', null, ct)
  assert.equal(after.data.list.length, 1)
  await api('POST', `/api/aftersales/${after.data.list[0].id}`, { status: 'PROCESSING', reply: '已收到' }, mt)
  assert.equal((await api('GET', '/api/aftersales', null, mt)).data.list[0].reply, '已收到')

  await api('POST', '/api/coupons', { accountId: 'ALL', name: '全站减50', threshold: 100, value: 50 }, mt)
  assert.ok((await api('GET', '/api/wallet', null, ct)).data.coupons.some(c => c.name === '全站减50'))
})

test('社区话题发布、点赞、回复与审核走服务端，内容可后台维护', async () => {
  const ct = await customer('logic-post')
  const mt = await merchant()
  const created = await api('POST', '/api/posts', { cat: '选购经验', title: '服务端话题', body: '逻辑测试内容' }, ct)
  assert.equal(created.data.status, 'PENDING')
  assert.ok(!(await api('GET', '/api/posts')).data.list.some(p => p.id === created.data.id))
  const approved = await api('POST', `/api/posts/${created.data.id}/status`, { status: 'PUBLISHED' }, mt)
  assert.equal(approved.data.status, 'PUBLISHED')
  const liked = await api('POST', `/api/posts/${created.data.id}/like`, {}, ct)
  assert.equal(liked.data.likes, 1)
  const duplicate = await api('POST', `/api/posts/${created.data.id}/like`, {}, ct)
  assert.equal(duplicate.error.code, 'post.like.duplicate')
  const commented = await api('POST', `/api/posts/${created.data.id}/comments`, { body: '服务端回复' }, ct)
  assert.equal(commented.data.comments.length, 1)
  const hidden = await api('POST', `/api/posts/${created.data.id}/status`, { status: 'HIDDEN' }, mt)
  assert.equal(hidden.data.status, 'HIDDEN')
  const saved = await api('POST', '/api/content/notice', { key: 'logic-notice', title: '逻辑测试公告', body: '公告内容' }, mt)
  assert.equal(saved.data.title, '逻辑测试公告')
  const notices = await api('GET', '/api/content/notice')
  assert.ok(notices.data.list.some(n => n.item_key === 'logic-notice'))
})

test('积分规则可由商家配置并影响新订单结算', async () => {
  const ct = await customer('logic-points-rule')
  const mt = await merchant()
  const previous = (await api('GET', '/api/admin/points-rules', null, mt)).data.rules
  try {
    const saved = await api('POST', '/api/admin/points-rules', { earnDivisor: 20, useDivisor: 5, step: 50 }, mt)
    assert.deepEqual(saved.data.rules, { earnDivisor: 20, useDivisor: 5, step: 50 })
    const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
    const order = await api('POST', '/api/orders', {
      items: [{ p, qty: 1 }], address: { name: '测试', phone: '13800138000', detail: '地址' }
    }, ct)
    assert.equal(order.data.pointsEarned, Math.floor(order.data.total / 20))
  } finally {
    await api('POST', '/api/admin/points-rules', previous, mt)
  }
})

test('钱包下发积分规则，优惠券可由商家作废', async () => {
  const ct = await customer('logic-coupon-status')
  const mt = await merchant()
  const wallet = await api('GET', '/api/wallet', null, ct)
  assert.deepEqual(wallet.data.rules, { earnDivisor: 10, useDivisor: 10, step: 100 })
  const issued = await api('POST', '/api/coupons', { accountId: 'ALL', name: '作废测试券', threshold: 1, value: 1 }, mt)
  const canceled = await api('POST', `/api/admin/coupons/${issued.data.id}/status`, { status: 'CANCELED' }, mt)
  assert.equal(canceled.data.status, 'CANCELED')
  const after = await api('GET', '/api/wallet', null, ct)
  assert.ok(!after.data.coupons.some(c => c.id === String(issued.data.id)))
  const reused = await api('POST', `/api/admin/coupons/${issued.data.id}/status`, { status: 'UNUSED' }, mt)
  assert.equal(reused.ok, false)
  assert.equal(reused.error.code, 'coupon.invalid')
})

test('审核结果通知作者，优惠券可编辑，消息可批量已读与清空', async () => {
  const ct = await customer('logic-audit-notify')
  const mt = await merchant()
  const post = await api('POST', '/api/posts', { cat: '选购经验', title: '待审核话题', body: '审核通知测试' }, ct)
  const p = (await api('GET', '/api/products')).data.list.find(x => x.code === 'Z101')
  const order = await api('POST', '/api/orders', {
    items: [{ p, qty: 1 }], address: { name: '测试', phone: '13800138000', detail: '地址' }
  }, ct)
  const pay = await api('POST', `/api/orders/${order.data.no}/payment`, {}, ct)
  await api('POST', `/api/payments/${pay.data.paymentId}/pay`, {}, ct)
  await api('POST', '/api/reviews', { code: 'Z101', title: '待审核评价', body: '审核通知测试' }, ct)
  const pending = (await api('GET', '/api/admin/reviews?status=PENDING', null, mt)).data.list.find(r => r.title === '待审核评价')
  await api('POST', `/api/posts/${post.data.id}/status`, { status: 'HIDDEN' }, mt)
  await api('POST', `/api/admin/reviews/${pending.id}/status`, { status: 'HIDDEN' }, mt)
  const messages = await api('GET', '/api/messages', null, ct)
  assert.ok(messages.data.list.some(m => m.title === '话题审核结果'))
  assert.ok(messages.data.list.some(m => m.title === '评价审核结果'))

  const issued = await api('POST', '/api/coupons', { accountId: 'ALL', name: '原始券', threshold: 100, value: 10 }, mt)
  const edited = await api('POST', `/api/admin/coupons/${issued.data.id}`, {
    name: '编辑后券', threshold: 200, value: 30, expiresAt: ''
  }, mt)
  assert.equal(edited.data.name, '编辑后券')
  assert.equal(edited.data.threshold, 200)
  assert.equal(edited.data.value, 30)
  assert.equal(edited.data.expires_at, null)

  await api('POST', '/api/messages/read-all', {}, ct)
  assert.ok((await api('GET', '/api/messages', null, ct)).data.list.every(m => m.read))
  await api('DELETE', '/api/messages', null, ct)
  assert.equal((await api('GET', '/api/messages', null, ct)).data.list.length, 0)
})

test('看板支持时间范围与趋势数据', async () => {
  const mt = await merchant()
  const week = await api('GET', '/api/dashboard?range=7d', null, mt)
  assert.equal(week.data.range, '7d')
  assert.ok(Array.isArray(week.data.trend))
  assert.ok(week.data.generatedAt)
  const all = await api('GET', '/api/dashboard?range=all', null, mt)
  assert.equal(all.data.range, 'all')
  assert.ok(all.data.orders >= week.data.orders)
})

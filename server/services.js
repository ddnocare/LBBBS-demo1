const crypto = require('node:crypto')
const C = require('../shared/contracts.js')
const D = require('./db.js')
const L = require('./logic.js')
const { verifyPassword } = require('./password.js')
const config = require('./config.js')
const Redis = require('./redis.js')

const { ROLE, ORDER_STATUS } = C
const now = () => new Date().toISOString()
const sessionKey = token => 'session:' + token

function audit(actor, action, detail) {
  D.run('INSERT INTO audit_logs (actor,action,detail,created_at) VALUES (?,?,?,?)',
    actor, action, detail || '', new Date().toISOString())
}

async function issueToken(account) {
  const token = 'tk_' + crypto.randomBytes(24).toString('hex')
  const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString()
  D.run('INSERT INTO sessions (token,account_id,role,merchant_id,expires_at,revoked) VALUES (?,?,?,?,?,0)',
    token, account.id, account.role, account.merchant_id || null, expiresAt)
  await Redis.set(sessionKey(token), JSON.stringify({
    id: account.id, role: account.role, merchantId: account.merchant_id || null,
    name: account.name, expiresAt
  }), config.sessionTtlMs)
  return token
}

async function auth(token) {
  if (!token) throw C.error('auth.token.expired')
  //  revoked 状态以 DB 为准，避免 Redis 删除失败导致已登出 token 继续有效
  const sessionRow = D.get('SELECT * FROM sessions WHERE token=?', token)
  if (!sessionRow || sessionRow.revoked) throw C.error('auth.token.revoked')
  if (new Date(sessionRow.expires_at).getTime() < Date.now()) throw C.error('auth.token.expired')
  const cached = await Redis.get(sessionKey(token))
  let result = null
  if (cached) {
    try {
      const c = JSON.parse(cached)
      if (new Date(c.expiresAt).getTime() >= Date.now()) {
        result = { id: c.id, role: c.role, merchantId: c.merchantId, name: c.name, token }
      }
    } catch (e) { result = null }
  }
  if (!result) {
    const s = D.get('SELECT * FROM sessions WHERE token=?', token)
    if (!s || s.revoked) throw C.error('auth.token.revoked')
    if (new Date(s.expires_at).getTime() < Date.now()) throw C.error('auth.token.expired')
    const account = D.get('SELECT * FROM accounts WHERE id=?', s.account_id)
    if (!account) throw C.error('auth.token.revoked')
    result = { id: account.id, role: s.role, merchantId: s.merchant_id, name: account.name, token }
    await Redis.set(sessionKey(token), JSON.stringify({ ...result, expiresAt: s.expires_at }), config.sessionTtlMs)
  }
  return result
}

async function revoke(ctx) {
  if (ctx && ctx.token) {
    D.run('UPDATE sessions SET revoked=1 WHERE token=?', ctx.token)
    await Redis.del(sessionKey(ctx.token))
  }
  return { ok: true }
}

function assertRole(ctx, required) {
  if (ctx.role !== required && ctx.role !== ROLE.ADMIN) throw C.error('auth.deny.role')
}

function assertDataScope(ctx, order) {
  if (ctx.role === ROLE.CUSTOMER && order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (ctx.role === ROLE.MERCHANT && order.merchant_id !== ctx.merchantId) throw C.error('auth.deny.data_scope')
}

function listProducts(filter) {
  const o = filter || {}
  let rows = D.all('SELECT * FROM products WHERE active=1')
  if (o.category || o.type) rows = rows.filter(r => r.category_code === (o.category || o.type))
  if (o.material && o.material !== '全部材质') rows = rows.filter(r => r.material === o.material)
  if (o.chip) rows = rows.filter(r => r.chip === o.chip)
  if (o.price === 'low') rows = rows.filter(r => r.price < 2000)
  if (o.price === 'mid') rows = rows.filter(r => r.price >= 2000 && r.price < 5000)
  if (o.price === 'high') rows = rows.filter(r => r.price >= 5000)
  if (o.keyword) rows = rows.filter(r => (r.code + r.name + r.material + r.tag).includes(o.keyword))
  if (o.sort === 'up') rows.sort((a, b) => a.price - b.price)
  if (o.sort === 'down') rows.sort((a, b) => b.price - a.price)
  if (o.sort === 'sales') rows.sort((a, b) => b.sales - a.sales)
  return rows
}

function listFilters(category) {
  const rows = D.all('SELECT chip,material,category_code FROM products WHERE active=1')
  const scoped = category ? rows.filter(r => r.category_code === category) : rows
  return {
    chips: [...new Set(scoped.map(r => r.chip).filter(Boolean))],
    materials: ['全部材质', ...new Set(scoped.map(r => r.material).filter(Boolean))]
  }
}

function DATA_PRODUCTS(type) { return require('../data/data.js').PRODUCTS[type] || {} }

function getProduct(code) { return D.get('SELECT * FROM products WHERE code=? AND active=1', code) || null }

function saveMessage(msg) {
  D.run(`INSERT INTO messages (recipient_role,recipient_id,title,body,link,read,created_at)
    VALUES (?,?,?,?,?,0,?)`, msg.recipientRole, String(msg.recipientId), msg.title, msg.body,
    msg.link, new Date().toISOString())
}

function listMessages(ctx) {
  const recipientId = ctx.role === ROLE.MERCHANT ? ctx.merchantId : String(ctx.id)
  return D.all(`SELECT * FROM messages WHERE recipient_role=? AND recipient_id=? AND deleted_at IS NULL ORDER BY id DESC`,
    ctx.role, recipientId).map(m => ({ ...m, read: !!m.read }))
}

function readMessage(ctx, id) {
  const recipientId = ctx.role === ROLE.MERCHANT ? ctx.merchantId : String(ctx.id)
  const r = D.run('UPDATE messages SET read=1 WHERE id=? AND recipient_role=? AND recipient_id=? AND deleted_at IS NULL',
    id, ctx.role, recipientId)
  if (!r.changes) throw C.error('message.not_found')
}

function submitOrder(ctx, input) {
  assertRole(ctx, ROLE.CUSTOMER)
  D.releaseExpiredReservations()
  const items = (input.items || []).map(C.normalizeOrderItem)
  if (!items.length) throw C.error('order.reject.empty')
  // 价格、名称、图片一律以服务端商品表为准，客户端传入仅作为商品编码与数量的载体
  for (const it of items) {
    const p = D.get('SELECT code,name,price,img,active FROM products WHERE code=?', it.code)
    if (!p || !p.active) throw C.error('order.reject.stock')
    it.name = p.name
    it.price = p.price
    it.img = p.img || it.img
  }
  const address = input.address
  if (!address || !address.name || !address.phone || !address.detail) throw C.error('order.reject.no_address')
  const customerIdValue = String(ctx.id)
  const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0)
  const no = 'LB' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase()
  const customerAccount = D.get('SELECT merchant_id FROM accounts WHERE id=?', ctx.id)
  const merchantId = ctx.merchantId || (customerAccount && customerAccount.merchant_id) || 'M001'
  const saved = D.tx(() => {
    for (const it of items) {
      const p = D.get('SELECT stock,reserved FROM products WHERE code=? AND active=1', it.code)
      if (!p || p.stock - Number(p.reserved || 0) < it.qty) throw C.error('order.reject.stock')
    }
    const benefits = L.settleBenefits(customerIdValue, subtotal, input.couponId, !!input.usePoints)
    const discount = Math.round((benefits.couponDiscount + benefits.pointsDiscount) * 100) / 100
    const totals = { subtotal, discount, total: Math.max(0, Math.round((subtotal - discount) * 100) / 100) }
    D.run(`INSERT INTO orders
      (no,customer_id,merchant_id,subtotal,discount,total,status,address,pay,remark,coupon,
       coupon_id,coupon_discount,points_used,points_discount,points_earned,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, no, customerIdValue, merchantId, totals.subtotal, totals.discount,
      totals.total, ORDER_STATUS.UNPAID, JSON.stringify(address), input.pay || 'wechat',
      input.remark || '', benefits.couponName, benefits.couponId, benefits.couponDiscount,
      benefits.pointsUsed, benefits.pointsDiscount, benefits.pointsEarned, new Date().toISOString())
    const ins = D.db.prepare('INSERT INTO order_items (order_no,code,name,qty,color,price,img) VALUES (?,?,?,?,?,?,?)')
    items.forEach(it => ins.run(no, it.code, it.name, it.qty, it.color, it.price, it.img || ''))
    const expiresAt = new Date(Date.now() + config.reservationTtlMs).toISOString()
    const reserve = D.db.prepare('INSERT INTO stock_reservations (order_no,code,qty,expires_at) VALUES (?,?,?,?)')
    items.forEach(it => {
      D.run('UPDATE products SET reserved=reserved+? WHERE code=?', it.qty, it.code)
      reserve.run(no, it.code, it.qty, expiresAt)
    })
    L.applyBenefits(customerIdValue, no, benefits)
    const payment = require('./payments.js').createPayment(ctx, no)
    saveMessage(C.buildMessage('订单待支付', `订单 ${no} 已生成，请尽快完成支付。`, 'orders', ROLE.CUSTOMER, customerIdValue))
    audit(customerIdValue, 'order.submit', no)
    const result = getOrder(ctx, no)
    result.paymentId = payment.paymentId
    result.couponDiscount = benefits.couponDiscount
    result.pointsUsed = benefits.pointsUsed
    result.pointsDiscount = benefits.pointsDiscount
    result.pointsEarned = benefits.pointsEarned
    return result
  })
  return saved
}

function maskPhone(phone) { return String(phone || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2') }

function serializeOrder(row, payments, itemsByOrder) {
  if (!row) return null
  const address = JSON.parse(row.address)
  address.phone = maskPhone(address.phone)
  const pay = payments ? payments[row.no] : D.get('SELECT payment_id,status FROM payments WHERE order_no=? ORDER BY created_at DESC LIMIT 1', row.no)
  const items = itemsByOrder ? (itemsByOrder[row.no] || []) : D.all('SELECT * FROM order_items WHERE order_no=?', row.no)
  return { ...row, address, paymentId: pay ? pay.payment_id : null, paymentStatus: pay ? pay.status : null, items }
}

function getOrder(ctx, no) {
  const row = D.get('SELECT * FROM orders WHERE no=?', no)
  if (!row) throw C.error('auth.deny.data_scope')
  assertDataScope(ctx, row)
  return serializeOrder(row)
}

function listOrders(ctx, filter) {
  const o = filter || {}
  let sql = 'SELECT * FROM orders WHERE 1=1'
  const args = []
  if (ctx.role === ROLE.CUSTOMER) { sql += ' AND customer_id=?'; args.push(String(ctx.id)) }
  if (ctx.role === ROLE.MERCHANT) { sql += ' AND merchant_id=?'; args.push(ctx.merchantId) }
  if (o.status) { sql += ' AND status=?'; args.push(o.status) }
  sql += ' ORDER BY created_at DESC'
  const rows = D.all(sql, ...args)
  const page = Math.max(1, Number(o.page) || 1)
  const pageSize = Math.min(100, Number(o.pageSize) || 20)
  const paged = rows.slice((page - 1) * pageSize, page * pageSize)
  const nos = paged.map(r => r.no)
  const payments = {}
  const itemsByOrder = {}
  if (nos.length) {
    const placeholders = nos.map(() => '?').join(',')
    D.all(`SELECT payment_id,status,order_no FROM payments WHERE order_no IN (${placeholders}) ORDER BY created_at DESC`, ...nos)
      .forEach(p => { if (!payments[p.order_no]) payments[p.order_no] = p })
    D.all(`SELECT * FROM order_items WHERE order_no IN (${placeholders})`, ...nos)
      .forEach(it => { (itemsByOrder[it.order_no] = itemsByOrder[it.order_no] || []).push(it) })
  }
  return { list: paged.map(r => serializeOrder(r, payments, itemsByOrder)),
    total: rows.length, page, pageSize }
}

function advanceOrder(ctx, no, to) {
  const row = D.get('SELECT * FROM orders WHERE no=?', no)
  if (!row) throw C.error('auth.deny.data_scope')
  assertDataScope(ctx, row)
  if (to !== C.nextStatus(row.status)) throw C.error('order.reject.transition')
  const target = to || C.nextStatus(row.status)
  // 权限：发货与售后完成只允许商家/管理员；客户只能确认收货
  if (target === ORDER_STATUS.SHIPPED && ctx.role === ROLE.CUSTOMER) throw C.error('auth.deny.role')
  if (row.status === ORDER_STATUS.AFTER_SALE && ctx.role === ROLE.CUSTOMER) throw C.error('auth.deny.role')
  const claim = D.run('UPDATE orders SET status=? WHERE no=? AND status=?', target, no, row.status)
  if (!claim.changes) throw C.error('order.reject.transition')
  if (target === ORDER_STATUS.DONE) L.awardOrderPoints(no)
  const title = target === ORDER_STATUS.SHIPPED ? '订单已发货' : target === ORDER_STATUS.DONE ? '订单已完成' : `订单${target}`
  saveMessage(C.buildMessage(title, `订单 ${no} 状态已更新为「${target}」。`, 'orders', ROLE.CUSTOMER, row.customer_id))
  if (target === ORDER_STATUS.DONE && ctx.role === ROLE.CUSTOMER) {
    saveMessage(C.buildMessage('订单已完成', `订单 ${no} 已确认收货。`, 'merchant', ROLE.MERCHANT, row.merchant_id))
  }
  audit(ctx.name, 'order.status', `${no}: ${row.status}->${target}`)
  return getOrder(ctx, no)
}

function applyAfterSale(ctx, no) {
  const row = D.get('SELECT * FROM orders WHERE no=?', no)
  if (!row) throw C.error('auth.deny.data_scope')
  assertDataScope(ctx, row)
  assertRole(ctx, ROLE.CUSTOMER)
  if (!C.canAfterSale(row.status)) throw C.error('aftersale.duplicate')
  const claim = D.run('UPDATE orders SET status=? WHERE no=? AND status=?', ORDER_STATUS.AFTER_SALE, no, row.status)
  if (!claim.changes) throw C.error('aftersale.duplicate')
  const nowAt = new Date().toISOString()
  D.run('INSERT INTO inquiries (customer_id,text,source,handled,created_at) VALUES (?,?,?,0,?)',
    row.customer_id, `售后申请：${no}`, 'aftersale', nowAt)
  D.run(`INSERT INTO after_sales (order_no,customer_id,merchant_id,reason,status,created_at,updated_at)
    VALUES (?,?,?,'客户申请售后','PENDING',?,?)`, no, row.customer_id, row.merchant_id, nowAt, nowAt)
  saveMessage(C.buildMessage('售后申请已提交', `订单 ${no} 的售后申请已收到。`, 'orders', ROLE.CUSTOMER, row.customer_id))
  saveMessage(C.buildMessage('售后待处理', `订单 ${no} 有新的售后申请。`, 'merchant', ROLE.MERCHANT, row.merchant_id))
  audit(ctx.name, 'order.aftersale', no)
  return getOrder(ctx, no)
}

function listInquiries(ctx) {
  assertRole(ctx, ROLE.MERCHANT)
  return D.all('SELECT * FROM inquiries WHERE merchant_id=? ORDER BY id DESC', ctx.merchantId)
    .map(i => ({ ...i, status: i.status || (i.handled ? 'REPLIED' : 'OPEN') }))
}

function addInquiry(ctx, input) {
  return L.createInquiry(ctx, typeof input === 'string' ? { text: input } : (input || {}))
}

function updateProduct(ctx, code, patch) {
  assertRole(ctx, ROLE.MERCHANT)
  const fields = []
  const args = []
  if (patch.price !== undefined) { fields.push('price=?'); args.push(Number(patch.price)) }
  if (patch.stock !== undefined) { fields.push('stock=?', 'reserved=?'); args.push(Number(patch.stock), 0) }
  if (patch.active !== undefined) { fields.push('active=?'); args.push(patch.active ? 1 : 0) }
  if (!fields.length) return getProduct(code)
  args.push(code)
  D.run(`UPDATE products SET ${fields.join(',')} WHERE code=?`, ...args)
  if (patch.stock !== undefined) D.run('UPDATE stock_reservations SET released=1 WHERE code=? AND released=0', code)
  audit(ctx.name, 'product.update', `${code} ${JSON.stringify(patch)}`)
  return getProduct(code)
}

function dashboard(ctx, options) {
  assertRole(ctx, ROLE.MERCHANT)
  const range = ['7d', '30d', '90d', 'all'].indexOf((options && options.range) || '') >= 0
    ? (options && options.range) : '30d'
  const days = { '7d': 7, '30d': 30, '90d': 90 }[range]
  const merchantId = ctx.merchantId
  const args = [merchantId]
  let where = ' WHERE merchant_id=?'
  if (days) {
    where += ' AND created_at >= ?'
    args.push(new Date(Date.now() - days * 24 * 3600 * 1000).toISOString())
  }
  const statusCount = {}
  D.all(`SELECT status, COUNT(*) AS n FROM orders${where} GROUP BY status`, ...args)
    .forEach(r => { statusCount[r.status] = r.n })
  const trend = D.all(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS orders, SUM(total) AS amount
    FROM orders${where} GROUP BY day ORDER BY day`, ...args)
  return {
    orders: Object.values(statusCount).reduce((a, b) => a + b, 0),
    pending: statusCount[ORDER_STATUS.PENDING] || 0,
    inTransit: statusCount[ORDER_STATUS.SHIPPED] || 0,
    done: statusCount[ORDER_STATUS.DONE] || 0,
    afterSale: statusCount[ORDER_STATUS.AFTER_SALE] || 0,
    inquiries: D.get("SELECT COUNT(*) AS n FROM inquiries WHERE status='OPEN' AND merchant_id=?", merchantId).n,
    chat: D.get("SELECT COUNT(*) AS n FROM chat_sessions WHERE status='OPEN' AND merchant_id=?", merchantId).n,
    posts: D.get("SELECT COUNT(*) AS n FROM posts WHERE status='PUBLISHED'").n,
    products: D.get('SELECT COUNT(*) AS n FROM products WHERE active=1').n,
    range,
    trend,
    generatedAt: now()
  }
}

async function loginMerchant(phone, password) {
  const key = 'rate:merchant-login:' + String(phone || '')
  if (!(await Redis.allow(key, config.loginLimit.max, config.loginLimit.windowMs))) throw C.error('rate.limit')
  const a = D.get("SELECT * FROM accounts WHERE role='merchant' AND phone=?", phone)
  if (!a || !verifyPassword(password, a.password)) throw C.error('auth.oauth.failed')
  await Redis.del(key)
  return { token: await issueToken(a), role: a.role, name: a.name }
}

async function loginCustomer(openid, name) {
  let a = D.get('SELECT * FROM accounts WHERE openid=?', openid)
  if (!a) {
    D.run("INSERT OR IGNORE INTO accounts (kind,openid,name,role,merchant_id,created_at) VALUES ('customer',?,?,'customer','M001',?)",
      openid, name || '萝卜用户', new Date().toISOString())
    a = D.get('SELECT * FROM accounts WHERE openid=?', openid)
  }
  L.ensureCustomerAssets(a.id)
  return { token: await issueToken(a), role: a.role, name: a.name, id: a.id }
}

async function loginCustomerByPhone(phone, code, name) {
  const verified = L.verifySmsCode(phone, code)
  let a = D.get('SELECT * FROM accounts WHERE phone=?', verified)
  if (!a) {
    D.run("INSERT OR IGNORE INTO accounts (kind,phone,name,role,merchant_id,created_at) VALUES ('customer',?,?,'customer','M001',?)",
      verified, name || '萝卜用户', new Date().toISOString())
    a = D.get('SELECT * FROM accounts WHERE phone=?', verified)
  }
  L.ensureCustomerAssets(a.id)
  return { token: await issueToken(a), role: a.role, name: a.name, id: a.id, phone: verified }
}

function updateProfile(ctx, patch) {
  const id = ctx.id
  const name = patch.name !== undefined ? String(patch.name).trim() : undefined
  const phone = patch.phone !== undefined ? String(patch.phone).trim() : undefined
  if (name === '' || (phone !== undefined && !/^1\d{10}$/.test(phone))) throw C.error('validation.invalid')
  if (phone) {
    const other = D.get('SELECT id FROM accounts WHERE phone=? AND id<>?', phone, id)
    if (other) throw C.error('auth.phone.invalid')
  }
  const fields = []
  const args = []
  if (name) { fields.push('name=?'); args.push(name) }
  if (phone) { fields.push('phone=?'); args.push(phone) }
  if (fields.length) {
    D.run(`UPDATE accounts SET ${fields.join(',')} WHERE id=?`, ...args, id)
  }
  const a = D.get('SELECT * FROM accounts WHERE id=?', id)
  return { id: a.id, name: a.name, phone: a.phone || '', role: a.role }
}
module.exports = { init: D.init, auth, revoke, assertRole, assertDataScope, issueToken,
  listProducts, listFilters, getProduct, submitOrder, getOrder, listOrders, advanceOrder, applyAfterSale,
  listMessages, readMessage, listInquiries, addInquiry, updateProduct, dashboard,
  loginMerchant, loginCustomer, loginCustomerByPhone, updateProfile, audit, saveMessage }

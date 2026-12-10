const crypto = require('node:crypto')
const C = require('../shared/contracts.js')
const D = require('./db.js')
const config = require('./config.js')
const Redis = require('./redis.js')

const ROLE = C.ROLE
const now = () => new Date().toISOString()
const round2 = n => Math.round(Number(n) * 100) / 100
const smsHash = (phone, code) => crypto.createHmac('sha256', config.paySecret).update(phone + ':' + code).digest('hex')

function assertRole(ctx, required) {
  if (!ctx || (ctx.role !== required && ctx.role !== ROLE.ADMIN)) throw C.error('auth.deny.role')
}
function customerId(ctx) {
  assertRole(ctx, ROLE.CUSTOMER)
  return String(ctx.id)
}
function recipientId(ctx) {
  return ctx.role === ROLE.MERCHANT ? ctx.merchantId : String(ctx.id)
}
function text(value, code) {
  const v = String(value == null ? '' : value).trim()
  if (!v) throw C.error(code || 'validation.required')
  return v
}
function code(value) { return text(value, 'validation.required') }
function positiveQty(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) throw C.error('order.reject.qty')
  return Math.floor(n)
}
function parseExtra(row) {
  if (!row) return row
  try { return { ...row, extra: row.extra ? JSON.parse(row.extra) : {} } } catch (e) { return { ...row, extra: {} } }
}
function insertMessage(recipientRole, recipientIdValue, title, body, link) {
  D.run(`INSERT INTO messages (recipient_role,recipient_id,title,body,link,read,created_at,kind)
    VALUES (?,?,?,?,?,0,?,'system')`, recipientRole, String(recipientIdValue), title, body, link || 'messages', now())
}

function readAllMessages(ctx) {
  const rid = recipientId(ctx)
  D.run('UPDATE messages SET read=1 WHERE recipient_role=? AND recipient_id=? AND deleted_at IS NULL', ctx.role, rid)
  return { ok: true }
}
function clearMessages(ctx) {
  const rid = recipientId(ctx)
  D.run('UPDATE messages SET deleted_at=? WHERE recipient_role=? AND recipient_id=? AND deleted_at IS NULL', now(), ctx.role, rid)
  return { ok: true }
}
function unreadCount(ctx) {
  const rid = recipientId(ctx)
  return { count: D.get('SELECT COUNT(*) AS n FROM messages WHERE recipient_role=? AND recipient_id=? AND read=0 AND deleted_at IS NULL', ctx.role, rid).n }
}

function listAddresses(ctx) {
  return D.all('SELECT * FROM addresses WHERE account_id=? ORDER BY is_default DESC,id DESC', customerId(ctx))
    .map(a => ({ ...a, def: !!a.is_default }))
}
function saveAddress(ctx, input) {
  const id = customerId(ctx)
  const a = {
    name: text(input.name, 'address.name'),
    phone: text(input.phone, 'address.phone'),
    detail: text(input.detail, 'address.detail')
  }
  if (!/^1\d{10}$/.test(a.phone)) throw C.error('address.phone')
  const rowId = input.id || input.addressId || null
  D.tx(() => {
    const isDefault = input.isDefault !== undefined ? !!input.isDefault : input.def !== undefined ? !!input.def : false
    if (isDefault) D.run('UPDATE addresses SET is_default=0 WHERE account_id=?', id)
    if (rowId) {
      const old = D.get('SELECT * FROM addresses WHERE id=? AND account_id=?', rowId, id)
      if (!old) throw C.error('address.not_found')
      D.run('UPDATE addresses SET name=?,phone=?,detail=?,is_default=? WHERE id=? AND account_id=?',
        a.name, a.phone, a.detail, isDefault ? 1 : 0, rowId, id)
    } else {
      const first = !D.get('SELECT id FROM addresses WHERE account_id=? LIMIT 1', id)
      D.run(`INSERT INTO addresses (account_id,name,phone,detail,is_default,created_at)
        VALUES (?,?,?,?,?,?)`, id, a.name, a.phone, a.detail, (isDefault || first) ? 1 : 0, now())
    }
  })
  return listAddresses(ctx)
}
function removeAddress(ctx, id) {
  const aid = customerId(ctx)
  const r = D.run('DELETE FROM addresses WHERE id=? AND account_id=?', id, aid)
  if (!r.changes) throw C.error('address.not_found')
  return listAddresses(ctx)
}
function setDefaultAddress(ctx, id) {
  const aid = customerId(ctx)
  const old = D.get('SELECT * FROM addresses WHERE id=? AND account_id=?', id, aid)
  if (!old) throw C.error('address.not_found')
  D.tx(() => {
    D.run('UPDATE addresses SET is_default=0 WHERE account_id=?', aid)
    D.run('UPDATE addresses SET is_default=1 WHERE id=?', id)
  })
  return listAddresses(ctx)
}

function listFavorites(ctx) {
  return D.all('SELECT code FROM favorites WHERE account_id=? ORDER BY id DESC', customerId(ctx)).map(r => r.code)
}
function addFavorite(ctx, productCode) {
  const id = customerId(ctx)
  getProductForUser(productCode)
  const r = D.run('INSERT OR IGNORE INTO favorites (account_id,code,created_at) VALUES (?,?,?)', id, productCode, now())
  if (!r.changes) throw C.error('favorite.duplicate')
  return listFavorites(ctx)
}
function removeFavorite(ctx, productCode) {
  const r = D.run('DELETE FROM favorites WHERE account_id=? AND code=?', customerId(ctx), productCode)
  if (!r.changes) throw C.error('favorite.not_found')
  return listFavorites(ctx)
}

function listFootprints(ctx) {
  return D.all('SELECT code FROM footprints WHERE account_id=? ORDER BY viewed_at DESC,id DESC LIMIT 20', customerId(ctx)).map(r => r.code)
}
function addFootprint(ctx, productCode) {
  const id = customerId(ctx)
  getProductForUser(productCode)
  D.run('INSERT INTO footprints (account_id,code,viewed_at) VALUES (?,?,?)', id, productCode, now())
  D.run(`DELETE FROM footprints WHERE account_id=? AND id NOT IN
    (SELECT id FROM footprints WHERE account_id=? ORDER BY viewed_at DESC,id DESC LIMIT 20)`, id, id)
  return listFootprints(ctx)
}
function removeFootprint(ctx, productCode) {
  D.run('DELETE FROM footprints WHERE account_id=? AND code=?', customerId(ctx), productCode)
  return listFootprints(ctx)
}
function clearFootprints(ctx) {
  D.run('DELETE FROM footprints WHERE account_id=?', customerId(ctx))
  return { ok: true }
}

function listSearchHistory(ctx) {
  return D.all('SELECT keyword FROM search_history WHERE account_id=? ORDER BY created_at DESC,id DESC LIMIT 10', customerId(ctx)).map(r => r.keyword)
}
function addSearchHistory(ctx, keyword) {
  const k = text(keyword, 'search.keyword.empty')
  const id = customerId(ctx)
  D.tx(() => {
    D.run('DELETE FROM search_history WHERE account_id=? AND keyword=?', id, k)
    D.run('INSERT INTO search_history (account_id,keyword,created_at) VALUES (?,?,?)', id, k, now())
    D.run(`DELETE FROM search_history WHERE account_id=? AND id NOT IN
      (SELECT id FROM search_history WHERE account_id=? ORDER BY created_at DESC,id DESC LIMIT 10)`, id, id)
  })
  return listSearchHistory(ctx)
}
function clearSearchHistory(ctx) {
  D.run('DELETE FROM search_history WHERE account_id=?', customerId(ctx))
  return { ok: true }
}

function getProductForUser(productCode) {
  const p = D.get('SELECT * FROM products WHERE code=? AND active=1', productCode)
  if (!p) throw C.error('cart.not_found')
  return p
}
function listCart(ctx) {
  const rows = D.all(`SELECT c.code,c.qty,c.color,p.name,p.price,p.img,p.material,p.stock,p.active
    FROM cart_items c LEFT JOIN products p ON p.code=c.code
    WHERE c.account_id=? ORDER BY c.updated_at DESC`, customerId(ctx))
  return { list: rows.map(r => ({ ...r, product: { ...r, code: r.code } })) }
}
function addCartItem(ctx, productCode, qty, color) {
  const id = customerId(ctx)
  const p = getProductForUser(productCode)
  const n = positiveQty(qty === undefined ? 1 : qty)
  if (p.stock < n) throw C.error('cart.reject.stock')
  D.run(`INSERT INTO cart_items (account_id,code,qty,color,created_at,updated_at)
    VALUES (?,?,?,?,?,?)
    ON CONFLICT(account_id,code) DO UPDATE SET qty=qty+excluded.qty,color=excluded.color,updated_at=excluded.updated_at`,
    id, productCode, n, color || p.color || '', now(), now())
  return listCart(ctx)
}
function updateCartItem(ctx, productCode, qty) {
  const id = customerId(ctx)
  const n = Number(qty)
  if (!Number.isFinite(n)) throw C.error('order.reject.qty')
  if (n <= 0) D.run('DELETE FROM cart_items WHERE account_id=? AND code=?', id, productCode)
  else {
    const p = getProductForUser(productCode)
    if (p.stock < n) throw C.error('cart.reject.stock')
    D.run('UPDATE cart_items SET qty=?,updated_at=? WHERE account_id=? AND code=?', Math.floor(n), now(), id, productCode)
  }
  return listCart(ctx)
}
function clearCart(ctx) {
  D.run('DELETE FROM cart_items WHERE account_id=?', customerId(ctx))
  return { ok: true }
}

function ensureCustomerAssets(accountId) {
  const id = String(accountId)
  if (!D.get('SELECT account_id FROM point_accounts WHERE account_id=?', id)) {
    D.run(`INSERT INTO point_accounts (account_id,balance,total_earned,total_spent,version)
      VALUES (?,0,0,0,0)`, id)
  }
  const coupons = [
    ['WELCOME1000', '满1000减80', 1000, 80],
    ['WELCOME3000', '满3000减200', 3000, 200]
  ]
  const expires = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()
  coupons.forEach(c => {
    if (!D.get('SELECT id FROM coupons WHERE account_id=? AND code=?', id, c[0])) {
      D.run(`INSERT INTO coupons (account_id,code,name,threshold,value,status,expires_at,created_at)
        VALUES (?,?,?,?,?,'UNUSED',?,?)`, id, c[0], c[1], c[2], c[3], expires, now())
    }
  })
}
function wallet(ctx) {
  const id = customerId(ctx)
  ensureCustomerAssets(id)
  const acc = D.get('SELECT * FROM point_accounts WHERE account_id=?', id)
  return {
    balance: acc.balance,
    rules: getPointsRules(),
    totalEarned: acc.total_earned,
    totalSpent: acc.total_spent,
    ledger: D.all('SELECT * FROM point_ledger WHERE account_id=? ORDER BY id DESC LIMIT 50', id),
    coupons: D.all("SELECT * FROM coupons WHERE account_id IN (?, 'ALL') AND status!='CANCELED' ORDER BY id DESC", id).map(c => ({
      ...c,
      id: String(c.id),
      usable: c.status === 'UNUSED' && (!c.expires_at || new Date(c.expires_at).getTime() > Date.now())
    }))
  }
}
function getPointsRules() {
  const rows = D.all("SELECT key,value FROM settings WHERE key IN ('points_earn_divisor','points_use_divisor','points_step')")
  const read = (key, fallback) => {
    const row = rows.find(r => r.key === key)
    const value = Number(row ? row.value : fallback)
    return Number.isFinite(value) && value > 0 ? value : fallback
  }
  return {
    earnDivisor: Math.floor(read('points_earn_divisor', 10)),
    useDivisor: Math.floor(read('points_use_divisor', 10)),
    step: Math.floor(read('points_step', 100))
  }
}
function listPointsRules(ctx) {
  assertRole(ctx, ROLE.MERCHANT)
  return getPointsRules()
}
function savePointsRules(ctx, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const rules = {
    earnDivisor: Number(input.earnDivisor),
    useDivisor: Number(input.useDivisor),
    step: Number(input.step)
  }
  if (![rules.earnDivisor, rules.useDivisor, rules.step].every(n => Number.isFinite(n) && n > 0)) throw C.error('validation.required')
  const nowAt = now()
  Object.keys(rules).forEach(key => {
    const name = { earnDivisor: 'points_earn_divisor', useDivisor: 'points_use_divisor', step: 'points_step' }[key]
    D.run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, name, String(Math.floor(rules[key])), nowAt)
  })
  return getPointsRules()
}
function settleBenefits(accountId, subtotal, couponId, usePoints) {
  const id = String(accountId)
  const rules = getPointsRules()
  ensureCustomerAssets(id)
  const result = { couponId: null, couponName: '', couponDiscount: 0, pointsUsed: 0, pointsDiscount: 0, pointsEarned: 0 }
  if (couponId) {
    const coupon = D.get("SELECT * FROM coupons WHERE id=? AND account_id IN (?, 'ALL')", couponId, id)
    if (!coupon) throw C.error('coupon.not_owned')
    if (coupon.status !== 'UNUSED') throw C.error('coupon.used')
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() <= Date.now()) throw C.error('coupon.expired')
    if (Number(subtotal) < Number(coupon.threshold)) throw C.error('coupon.threshold')
    if (coupon.account_id === 'ALL') {
      const reused = D.get('SELECT no FROM orders WHERE customer_id=? AND coupon_id=? LIMIT 1', id, coupon.id)
      if (reused) throw C.error('coupon.used')
      result.couponShared = true
    } else {
      result.couponShared = false
    }
    result.couponId = coupon.id
    result.couponName = coupon.name
    result.couponDiscount = round2(coupon.value)
  }
  if (usePoints) {
    const acc = D.get('SELECT balance FROM point_accounts WHERE account_id=?', id)
    result.pointsUsed = Math.floor((acc.balance || 0) / rules.step) * rules.step
    result.pointsDiscount = round2(Math.min(result.pointsUsed / rules.useDivisor, Math.max(0, subtotal - result.couponDiscount)))
  }
  const payable = Math.max(0, round2(subtotal - result.couponDiscount - result.pointsDiscount))
  result.pointsEarned = Math.floor(payable / rules.earnDivisor)
  return result
}
function applyBenefits(accountId, orderNo, benefits) {
  const id = String(accountId)
  if (benefits.couponId) {
    if (benefits.couponShared) {
      // 共享券保持 UNUSED；复用校验已在事务内的 settleBenefits 完成
      D.run("UPDATE coupons SET used_order_no=? WHERE id=? AND account_id='ALL'", orderNo, benefits.couponId)
    } else {
      const r = D.run("UPDATE coupons SET status='USED',used_order_no=? WHERE id=? AND account_id=? AND status='UNUSED'", orderNo, benefits.couponId, id)
      if (!r.changes) throw C.error('coupon.used')
    }
  }
  if (benefits.pointsUsed > 0) {
    const r = D.run('UPDATE point_accounts SET balance=balance-?,total_spent=total_spent+?,version=version+1 WHERE account_id=? AND balance>=?',
      benefits.pointsUsed, benefits.pointsUsed, id, benefits.pointsUsed)
    if (!r.changes) throw C.error('points.insufficient')
    D.run(`INSERT INTO point_ledger (account_id,delta,reason,biz_no,created_at)
      VALUES (?,?,'订单积分抵扣',?,?)`, id, -benefits.pointsUsed, orderNo, now())
  }
}

function awardOrderPoints(orderNo) {
  const order = D.get('SELECT * FROM orders WHERE no=?', orderNo)
  const paid = D.get('SELECT payment_id FROM payments WHERE order_no=? AND status=? LIMIT 1', orderNo, C.PAY_STATUS.PAID)
  if (!order || !paid || order.points_awarded || !order.points_earned) return { awarded: 0 }
  D.tx(() => {
    const claimed = D.get('SELECT points_awarded FROM orders WHERE no=?', orderNo)
    if (claimed.points_awarded) return
    D.run('UPDATE orders SET points_awarded=1 WHERE no=?', orderNo)
    D.run('UPDATE point_accounts SET balance=balance+?,total_earned=total_earned+?,version=version+1 WHERE account_id=?',
      order.points_earned, order.points_earned, order.customer_id)
    D.run(`INSERT INTO point_ledger (account_id,delta,reason,biz_no,created_at)
      VALUES (?,?,'订单完成奖励',?,?)`, order.customer_id, order.points_earned, orderNo, now())
  })
  return { awarded: order.points_earned }
}

function createInquiry(ctx, body) {
  const id = customerId(ctx)
  const textValue = text(body.text || body.title, 'inquiry.reply.empty')
  const source = text(body.source || 'product', 'validation.required')
  const merchantId = ctx.merchantId || 'M001'
  D.run(`INSERT INTO inquiries (customer_id,text,source,handled,status,merchant_id,created_at)
    VALUES (?,?,?,0,'OPEN',?,?)`, id, textValue, source, merchantId, now())
  insertMessage(ROLE.MERCHANT, merchantId, '新询价待处理', `收到新的${source}咨询：${textValue}`, 'merchant')
  insertMessage(ROLE.CUSTOMER, id, '询价已提交', '顾问会尽快联系你。', 'messages')
  return { ok: true }
}
function myInquiries(ctx) {
  return D.all('SELECT * FROM inquiries WHERE customer_id=? ORDER BY id DESC', customerId(ctx))
    .map(i => ({ ...i, title: i.text, desc: i.reply || '待回复', status: i.status || (i.handled ? 'REPLIED' : 'OPEN') }))
}
function replyInquiry(ctx, id, reply) {
  assertRole(ctx, ROLE.MERCHANT)
  const value = text(reply, 'inquiry.reply.empty')
  const row = D.get('SELECT * FROM inquiries WHERE id=?', id)
  if (!row || row.merchant_id !== ctx.merchantId) throw C.error('inquiry.not_found')
  if (row.status === 'CLOSED') throw C.error('inquiry.not_found')
  D.run("UPDATE inquiries SET reply=?,reply_by=?,replied_at=?,handled=1,status='REPLIED' WHERE id=?",
    value, ctx.name || ctx.merchantId, now(), id)
  if (row.customer_id) insertMessage(ROLE.CUSTOMER, row.customer_id, '询价已回复', `你的咨询「${row.text}」已回复：${value}`, 'messages')
  return D.get('SELECT * FROM inquiries WHERE id=?', id)
}
function closeInquiry(ctx, id) {
  assertRole(ctx, ROLE.MERCHANT)
  const r = D.run("UPDATE inquiries SET status='CLOSED',handled=1 WHERE id=? AND merchant_id=?", id, ctx.merchantId)
  if (!r.changes) throw C.error('inquiry.not_found')
  return D.get('SELECT * FROM inquiries WHERE id=?', id)
}
function removeInquiry(ctx, id) {
  const r = D.run('DELETE FROM inquiries WHERE id=? AND customer_id=?', id, customerId(ctx))
  if (!r.changes) throw C.error('inquiry.not_found')
  return myInquiries(ctx)
}

function chatScope(ctx, sessionId) {
  const s = D.get('SELECT * FROM chat_sessions WHERE id=?', sessionId)
  if (!s) throw C.error('chat.session.not_found')
  if (ctx.role === ROLE.CUSTOMER && s.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (ctx.role === ROLE.MERCHANT && s.merchant_id !== ctx.merchantId) throw C.error('auth.deny.data_scope')
  return s
}
function ensureCustomerSession(ctx) {
  const id = customerId(ctx)
  let s = D.get("SELECT * FROM chat_sessions WHERE customer_id=? AND status='OPEN' ORDER BY id DESC LIMIT 1", id)
  if (!s) {
    D.run(`INSERT INTO chat_sessions (customer_id,merchant_id,status,last_message_at,created_at)
      VALUES (?,?,'OPEN',?,?)`, id, ctx.merchantId || 'M001', now(), now())
    s = D.get("SELECT * FROM chat_sessions WHERE customer_id=? AND status='OPEN' ORDER BY id DESC LIMIT 1", id)
  }
  return s
}
function chatMessages(ctx, sessionId) {
  const s = sessionId ? chatScope(ctx, sessionId) : ensureCustomerSession(ctx)
  return {
    sessionId: s.id,
    status: s.status,
    rating: s.rating,
    list: D.all('SELECT * FROM chat_messages WHERE session_id=? ORDER BY id ASC', s.id)
  }
}
function autoReply(content) {
  if (content.includes('木材')) return '我们常用白橡木、北美胡桃、缅甸柚木，均可在详情页查看参数。'
  if (content.includes('发货')) return '现货一般 3 天内发出，定制款 15-20 个工作日。'
  if (content.includes('定制')) return '支持尺寸与涂装定制，可在询价时备注需求。'
  return '已收到你的问题，顾问会尽快回复你。'
}
function recommendCode(content) {
  const all = Object.values(require('../data/data.js').PRODUCTS).flat()
  const key = content.includes('木材') ? '白橡' : content.includes('定制') ? '胡桃' : content.includes('发货') ? '橡木' : ''
  return (key && all.find(p => p.material.includes(key))) || all[0]
}
function sendChat(ctx, body) {
  const s = ensureCustomerSession(ctx)
  const content = text(body.content || body.text, 'chat.message.empty')
  const productCode = body.productCode || null
  D.run(`INSERT INTO chat_messages (session_id,sender_role,sender_id,content,product_code,created_at)
    VALUES (?,'customer',?,?,?,?)`, s.id, String(ctx.id), content, productCode, now())
  const reply = autoReply(content)
  D.run(`INSERT INTO chat_messages (session_id,sender_role,sender_id,content,read_at,created_at)
    VALUES (?,'merchant','M001',?,?,?)`, s.id, reply, now(), now())
  if (/木材|定制|发货/.test(content)) {
    const rec = recommendCode(content)
    D.run(`INSERT INTO chat_messages (session_id,sender_role,sender_id,content,product_code,read_at,created_at)
      VALUES (?,'merchant','M001',?,?,?,?)`, s.id, '给你推荐一款人气商品', rec.code, now(), now())
  }
  D.run('UPDATE chat_sessions SET last_message_at=? WHERE id=?', now(), s.id)
  return chatMessages(ctx, s.id)
}
function merchantReply(ctx, sessionId, content) {
  assertRole(ctx, ROLE.MERCHANT)
  const s = chatScope(ctx, sessionId)
  if (s.status === 'CLOSED') throw C.error('chat.session.closed')
  const value = text(content, 'chat.message.empty')
  D.run(`INSERT INTO chat_messages (session_id,sender_role,sender_id,content,read_at,created_at)
    VALUES (?,'merchant',?,?,?,?)`, sessionId, ctx.merchantId || 'M001', value, now(), now())
  D.run('UPDATE chat_sessions SET last_message_at=? WHERE id=?', now(), sessionId)
  insertMessage(ROLE.CUSTOMER, s.customer_id, '客服回复', value, 'service')
  return chatMessages(ctx, sessionId)
}
function listChatSessions(ctx) {
  assertRole(ctx, ROLE.MERCHANT)
  return D.all(`SELECT s.*,a.name AS customer_name,
    (SELECT content FROM chat_messages WHERE session_id=s.id ORDER BY id DESC LIMIT 1) AS last_message
    FROM chat_sessions s LEFT JOIN accounts a ON a.id=s.customer_id
    WHERE s.merchant_id=?
    ORDER BY s.last_message_at DESC`, ctx.merchantId)
}
function rateChat(ctx, rating) {
  const s = ensureCustomerSession(ctx)
  const n = Number(rating)
  if (!Number.isInteger(n) || n < 1 || n > 5) throw C.error('validation.invalid')
  D.run('UPDATE chat_sessions SET rating=? WHERE id=?', n, s.id)
  return { rating: n }
}
function closeChat(ctx, sessionId) {
  const s = chatScope(ctx, sessionId)
  D.run("UPDATE chat_sessions SET status='CLOSED',closed_at=? WHERE id=?", now(), s.id)
  return { ok: true }
}

function listPosts(ctx, filter) {
  const o = filter || {}
  const canManage = ctx && (ctx.role === ROLE.MERCHANT || ctx.role === ROLE.ADMIN)
  let sql = 'SELECT * FROM posts WHERE 1=1'
  const args = []
  if (!canManage || !o.all) { sql += " AND status='PUBLISHED'" }
  if (o.status) { sql += ' AND status=?'; args.push(o.status) }
  if (o.cat && o.cat !== '全部') { sql += ' AND cat=?'; args.push(o.cat) }
  if (o.keyword) { sql += ' AND (title LIKE ? OR body LIKE ?)'; args.push('%' + o.keyword + '%', '%' + o.keyword + '%') }
  sql += ' ORDER BY id DESC'
  return D.all(sql, ...args)
}
function getPost(ctx, id) {
  const p = D.get('SELECT * FROM posts WHERE id=?', id)
  if (!p || p.status !== 'PUBLISHED') throw C.error('post.not_found')
  return { ...p, comments: D.all('SELECT * FROM post_comments WHERE post_id=? AND status=? ORDER BY id ASC', id, 'PUBLISHED') }
}
function createPost(ctx, input) {
  const id = customerId(ctx)
  const title = text(input.title, 'post.title.empty')
  const body = text(input.body, 'post.comment.empty')
  const cat = text(input.cat || '选购经验', 'validation.required')
  const nowAt = now()
  const r = D.run(`INSERT INTO posts (author_id,author_name,cat,title,body,product_code,status,likes,comment_count,created_at,updated_at)
    VALUES (?,?,?,?,?,?,'PENDING',0,0,?,?)`, id, ctx.name || '萝卜用户', cat, title, body, input.productCode || null, nowAt, nowAt)
  insertMessage(ROLE.CUSTOMER, id, '话题已提交', `你的话题「${title}」已提交，审核通过后将公开展示。`, 'messages')
  return D.get('SELECT * FROM posts WHERE id=?', r.lastInsertRowid)
}
function likePost(ctx, id) {
  const uid = customerId(ctx)
  const p = D.get('SELECT * FROM posts WHERE id=? AND status=?', id, 'PUBLISHED')
  if (!p) throw C.error('post.not_found')
  const r = D.run('INSERT OR IGNORE INTO post_likes (post_id,account_id,created_at) VALUES (?,?,?)', id, uid, now())
  if (!r.changes) throw C.error('post.like.duplicate')
  D.run('UPDATE posts SET likes=likes+1 WHERE id=?', id)
  return { likes: D.get('SELECT likes FROM posts WHERE id=?', id).likes }
}
function addComment(ctx, id, body) {
  const uid = customerId(ctx)
  const value = text(body, 'post.comment.empty')
  if (!D.get('SELECT id FROM posts WHERE id=? AND status=?', id, 'PUBLISHED')) throw C.error('post.not_found')
  D.run(`INSERT INTO post_comments (post_id,author_id,author_name,body,status,created_at)
    VALUES (?,?,?,?,'PUBLISHED',?)`, id, uid, ctx.name || '萝卜用户', value, now())
  D.run('UPDATE posts SET comment_count=comment_count+1 WHERE id=?', id)
  return getPost(ctx, id)
}
function setPostStatus(ctx, id, status) {
  assertRole(ctx, ROLE.MERCHANT)
  if (['PUBLISHED', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  const row = D.get('SELECT * FROM posts WHERE id=?', id)
  if (!row) throw C.error('post.not_found')
  const r = D.run('UPDATE posts SET status=?,updated_at=? WHERE id=?', status, now(), id)
  if (!r.changes) throw C.error('post.not_found')
  if (row.status !== status && row.author_id) {
    const detail = status === 'PUBLISHED' ? '已通过审核并展示' : '已被隐藏，暂不在社区展示'
    insertMessage(ROLE.CUSTOMER, row.author_id, '话题审核结果', `你发布的「${row.title}」${detail}`, 'messages')
  }
  return D.get('SELECT * FROM posts WHERE id=?', id)
}

function listReviews(code) {
  if (!code) return []
  return D.all("SELECT * FROM reviews WHERE code=? AND status='PUBLISHED' ORDER BY id DESC", code)
}
function addReview(ctx, input) {
  const id = customerId(ctx)
  const codeValue = code(input.code)
  const title = text(input.title, 'review.title.empty')
  const body = text(input.body, 'review.body.empty')
  const rating = Number(input.rating || 5)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw C.error('validation.invalid')
  const purchased = D.get(`SELECT o.no FROM orders o JOIN order_items i ON i.order_no=o.no
    WHERE o.customer_id=? AND i.code=? AND o.status IN ('已完成','待收货','待发货') LIMIT 1`, id, codeValue)
  if (!purchased) throw C.error('review.not_purchased')
  D.run(`INSERT INTO reviews (account_id,code,author_name,rating,title,body,status,created_at)
    VALUES (?,?,?,?,?,?,'PENDING',?)`, id, codeValue, ctx.name || '萝卜用户', rating, title, body, now())
  insertMessage(ROLE.CUSTOMER, id, '评价已提交', `你对「${codeValue}」的评价已提交，审核通过后将公开展示。`, 'messages')
  return listReviews(codeValue)
}

function listContent(ctx, kind, all) {
  const k = text(kind, 'validation.required')
  const manage = ctx && (ctx.role === ROLE.MERCHANT || ctx.role === ROLE.ADMIN)
  let sql = 'SELECT * FROM content_items WHERE kind=?'
  if (!(all && manage)) sql += " AND status='ACTIVE'"
  sql += ' ORDER BY sort ASC,id ASC'
  return D.all(sql, k).map(parseExtra)
}
function saveContent(ctx, kind, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const k = text(kind, 'validation.required')
  if (['case', 'notice', 'material', 'banner'].indexOf(k) < 0) throw C.error('content.kind.invalid')
  const key = text(input.key || input.item_key, 'validation.required')
  const title = text(input.title, 'validation.required')
  const status = input.status || 'ACTIVE'
  if (['ACTIVE', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  const nowAt = now()
  D.run(`INSERT INTO content_items (kind,item_key,title,body,img,extra,status,sort,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(kind,item_key) DO UPDATE SET title=excluded.title,body=excluded.body,img=excluded.img,
      extra=excluded.extra,status=excluded.status,sort=excluded.sort,updated_at=excluded.updated_at`,
    k, key, title, input.body || '', input.img || '', JSON.stringify(input.extra || {}), status, Number(input.sort) || 0, nowAt, nowAt)
  return D.get('SELECT * FROM content_items WHERE kind=? AND item_key=?', k, key)
}
function setContentStatus(ctx, id, status) {
  assertRole(ctx, ROLE.MERCHANT)
  if (['ACTIVE', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  const r = D.run('UPDATE content_items SET status=?,updated_at=? WHERE id=?', status, now(), id)
  if (!r.changes) throw C.error('content.not_found')
  return D.get('SELECT * FROM content_items WHERE id=?', id)
}

function listCategories(ctx, all) {
  const manage = ctx && (ctx.role === ROLE.MERCHANT || ctx.role === ROLE.ADMIN)
  let sql = 'SELECT * FROM categories WHERE 1=1'
  if (!(all && manage)) sql += " AND status='ACTIVE'"
  sql += ' ORDER BY sort ASC,code ASC'
  return D.all(sql)
}
function saveCategory(ctx, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const c = code(input.code)
  const name = text(input.name, 'validation.required')
  const old = D.get('SELECT * FROM categories WHERE code=?', c)
  const status = input.status || 'ACTIVE'
  if (['ACTIVE', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  if (!old && D.get('SELECT code FROM categories WHERE code=?', c)) throw C.error('category.duplicate')
  const nowAt = now()
  D.run(`INSERT INTO categories (code,name,icon,status,sort,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(code) DO UPDATE SET name=excluded.name,icon=excluded.icon,status=excluded.status,
      sort=excluded.sort,updated_at=excluded.updated_at`, c, name, input.icon || '', status, Number(input.sort) || 0, nowAt, nowAt)
  return D.get('SELECT * FROM categories WHERE code=?', c)
}
function setCategoryStatus(ctx, c, status) {
  assertRole(ctx, ROLE.MERCHANT)
  if (['ACTIVE', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  const r = D.run('UPDATE categories SET status=?,updated_at=? WHERE code=?', status, now(), c)
  if (!r.changes) throw C.error('category.not_found')
  return D.get('SELECT * FROM categories WHERE code=?', c)
}

function listAdminProducts(ctx) {
  assertRole(ctx, ROLE.MERCHANT)
  return D.all('SELECT * FROM products ORDER BY category_code,code').map(p => ({ ...p, active: !!p.active }))
}
function saveProduct(ctx, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const c = code(input.code)
  const name = text(input.name, 'validation.required')
  const categoryCode = code(input.categoryCode || input.category_code || 'desk')
  if (!D.get('SELECT code FROM categories WHERE code=?', categoryCode)) throw C.error('category.not_found')
  const price = Number(input.price)
  if (!Number.isFinite(price) || price <= 0) throw C.error('validation.invalid')
  const stock = Number(input.stock || 0)
  if (!Number.isInteger(stock) || stock < 0) throw C.error('validation.invalid')
  const existing = D.get('SELECT * FROM products WHERE code=?', c)
  if (input.create && existing) throw C.error('product.duplicate')
  const keep = (key, fallback) => input[key] !== undefined ? input[key] : (existing && existing[key] !== undefined ? existing[key] : fallback)
  const active = input.active !== undefined
    ? (input.active === false || input.active === 0 || input.active === '0' ? 0 : 1)
    : (existing ? existing.active : 1)
  const values = [
    name, price, keep('material', ''), keep('size', ''), keep('chip', ''), keep('tag', ''),
    keep('img', ''), keep('color', '原木色'), stock, Number(keep('sales', 0)) || 0,
    keep('rating', '4.9'), keep('desc', ''), categoryCode, keep('detail', ''),
    input.images !== undefined ? JSON.stringify(input.images) : (existing ? existing.images : '[]'), active
  ]
  if (existing) {
    D.run(`UPDATE products SET name=?,price=?,material=?,size=?,chip=?,tag=?,img=?,color=?,stock=?,sales=?,rating=?,
      desc=?,category_code=?,detail=?,images=?,active=? WHERE code=?`, ...values, c)
  } else {
    D.run(`INSERT INTO products (code,name,price,material,size,chip,tag,img,color,stock,sales,rating,desc,
      category_code,detail,images,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, c, ...values)
  }
  return D.get('SELECT * FROM products WHERE code=?', c)
}
function setProductStatus(ctx, c, active) {
  assertRole(ctx, ROLE.MERCHANT)
  const r = D.run('UPDATE products SET active=? WHERE code=?', active ? 1 : 0, c)
  if (!r.changes) throw C.error('product.not_found')
  return D.get('SELECT * FROM products WHERE code=?', c)
}

function listReviewsAdmin(ctx, status) {
  assertRole(ctx, ROLE.MERCHANT)
  let sql = 'SELECT * FROM reviews WHERE 1=1'
  const args = []
  if (status && status !== 'ALL') { sql += ' AND status=?'; args.push(status) }
  sql += ' ORDER BY id DESC'
  return D.all(sql, ...args)
}
function setReviewStatus(ctx, id, status) {
  assertRole(ctx, ROLE.MERCHANT)
  if (['PUBLISHED', 'HIDDEN'].indexOf(status) < 0) throw C.error('content.status.invalid')
  const row = D.get('SELECT * FROM reviews WHERE id=?', id)
  if (!row) throw C.error('review.not_found')
  const r = D.run('UPDATE reviews SET status=? WHERE id=?', status, id)
  if (!r.changes) throw C.error('review.not_found')
  if (row.status !== status && row.account_id) {
    const detail = status === 'PUBLISHED' ? '已通过审核并展示' : '已被隐藏，暂不在商品页展示'
    insertMessage(ROLE.CUSTOMER, row.account_id, '评价审核结果', `你发表的「${row.title}」${detail}`, 'messages')
  }
  return D.get('SELECT * FROM reviews WHERE id=?', id)
}

function listAfterSales(ctx, scope) {
  if (scope === 'mine') {
    const id = customerId(ctx)
    return D.all('SELECT * FROM after_sales WHERE customer_id=? ORDER BY id DESC', id)
  }
  assertRole(ctx, ROLE.MERCHANT)
  return D.all('SELECT * FROM after_sales WHERE merchant_id=? ORDER BY id DESC', ctx.merchantId)
}
function updateAfterSale(ctx, id, status, reply) {
  assertRole(ctx, ROLE.MERCHANT)
  if (['PENDING', 'PROCESSING', 'DONE', 'REJECTED'].indexOf(status) < 0) throw C.error('aftersale.status.invalid')
  const row = D.get('SELECT * FROM after_sales WHERE id=?', id)
  if (!row || row.merchant_id !== ctx.merchantId) throw C.error('aftersale.not_found')
  D.run('UPDATE after_sales SET status=?,reply=?,updated_at=? WHERE id=?', status, reply || row.reply || '', now(), id)
  if (reply) insertMessage(ROLE.CUSTOMER, row.customer_id, '售后处理更新', `订单 ${row.order_no} 的售后回复：${reply}`, 'orders')
  return D.get('SELECT * FROM after_sales WHERE id=?', id)
}

function couponFields(input, existing) {
  const accountId = String(input.accountId != null ? input.accountId : (existing ? existing.account_id : 'ALL'))
  const c = code(input.code || (existing ? existing.code : ('SALE' + Date.now())))
  const name = text(input.name, 'validation.required')
  const threshold = Number(input.threshold != null ? input.threshold : (existing ? existing.threshold : 0))
  const value = Number(input.value != null ? input.value : (existing ? existing.value : 0))
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(threshold) || threshold < 0) throw C.error('coupon.invalid')
  let expiresAt = input.expiresAt
  if (expiresAt === '') expiresAt = null
  if (expiresAt === undefined) expiresAt = existing ? existing.expires_at : new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString()
  if (expiresAt && Number.isNaN(new Date(expiresAt).getTime())) throw C.error('coupon.invalid')
  return { accountId, code: c, name, threshold, value, expiresAt }
}
function issueCoupon(ctx, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const f = couponFields(input, null)
  D.run(`INSERT INTO coupons (account_id,code,name,threshold,value,status,expires_at,created_at)
    VALUES (?,?,?,?,?,'UNUSED',?,?)`, f.accountId, f.code, f.name, f.threshold, f.value, f.expiresAt, now())
  return D.get('SELECT * FROM coupons WHERE id=last_insert_rowid()')
}
function saveCoupon(ctx, input) {
  assertRole(ctx, ROLE.MERCHANT)
  const id = Number(input.id)
  const row = D.get('SELECT * FROM coupons WHERE id=?', id)
  if (!row) throw C.error('coupon.not_found')
  if (row.status === 'USED') throw C.error('coupon.invalid')
  const f = couponFields(input, row)
  D.run('UPDATE coupons SET account_id=?,code=?,name=?,threshold=?,value=?,expires_at=? WHERE id=?',
    f.accountId, f.code, f.name, f.threshold, f.value, f.expiresAt, id)
  return D.get('SELECT * FROM coupons WHERE id=?', id)
}
function listIssuedCoupons(ctx) {
  assertRole(ctx, ROLE.MERCHANT)
  return D.all('SELECT * FROM coupons ORDER BY id DESC')
}
function setCouponStatus(ctx, id, status) {
  assertRole(ctx, ROLE.MERCHANT)
  if (status !== 'CANCELED') throw C.error('coupon.invalid')
  const row = D.get('SELECT * FROM coupons WHERE id=?', id)
  if (!row) throw C.error('coupon.not_found')
  if (row.status !== 'UNUSED') throw C.error('coupon.invalid')
  const claim = D.run("UPDATE coupons SET status='CANCELED' WHERE id=? AND status='UNUSED'", id)
  if (!claim.changes) throw C.error('coupon.invalid')
  return D.get('SELECT * FROM coupons WHERE id=?', id)
}

async function sendSmsCode(phone) {
  const p = text(phone, 'auth.phone.invalid')
  if (!/^1\d{10}$/.test(p)) throw C.error('auth.phone.invalid')
  const allowed = await Redis.allow('rate:sms:' + p, config.rateLimit.max, config.rateLimit.windowMs)
  if (!allowed) throw C.error('rate.limit')
  const value = String(crypto.randomInt(100000, 1000000))
  const hash = smsHash(p, value)
  const expires = new Date(Date.now() + 5 * 60 * 1000).toISOString()
  D.run(`INSERT INTO sms_codes (phone,code,code_hash,expires_at,used,attempts) VALUES (?,?,?,?,0,0)
    ON CONFLICT(phone) DO UPDATE SET code='',code_hash=excluded.code_hash,expires_at=excluded.expires_at,used=0,attempts=0`, p, '', hash, expires)
  return config.isProd
    ? { phone: p, expiresAt: expires }
    : { phone: p, devCode: value, expiresAt: expires }
}
function verifySmsCode(phone, codeValue) {
  const p = text(phone, 'auth.phone.invalid')
  const row = D.get('SELECT * FROM sms_codes WHERE phone=?', p)
  if (!row || row.used) throw C.error('auth.sms.invalid')
  if (new Date(row.expires_at).getTime() <= Date.now()) throw C.error('auth.sms.expired')
  if (Number(row.attempts || 0) >= 5) throw C.error('rate.limit')
  const expected = row.code_hash || smsHash(p, row.code || '')
  if (expected !== smsHash(p, String(codeValue || ''))) {
    D.run('UPDATE sms_codes SET attempts=attempts+1 WHERE phone=?', p)
    throw C.error('auth.sms.invalid')
  }
  D.run('UPDATE sms_codes SET used=1, code=?, code_hash=? WHERE phone=?', '', expected, p)
  return p
}

function clearPersonalData(ctx) {
  const id = customerId(ctx)
  D.tx(() => {
    ;['cart_items', 'favorites', 'footprints', 'search_history', 'addresses'].forEach(table => {
      D.run(`DELETE FROM ${table} WHERE account_id=?`, id)
    })
    D.run('UPDATE messages SET deleted_at=? WHERE recipient_role=? AND recipient_id=?', now(), ROLE.CUSTOMER, id)
  })
  return { ok: true }
}

module.exports = {
  assertRole, customerId, insertMessage,
  readAllMessages, clearMessages, unreadCount,
  listAddresses, saveAddress, removeAddress, setDefaultAddress,
  listFavorites, addFavorite, removeFavorite,
  listFootprints, addFootprint, removeFootprint, clearFootprints,
  listSearchHistory, addSearchHistory, clearSearchHistory,
  listCart, addCartItem, updateCartItem, clearCart,
  ensureCustomerAssets, wallet, getPointsRules, listPointsRules, savePointsRules,
  settleBenefits, applyBenefits, awardOrderPoints,
  createInquiry, myInquiries, replyInquiry, closeInquiry, removeInquiry,
  ensureCustomerSession, chatMessages, sendChat, merchantReply, listChatSessions, rateChat, closeChat,
  listPosts, getPost, createPost, likePost, addComment, setPostStatus,
  listReviews, addReview,
  listCategories, saveCategory, setCategoryStatus,
  listAdminProducts, saveProduct, setProductStatus,
  listReviewsAdmin, setReviewStatus,
  listAfterSales, updateAfterSale,
  issueCoupon, saveCoupon, listIssuedCoupons, setCouponStatus,
  listContent, saveContent, setContentStatus,
  sendSmsCode, verifySmsCode, clearPersonalData
}

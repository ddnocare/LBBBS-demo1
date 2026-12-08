const http = require('http')
const fs = require('fs')
const path = require('path')
const C = require('../shared/contracts.js')
const config = require('./config.js')
const D = require('./db.js')
const Redis = require('./redis.js')
const S = require('./services.js')
const P = require('./payments.js')
const L = require('./logic.js')

const PORT = config.port
const ROOT = config.root
const startedAt = Date.now()
let shuttingDown = false

S.init()

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': config.corsOrigin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS' })
  res.end(JSON.stringify(data))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', c => {
      raw += c
      if (raw.length > config.bodyLimit) reject(new Error('body too large'))
    })
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}) } catch (e) { reject(e) } })
  })
}

async function ctxFrom(req) {
  const h = req.headers.authorization || ''
  return S.auth(h.replace(/^Bearer\s+/i, ''))
}

function health() {
  const db = D.health()
  return {
    ok: db.ok,
    env: config.env,
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    db,
    redis: Redis.status(),
    rateLimit: config.rateLimit
  }
}

const routes = {
  'GET /api/health': async () => health(),
  'GET /api/ready': async () => health(),
  'POST /api/logout': async (req, ctx) => S.revoke(ctx),
  'POST /api/auth/merchant': async (req, ctx, body) => S.loginMerchant(body.phone, body.password),
  'POST /api/auth/customer': async (req, ctx, body) => S.loginCustomer(body.openid || 'demo-' + Date.now(), body.name),
  'POST /api/auth/sms/send': async (req, ctx, body) => L.sendSmsCode(body.phone),
  'POST /api/auth/sms/login': async (req, ctx, body) => S.loginCustomerByPhone(body.phone, body.code, body.name),
  'GET /api/me': async (req, ctx) => ({ id: ctx.id, name: ctx.name, role: ctx.role }),
  'PATCH /api/me': async (req, ctx, body) => S.updateProfile(ctx, body),
  'DELETE /api/me': async (req, ctx) => L.clearPersonalData(ctx),

  'GET /api/categories': async (req, ctx, body, url) => ({ list: L.listCategories(ctx, url.searchParams.get('all')) }),
  'GET /api/filters': async (req, ctx, body, url) => S.listFilters(url.searchParams.get('type')),
  'POST /api/categories': async (req, ctx, body) => L.saveCategory(ctx, body),
  'POST /api/categories/:code/status': async (req, ctx, body, url, code) => L.setCategoryStatus(ctx, code, body.status),
  'GET /api/products': async (req, ctx, body, url) => ({ list: S.listProducts(Object.fromEntries(url.searchParams)) }),
  'GET /api/products/:code': async (req, ctx, body, url, code) => S.getProduct(code) || {},
  'GET /api/admin/products': async (req, ctx) => ({ list: L.listAdminProducts(ctx) }),
  'POST /api/admin/products': async (req, ctx, body) => L.saveProduct(ctx, body),
  'POST /api/admin/products/:code/status': async (req, ctx, body, url, code) => L.setProductStatus(ctx, code, body.active),
  'GET /api/content/:kind': async (req, ctx, body, url, kind) => ({ list: L.listContent(ctx, kind, url.searchParams.get('all')) }),
  'POST /api/content/:kind': async (req, ctx, body, url, kind) => L.saveContent(ctx, kind, body),
  'POST /api/content/:id/status': async (req, ctx, body, url, id) => L.setContentStatus(ctx, id, body.status),
  'GET /api/reviews': async (req, ctx, body, url) => ({ list: L.listReviews(url.searchParams.get('code')) }),
  'POST /api/reviews': async (req, ctx, body) => ({ list: L.addReview(ctx, body) }),
  'GET /api/admin/reviews': async (req, ctx, body, url) => ({ list: L.listReviewsAdmin(ctx, url.searchParams.get('status')) }),
  'POST /api/admin/reviews/:id/status': async (req, ctx, body, url, id) => L.setReviewStatus(ctx, id, body.status),

  'POST /api/orders': async (req, ctx, body) => S.submitOrder(ctx, body),
  'GET /api/orders': async (req, ctx, body, url) => S.listOrders(ctx, Object.fromEntries(url.searchParams)),
  'GET /api/orders/:no': async (req, ctx, body, url, no) => S.getOrder(ctx, no),
  'POST /api/orders/:no/advance': async (req, ctx, body, url, no) => S.advanceOrder(ctx, no, body.to),
  'POST /api/orders/:no/aftersale': async (req, ctx, body, url, no) => S.applyAfterSale(ctx, no),
  'POST /api/orders/:no/payment': async (req, ctx, body, url, no) => P.createPayment(ctx, no),
  'POST /api/payments/:paymentId/pay': async (req, ctx, body, url, paymentId) => {
    const r = P.handlePayCallback(ctx, { paymentId, amount: body.amount, signature: body.signature })
    return { orderStatus: r.newStatus, orderNo: r.orderNo, duplicate: !!r.duplicate, accepted: r.accepted }
  },
  'POST /api/payments/:paymentId/cancel': async (req, ctx, body, url, paymentId) => P.cancelPayment(ctx, paymentId),
  'POST /api/payments/:paymentId/refund': async (req, ctx, body, url, paymentId) => P.refund(ctx, paymentId),
  'GET /api/payments/:paymentId': async (req, ctx, body, url, paymentId) => P.getPayment(paymentId),

  'GET /api/messages': async (req, ctx) => ({ list: S.listMessages(ctx) }),
  'GET /api/messages/unread-count': async (req, ctx) => L.unreadCount(ctx),
  'POST /api/messages/read': async (req, ctx, body) => { S.readMessage(ctx, body.id); return { ok: true } },
  'POST /api/messages/read-all': async (req, ctx) => L.readAllMessages(ctx),
  'DELETE /api/messages': async (req, ctx) => L.clearMessages(ctx),

  'GET /api/addresses': async (req, ctx) => ({ list: L.listAddresses(ctx) }),
  'POST /api/addresses': async (req, ctx, body) => ({ list: L.saveAddress(ctx, body) }),
  'PATCH /api/addresses/:id': async (req, ctx, body, url, id) => ({ list: L.saveAddress(ctx, { ...body, id }) }),
  'DELETE /api/addresses/:id': async (req, ctx, body, url, id) => ({ list: L.removeAddress(ctx, id) }),
  'POST /api/addresses/:id/default': async (req, ctx, body, url, id) => ({ list: L.setDefaultAddress(ctx, id) }),

  'GET /api/favorites': async (req, ctx) => ({ list: L.listFavorites(ctx) }),
  'POST /api/favorites': async (req, ctx, body) => ({ list: L.addFavorite(ctx, body.code) }),
  'DELETE /api/favorites': async (req, ctx, body, url) => ({ list: L.removeFavorite(ctx, url.searchParams.get('code') || body.code) }),

  'GET /api/footprints': async (req, ctx) => ({ list: L.listFootprints(ctx) }),
  'POST /api/footprints': async (req, ctx, body) => ({ list: L.addFootprint(ctx, body.code) }),
  'DELETE /api/footprints': async (req, ctx) => L.clearFootprints(ctx),
  'DELETE /api/footprints/:code': async (req, ctx, body, url, code) => ({ list: L.removeFootprint(ctx, code) }),

  'GET /api/search/history': async (req, ctx) => ({ list: L.listSearchHistory(ctx) }),
  'POST /api/search/history': async (req, ctx, body) => ({ list: L.addSearchHistory(ctx, body.keyword) }),
  'DELETE /api/search/history': async (req, ctx) => L.clearSearchHistory(ctx),
  'GET /api/search': async (req, ctx, body, url) => ({ products: S.listProducts({ keyword: url.searchParams.get('q') || '' }),
    cases: L.listContent(ctx, 'case').filter(c => !url.searchParams.get('q') || JSON.stringify(c).includes(url.searchParams.get('q'))),
    posts: L.listPosts(ctx, { keyword: url.searchParams.get('q') || '' }) }),

  'GET /api/cart': async (req, ctx) => L.listCart(ctx),
  'POST /api/cart': async (req, ctx, body) => L.addCartItem(ctx, body.code, body.qty, body.color),
  'PATCH /api/cart/:code': async (req, ctx, body, url, code) => L.updateCartItem(ctx, code, body.qty),
  'DELETE /api/cart': async (req, ctx) => L.clearCart(ctx),

  'GET /api/aftersales': async (req, ctx, body, url) => ({ list: L.listAfterSales(ctx, url.searchParams.get('scope')) }),
  'POST /api/aftersales/:id': async (req, ctx, body, url, id) => L.updateAfterSale(ctx, id, body.status, body.reply),
  'GET /api/wallet': async (req, ctx) => L.wallet(ctx),
  'GET /api/coupons': async (req, ctx) => ({ list: L.wallet(ctx).coupons }),
  'GET /api/admin/coupons': async (req, ctx) => ({ list: L.listIssuedCoupons(ctx) }),
  'POST /api/admin/coupons/:id/status': async (req, ctx, body, url, id) => L.setCouponStatus(ctx, id, body.status),
  'POST /api/admin/coupons/:id': async (req, ctx, body, url, id) => L.saveCoupon(ctx, { ...body, id }),
  'POST /api/coupons': async (req, ctx, body) => L.issueCoupon(ctx, body),
  'GET /api/admin/points-rules': async (req, ctx) => ({ rules: L.listPointsRules(ctx) }),
  'POST /api/admin/points-rules': async (req, ctx, body) => ({ rules: L.savePointsRules(ctx, body) }),
  'GET /api/points/ledger': async (req, ctx) => ({ list: L.wallet(ctx).ledger }),

  'GET /api/inquiries': async (req, ctx) => ({ list: S.listInquiries(ctx) }),
  'GET /api/inquiries/mine': async (req, ctx) => ({ list: L.myInquiries(ctx) }),
  'POST /api/inquiries': async (req, ctx, body) => S.addInquiry(ctx, body),
  'POST /api/inquiries/:id/reply': async (req, ctx, body, url, id) => L.replyInquiry(ctx, id, body.reply),
  'POST /api/inquiries/:id/close': async (req, ctx, body, url, id) => L.closeInquiry(ctx, id),
  'DELETE /api/inquiries/mine/:id': async (req, ctx, body, url, id) => ({ list: L.removeInquiry(ctx, id) }),

  'GET /api/chat/sessions': async (req, ctx) => ({ list: L.listChatSessions(ctx) }),
  'GET /api/chat/messages': async (req, ctx) => L.chatMessages(ctx),
  'GET /api/chat/sessions/:id/messages': async (req, ctx, body, url, id) => L.chatMessages(ctx, id),
  'POST /api/chat/messages': async (req, ctx, body) => L.sendChat(ctx, body),
  'POST /api/chat/sessions/:id/reply': async (req, ctx, body, url, id) => L.merchantReply(ctx, id, body.content),
  'POST /api/chat/sessions/:id/close': async (req, ctx, body, url, id) => L.closeChat(ctx, id),
  'POST /api/chat/rate': async (req, ctx, body) => L.rateChat(ctx, body.rating),

  'GET /api/posts': async (req, ctx, body, url) => ({ list: L.listPosts(ctx, Object.fromEntries(url.searchParams)) }),
  'GET /api/posts/:id': async (req, ctx, body, url, id) => L.getPost(ctx, id),
  'GET /api/posts/:id/comments': async (req, ctx, body, url, id) => ({ list: L.getPost(ctx, id).comments }),
  'POST /api/posts': async (req, ctx, body) => L.createPost(ctx, body),
  'POST /api/posts/:id/like': async (req, ctx, body, url, id) => L.likePost(ctx, id),
  'POST /api/posts/:id/comments': async (req, ctx, body, url, id) => L.addComment(ctx, id, body.body),
  'POST /api/posts/:id/status': async (req, ctx, body, url, id) => L.setPostStatus(ctx, id, body.status),

  'POST /api/products/:code/update': async (req, ctx, body, url, code) => S.updateProduct(ctx, code, body),
  'GET /api/dashboard': async (req, ctx, body, url) => S.dashboard(ctx, Object.fromEntries(url.searchParams)),
  'POST /api/admin/backup': async (req, ctx) => {
    if (ctx.role !== 'merchant' && ctx.role !== 'admin') throw C.error('auth.deny.role')
    return { file: D.backup('lbbbs'), generatedAt: new Date().toISOString() }
  }
}

const PUBLIC = [
  'GET /api/health', 'GET /api/ready',
  'POST /api/auth/merchant', 'POST /api/auth/customer', 'POST /api/auth/sms/send', 'POST /api/auth/sms/login',
  'GET /api/categories', 'GET /api/filters', 'GET /api/products', 'GET /api/products/:code', 'GET /api/content/:kind',
  'GET /api/reviews', 'GET /api/posts', 'GET /api/posts/:id', 'GET /api/posts/:id/comments'
]

function match(method, pathname) {
  for (const key of Object.keys(routes)) {
    const [m, p] = key.split(' ')
    if (m !== method) continue
    const keys = []
    const regex = new RegExp('^' + p.replace(/:([^/]+)/g, (_, k) => { keys.push(k); return '([^/]+)' }) + '$')
    const hit = pathname.match(regex)
    if (hit) return { handler: routes[key], keys, params: hit.slice(1), public: PUBLIC.includes(key), key }
  }
  return null
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname)
  if (rel === '/' || rel === '/web' || rel === '/web/') rel = '/web/index.html'
  if (rel === '/admin' || rel === '/admin/') rel = '/web/admin/index.html'
  else if (rel.startsWith('/admin/')) rel = '/web' + rel
  if (rel === '/style.css') rel = '/web/style.css'
  if (rel === '/design.css') rel = '/web/design.css'
  if (rel === '/design.js') rel = '/web/design.js'
  if (rel === '/icons.svg') rel = '/web/icons.svg'
  if (rel === '/admin.css') rel = '/web/admin/admin.css'
  if (rel === '/ui.js') rel = '/web/admin/ui.js'
  if (rel === '/admin.js') rel = '/web/admin/admin.js'
  const file = path.join(ROOT, rel)
  if (!file.startsWith(ROOT)) return json(res, 403, { error: { code: 'auth.deny.data_scope' } })
  fs.readFile(file, (err, buf) => {
    if (err) return json(res, 404, { error: { code: 'not_found' } })
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(buf)
  })
}

const server = http.createServer(async (req, res) => {
  if (shuttingDown) return json(res, 503, { ok: false, error: { code: 'service.unavailable', message: '服务正在关闭' } })
  if (req.method === 'OPTIONS') return json(res, 204, {})
  const url = new URL(req.url, 'http://localhost')
  const route = match(req.method, url.pathname)
  if (!route) {
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname)
    return json(res, 404, { error: { code: 'not_found' } })
  }
  try {
    const body = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {}
    const ctx = route.public ? null : await ctxFrom(req)
    const args = route.params
    const data = await route.handler(req, ctx || {}, body, url, ...args)
    json(res, 200, { ok: true, data })
  } catch (e) {
    const code = e.code || 'internal.error'
    const status = code.startsWith('auth.') ? 401 : 400
    if (code === 'internal.error') console.error('[server]', e)
    json(res, status, { ok: false, error: { code, message: C.ERRORS[code] || e.message } })
  }
})

server.listen(PORT, config.host, () => console.log(`萝卜BBS API 已启动: http://${config.host}:${PORT}`))

function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  const timer = setTimeout(() => process.exit(0), 5000)
  server.close(() => {
    clearTimeout(timer)
    try { D.close() } catch (e) {}
    Redis.close()
    console.log(`[server] ${signal} 已关闭`)
    process.exit(0)
  })
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

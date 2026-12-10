const http = require('http')
const crypto = require('node:crypto')
const fs = require('fs')
const path = require('path')
const C = require('../shared/contracts.js')
const config = require('./config.js')
const D = require('./db.js')
const Redis = require('./redis.js')
const S = require('./services.js')
const P = require('./payments.js')
const L = require('./logic.js')
const CONFIG_DEF = require('./config-definitions.js')
const Metrics = require('./metrics.js')

const PORT = config.port
const ROOT = config.root
const startedAt = Date.now()
let shuttingDown = false

S.init()

if (config.isProd && (!config.paySecret || config.paySecret === 'change-me')) {
  console.error('[server] 生产环境必须设置 LB_PAY_SECRET（且不能为 change-me）')
  process.exit(1)
}
if (config.isProd && config.pay.gateway !== 'wechat') {
  console.error('[server] 生产环境禁止使用 mock/未知支付网关，请设置 LB_PAY_GATEWAY=wechat')
  process.exit(1)
}
if (config.isProd && config.pay.gateway === 'wechat') {
  const missing = ['wechatAppId', 'mchId', 'privateKey', 'certSerial', 'wechatPayCert', 'apiV3Key', 'notifyUrl']
    .filter(k => !config.pay[k])
  if (missing.length) {
    console.error('[server] 微信支付配置缺失：' + missing.join(', '))
    process.exit(1)
  }
}
if (config.isProd && !config.opsToken) {
  console.error('[server] 生产环境必须设置 LB_OPS_TOKEN 以保护 /metrics 与健康检查')
  process.exit(1)
}

function json(res, status, data, requestId) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': config.corsOrigin, 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Ops-Token',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'X-Request-Id': requestId || '' })
  res.end(JSON.stringify(data))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0
    const chunks = []
    let settled = false
    req.on('data', c => {
      if (settled) return
      bytes += Buffer.byteLength(c)
      if (bytes > config.bodyLimit) {
        settled = true
        const err = new Error('body too large')
        err.code = 'payload.too_large'
        reject(err)
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolve(raw ? JSON.parse(raw) : {})
      } catch (e) { reject(e) }
    })
    req.on('error', e => { if (!settled) { settled = true; reject(e) } })
  })
}

async function ctxFrom(req) {
  const h = req.headers.authorization || ''
  return S.auth(h.replace(/^Bearer\s+/i, ''))
}

function requireOps(req) {
  if (!config.opsToken) return
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const header = String(req.headers['x-ops-token'] || '')
  if (bearer !== config.opsToken && header !== config.opsToken) throw C.error('auth.deny.role')
}

function health(strict) {
  const db = D.health()
  const redis = Redis.status()
  const redisRequired = redis.enabled && config.rateLimit.enabled
  const ok = db.ok && !(strict && redisRequired && !redis.connected)
  return {
    ok,
    env: config.env,
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    db,
    redis,
    rateLimit: { enabled: config.rateLimit.enabled, windowMs: config.rateLimit.windowMs }
  }
}

const routes = {
  'GET /api/health': async req => { requireOps(req); return health(false) },
  'GET /api/ready': async req => { requireOps(req); return health(true) },
  'POST /api/logout': async (req, ctx) => S.revoke(ctx),
  'POST /api/auth/merchant': async (req, ctx, body) => S.loginMerchant(body.phone, body.password),
  'POST /api/auth/customer': async (req, ctx, body) => {
    if (!body.openid || typeof body.openid !== 'string' || !body.openid.trim()) throw C.error('auth.oauth.failed')
    return S.loginCustomer(body.openid.trim(), body.name)
  },
  'POST /api/auth/sms/send': async (req, ctx, body) => L.sendSmsCode(body.phone),
  'POST /api/auth/sms/login': async (req, ctx, body) => S.loginCustomerByPhone(body.phone, body.code, body.name),
  'GET /api/me': async (req, ctx) => ({ id: ctx.id, name: ctx.name, role: ctx.role }),
  'PATCH /api/me': async (req, ctx, body) => S.updateProfile(ctx, body),
  'DELETE /api/me': async (req, ctx) => L.clearPersonalData(ctx),

  'GET /api/categories': async (req, ctx, body, url) => ({ list: L.listCategories(ctx, url.searchParams.get('all')) }),
  'GET /api/filters': async (req, ctx, body, url) => S.listFilters(url.searchParams.get('type')),
  'GET /api/config': async () => CONFIG_DEF.all(D.db),
  'POST /api/pay/callback': async (req, ctx, body) => {
    const raw = await new Promise(resolve => { let s = ''; req.on('data', d => { s += d }); req.on('end', () => resolve(s)) })
    const verified = await P.verifyGatewayCallback(req.headers, raw)
    if (!verified.ok) throw C.error('pay.reject.callback')
    let paymentId = verified.paymentId
    if (!String(paymentId).startsWith('PAY')) {
      const payment = D.get('SELECT payment_id FROM payments WHERE order_no=? AND status=? ORDER BY created_at DESC LIMIT 1', paymentId, C.PAY_STATUS.PENDING)
      if (!payment) throw C.error('pay.reject.not_found')
      paymentId = payment.payment_id
    }
    const result = await P.handlePayCallback({ role: C.ROLE.ADMIN, id: 'gateway' }, { paymentId, amount: verified.amount })
    return result
  },
  'GET /api/admin/config/definitions': async (req, ctx) => {
    if (!ctx || ctx.role !== C.ROLE.MERCHANT) throw C.error('auth.deny.data_scope')
    return CONFIG_DEF.definitions()
  },
  'POST /api/admin/config': async (req, ctx, body) => {
    if (!ctx || ctx.role !== C.ROLE.MERCHANT) throw C.error('auth.deny.data_scope')
    try { return { saved: CONFIG_DEF.save(D.db, body) } } catch (e) { throw Object.assign(new Error(e.message), { code: e.code || 'validation.invalid' }) }
  },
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
    if (config.isProd) throw C.error('pay.reject.callback')
    const r = await P.handlePayCallback(ctx, { paymentId, amount: body.amount, signature: body.signature })
    return { orderStatus: r.newStatus, orderNo: r.orderNo, duplicate: !!r.duplicate, accepted: r.accepted }
  },
  'POST /api/payments/:paymentId/cancel': async (req, ctx, body, url, paymentId) => P.cancelPayment(ctx, paymentId),
  'POST /api/payments/:paymentId/refund': async (req, ctx, body, url, paymentId) => P.refund(ctx, paymentId),
  'GET /api/payments/:paymentId': async (req, ctx, body, url, paymentId) => P.getPayment(ctx, paymentId),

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
  'POST /api/auth/merchant', 'POST /api/auth/customer', 'POST /api/auth/sms/send', 'POST /api/auth/sms/login', 'POST /api/pay/callback',
  'GET /api/categories', 'GET /api/filters', 'GET /api/products', 'GET /api/products/:code', 'GET /api/content/:kind', 'GET /api/config',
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

// 静态资源只放行 web/ 前台与白名单根路径映射，禁止访问 server/、data/、配置与源码
const STATIC_ROOT_ALIASES = {
  '/style.css': '/web/style.css',
  '/design.css': '/web/design.css',
  '/design.js': '/web/design.js',
  '/icons.svg': '/web/icons.svg',
  '/admin.css': '/web/admin/admin.css',
  '/ui.js': '/web/admin/ui.js',
  '/admin.js': '/web/admin/admin.js'
}

function serveStatic(res, pathname) {
  let rel
  try { rel = decodeURIComponent(pathname) } catch (e) { return json(res, 400, { error: { code: 'validation.invalid' } }) }
  if (rel.indexOf('\0') >= 0 || rel.indexOf('\\') >= 0) return json(res, 403, { error: { code: 'auth.deny.data_scope' } })
  if (rel === '/' || rel === '/web' || rel === '/web/') rel = '/web/index.html'
  else if (rel === '/admin' || rel === '/admin/') rel = '/web/admin/index.html'
  else if (rel.startsWith('/admin/')) rel = '/web' + rel
  else if (STATIC_ROOT_ALIASES[rel]) rel = STATIC_ROOT_ALIASES[rel]
  else if (!rel.startsWith('/web/')) return json(res, 404, { error: { code: 'not_found' } })
  const base = path.join(ROOT, 'web')
  const file = path.resolve(ROOT, '.' + rel)
  if (file !== base && !file.startsWith(base + path.sep)) return json(res, 403, { error: { code: 'auth.deny.data_scope' } })
  fs.readFile(file, (err, buf) => {
    if (err) return json(res, 404, { error: { code: 'not_found' } })
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
    res.end(buf)
  })
}

let inFlight = 0
const server = http.createServer(async (req, res) => {
  if (shuttingDown) return json(res, 503, { ok: false, error: { code: 'service.unavailable', message: '服务正在关闭' } })
  inFlight++
  res.once('finish', () => { inFlight-- })
  res.once('close', () => { if (!res.writableFinished) inFlight-- })
  if (req.method === 'OPTIONS') return json(res, 204, {})
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/metrics' && config.metricsEnabled) {
    try { requireOps(req) } catch (e) {
      return json(res, 401, { ok: false, error: { code: 'auth.deny.role', message: C.ERRORS['auth.deny.role'] } }, crypto.randomUUID())
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' })
    return res.end(Metrics.render(inFlight))
  }
  const requestId = crypto.randomUUID()
  const started = Date.now()
  const route = match(req.method, url.pathname)
  if (!route) {
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return serveStatic(res, url.pathname)
    Metrics.observe(req.method, 'unmatched', 404, (Date.now() - started) / 1000)
    return json(res, 404, { error: { code: 'not_found' } }, requestId)
  }
  try {
    const skipBody = url.pathname === '/api/pay/callback'
    const body = !skipBody && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : {}
    const ctx = route.public ? null : await ctxFrom(req)
    const args = route.params
    const data = await route.handler(req, ctx || {}, body, url, ...args)
    json(res, 200, { ok: true, data }, requestId)
    Metrics.observe(req.method, route.key, 200, (Date.now() - started) / 1000)
    if (config.accessLog) console.log(JSON.stringify({ t: new Date().toISOString(), id: requestId, method: req.method, path: url.pathname, status: 200, ms: Date.now() - started, role: ctx && ctx.role }))
  } catch (e) {
    const code = e.code || 'internal.error'
    const status = code.startsWith('auth.') ? 401 : code === 'payload.too_large' ? 413 : (code === 'internal.error' ? 500 : 400)
    const message = C.ERRORS[code] || (code === 'internal.error' ? '服务器内部错误' : e.message)
    if (code === 'internal.error') console.error('[server]', requestId, e)
    json(res, status, { ok: false, error: { code, message } }, requestId)
    Metrics.observe(req.method, route.key, status, (Date.now() - started) / 1000)
    if (config.accessLog) console.log(JSON.stringify({ t: new Date().toISOString(), id: requestId, method: req.method, path: url.pathname, status, ms: Date.now() - started, code }))
  }
})

server.listen(PORT, config.host, () => console.log(`萝卜BBS API 已启动: http://${config.host}:${PORT}`))

function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true
  const deadline = setTimeout(() => { console.warn(`[server] ${signal} 等待在途请求超时，强制退出`); process.exit(0) }, config.shutdownTimeoutMs)
  const finish = () => {
    if (inFlight > 0) return
    clearTimeout(deadline)
    try { D.close() } catch (e) {}
    Redis.close()
    console.log(`[server] ${signal} 已关闭`)
    process.exit(0)
  }
  server.close(finish)
  const poll = setInterval(() => { if (inFlight <= 0) { clearInterval(poll); finish() } }, 100)
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

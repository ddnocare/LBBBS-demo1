const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..', '..')
const read = p => fs.readFileSync(path.join(root, p), 'utf8')

test('design.css exports shared buttons and status pills', () => {
  const css = read('web/design.css')
  assert.match(css, /\.ui-btn--primary/)
  assert.match(css, /\.ui-btn--ghost/)
  assert.match(css, /\.ui-btn--danger/)
  assert.match(css, /\.ui-pill--success/)
  assert.match(css, /\.ui-pill--warning/)
  assert.match(css, /\.ui-pill--danger/)
})

test('icons.svg contains the core icon set', () => {
  const svg = read('web/icons.svg')
  for (const name of ['home', 'search', 'cart', 'heart', 'user', 'service', 'message', 'arrow', 'close']) {
    assert.ok(svg.includes(`id="i-${name}"`), `missing icon ${name}`)
  }
})

test('index.html loads design.css and design.js', () => {
  const html = read('web/index.html')
  assert.match(html, /design\.css/)
  assert.match(html, /design\.js/)
})

test('index.html keeps phone preview behind ?view=phone', () => {
  const html = read('web/index.html')
  assert.match(html, /get\('view'\).*'phone'/)
  assert.match(html, /desktop\.js/)
  assert.match(html, /desktop\.css/)
})

test('desktop.js defines home, category and cases views', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.home\s*=/)
  assert.match(js, /views\.category\s*=/)
  assert.match(js, /views\.cases\s*=/)
  assert.match(js, /window\.Desktop/)
})

test('desktop detail renders decision modules', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.detail\s*=/)
  assert.match(js, /尺寸示意/)
  assert.match(js, /材质工艺/)
  assert.match(js, /配送与安装/)
  assert.match(js, /openCartDrawer/)
})

test('desktop community uses feed cards', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.community\s*=/)
  assert.match(js, /views\.post\s*=/)
  assert.match(js, /feed-grid/)
  assert.match(js, /post-hero/)
})

test('admin ui exposes dialog, drawer and status pill helpers', () => {
  const js = read('web/admin/ui.js')
  assert.match(js, /statusPill/)
  assert.match(js, /openDialog/)
  assert.match(js, /openDrawer/)
  assert.match(js, /filterBar/)
  assert.match(js, /listToolbar/)
  assert.match(js, /listState/)
  assert.match(js, /pager/)
  assert.match(js, /function esc/)
})

test('native prompts are replaced and config center is wired across three clients', () => {
  const admin = read('web/admin/admin.js')
  const desktop = read('web/desktop.js')
  const index = read('server/index.js')
  const app = read('app.js')
  const api = read('utils/api.js')
  const configPage = read('utils/config.js')
  assert.doesNotMatch(admin, /window\.prompt/)
  assert.doesNotMatch(desktop, /window\.prompt/)
  assert.match(desktop, /askText/)
  assert.match(index, /GET \/api\/config/)
  assert.match(index, /POST \/api\/admin\/config/)
  assert.match(app, /api\.config\(\)/)
  assert.match(api, /function config\(\)/)
  assert.match(configPage, /lb-config/)
  assert.match(admin, /运营配置/)
})

test('products support batch update', () => {
  const js = read('web/admin/admin.js')
  assert.match(js, /data-act="batch/)
  assert.match(js, /admin\/products\/.*\/status/)
})

test('destructive clear actions require confirmation', () => {
  const web = read('web/app.js')
  const mini = read('pages/mine/mine.js')
  assert.match(web, /confirm\(/)
  assert.match(mini, /wx\.showModal/)
})

test('mini program icon map exports core icons', () => {
  const js = read('utils/icons.js')
  for (const name of ['cart', 'heart', 'search', 'service', 'message', 'home', 'user']) {
    assert.match(js, new RegExp(`${name}\\s*:`))
  }
  assert.match(js, /data:image\/svg\+xml/)
})

test('admin.css overrides the global phone brand badge styles', () => {
  const css = read('web/admin/admin.css')
  assert.match(css, /\.sidebar\s+\.brand\s*\{[^}]*width\s*:\s*auto/)
  assert.match(css, /\.sidebar\s+\.brand\s*\{[^}]*background\s*:\s*transparent/)
  assert.match(css, /\.sidebar\s+\.brand\s*\{[^}]*border-radius\s*:\s*0/)
})

test('desktop customer loop covers all core pages', () => {
  const js = read('web/desktop.js')
  for (const page of ['category', 'cases', 'case', 'community', 'post', 'detail', 'search', 'favorites', 'cart', 'checkout', 'orders', 'order', 'messages', 'addresses', 'service', 'profile', 'inquiries']) {
    assert.match(js, new RegExp(`views\\.${page}\\s*=`), `missing view ${page}`)
  }
})

test('category page sources filters from server instead of local data', () => {
  const js = read('pages/category/category.js')
  assert.doesNotMatch(js, /require\(['"]\.\.\/\.\.\/data\/data['"]\)/)
  assert.match(js, /api\.filters/)
  assert.match(js, /api\.categories/)
})

test('orders and app no longer depend on local product catalog', () => {
  const orders = read('pages/orders/orders.js')
  const appJs = read('app.js')
  assert.doesNotMatch(orders, /data\/data/)
  assert.doesNotMatch(appJs, /data\/data/)
})

test('every desktop button declares a page or action', () => {
  const js = read('web/desktop.js')
  const buttons = js.match(/<button\b[^>]*>/g) || []
  assert.ok(buttons.length > 0)
  const dead = buttons.filter(b => !/data-(page|act)=/.test(b))
  assert.deepEqual(dead, [])
})

test('every desktop data-page has a matching view', () => {
  const js = read('web/desktop.js')
  const pages = [...js.matchAll(/data-page="([^"]+)"/g)].map(m => m[1]).filter(p => !p.includes('${'))
  const views = [...js.matchAll(/views\.([a-zA-Z]+)\s*=/g)].map(m => m[1])
  const missing = [...new Set(pages)].filter(p => !views.includes(p))
  assert.deepEqual(missing, [])
})

test('every desktop data-act has a matching handler', () => {
  const js = read('web/desktop.js')
  const acts = [...js.matchAll(/data-act="([^"]+)"/g)].map(m => m[1])
  const formFields = [...js.matchAll(/<(?:input|textarea)\b[^>]*data-act="([^"]+)"/g)].map(m => m[1])
  const handled = [...js.matchAll(/(?:act|a) === '([^']+)'/g)].map(m => m[1])
  const missing = [...new Set(acts)].filter(a => !formFields.includes(a) && !handled.includes(a))
  assert.deepEqual(missing, [])
})

test('customer and admin sessions use isolated storage keys', () => {
  const js = read('web/gateway.js')
  assert.match(js, /lb-admin-token/)
  assert.match(js, /lb-customer-token/)
})

test('admin covers operations modules', () => {
  const js = read('web/admin/admin.js')
  for (const key of ['categories', 'homepage', 'aftersales', 'reviews', 'coupons', 'points']) {
    assert.match(js, new RegExp(`key:\\s*'${key}'`))
  }
  assert.match(js, /AdminUI\.listToolbar/)
  assert.match(js, /AdminUI\.listState\('loading'\)/)
  assert.match(js, /AdminUI\.listState\('error'/)
  assert.match(js, /AdminUI\.pager/)
  assert.match(js, /id="cextra"/)
  assert.match(js, /api\/admin\/points-rules/)
})

test('web app templates escape untrusted dynamic fields', () => {
  const js = read('web/app.js')
  assert.match(js, /const productCard = p =>/)
  assert.match(js, /data-code="\$\{esc\(p\.code\)\}"/)
  assert.match(js, /order-no">\$\{esc\(o\.no\)\}/)
  assert.match(js, /class="n">\$\{esc\(p\.code\)\}\$\{esc\(p\.name\)\}/)
})

test('deployment passes full payment gateway configuration into the API container', () => {
  const compose = read('docker-compose.yml')
  const example = read('.env.example')
  for (const key of ['LB_OPS_TOKEN', 'LB_PAY_GATEWAY', 'LB_WECHAT_APPID', 'LB_WECHAT_MCH_ID', 'LB_WECHAT_PRIVATE_KEY', 'LB_WECHAT_CERT_SERIAL', 'LB_WECHAT_PAY_CERT', 'LB_WECHAT_API_V3_KEY', 'LB_WECHAT_NOTIFY_URL', 'LB_REDIS_MAXMEMORY_POLICY']) {
    assert.match(compose, new RegExp(key))
    assert.match(example, new RegExp(key))
  }
  assert.match(compose, /maxmemory-policy \$\{LB_REDIS_MAXMEMORY_POLICY:-noeviction\}/)
})

test('repository pins Node version and dependencies for reproducible CI', () => {
  assert.equal(read('.nvmrc').trim(), '22.11.0')
  assert.ok(fs.existsSync(path.join(root, 'package-lock.json')))
  const workflow = read('.github/workflows/ci.yml')
  assert.match(workflow, /node-version-file: \.nvmrc/)
  assert.match(workflow, /npm ci/)
  assert.match(workflow, /npm test/)
  assert.match(workflow, /npm run backup:drill/)
  assert.match(read('Dockerfile'), /FROM node:22\.11\.0-alpine/)
})

test('gateways expose points rules management', () => {
  const web = read('web/gateway.js')
  const mini = read('utils/api.js')
  assert.match(web, /pointsRules/)
  assert.match(web, /savePointsRules/)
  assert.match(web, /setCouponStatus/)
  assert.match(mini, /pointsRules/)
  assert.match(mini, /savePointsRules/)
  assert.match(mini, /setCouponStatus/)
})

test('checkout uses usable coupons and server point rules', () => {
  const desktop = read('web/desktop.js')
  const phone = read('web/app.js')
  assert.match(desktop, /x\.usable === true/)
  assert.doesNotMatch(desktop, /coupons\.filter\(x => x\.status/)
  assert.match(desktop, /state\.wallet\.rules/)
  assert.match(desktop, /rules\.useDivisor/)
  assert.match(phone, /state\.walletRules/)
  assert.match(phone, /rules\.useDivisor/)
  assert.doesNotMatch(phone, /100 积分抵/)
})

test('admin escapes dynamic content and exposes operational controls', () => {
  const js = read('web/admin/admin.js')
  assert.match(js, /const E = AdminUI\.esc/)
  assert.match(js, /\$\{E\(/)
  assert.match(js, /id="bLink"/)
  assert.doesNotMatch(js, /link: 'category'/)
  assert.match(js, /admin\/coupons\/\$\{[^}]+\}\/status/)
  assert.match(js, /window\.confirm/)
})

test('desktop covers notice detail and aftersales progress', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.notice\s*=/)
  assert.match(js, /views\.aftersales\s*=/)
  assert.match(js, /content\('banner'\)/)
})

test('mini program registers aftersales and notice pages', () => {
  const app = read('app.json')
  assert.match(app, /pages\/aftersales\/aftersales/)
  assert.match(app, /pages\/notice\/notice/)
  assert.match(app, /pages\/merchant\/aftersales\/aftersales/)
  const mine = read('pages/mine/mine.wxml')
  assert.doesNotMatch(mine, /\{\{item\.mark\}\}/)
})

test('mini program uses role-isolated sessions and configured API base', () => {
  const api = read('utils/api.js')
  assert.match(api, /lb-customer-token/)
  assert.match(api, /lb-admin-token/)
  assert.match(api, /requestWithRole/)
  assert.match(api, /setApiBase/)
  assert.match(api, /PRESETS/)
})

test('mini merchant console covers products categories and aftersales', () => {
  const product = read('pages/merchant/product.js')
  const afterSales = read('pages/merchant/aftersales/aftersales.js')
  const orders = read('pages/merchant/orders.js')
  assert.match(product, /api\.adminProducts/)
  assert.match(product, /api\.saveProduct/)
  assert.match(product, /api\.setProductStatus/)
  assert.match(product, /api\.categories\(true\)/)
  assert.match(product, /api\.saveCategory/)
  assert.match(product, /api\.setCategoryStatus/)
  assert.match(afterSales, /api\.updateAfterSale/)
  assert.doesNotMatch(orders, /payments\/\$\{[^}]+\}\/refund/)
})

test('login does not expose verification codes', () => {
  const mini = read('pages/login/login.js')
  const desktop = read('web/desktop.js')
  const phone = read('web/app.js')
  assert.doesNotMatch(mini, /devCode/)
  assert.doesNotMatch(desktop, /验证码：\$\{r\.devCode\}/)
  assert.doesNotMatch(phone, /state\.smsCode = r\.devCode/)
})

test('web gateway bootstrap uses customer token for customer data', () => {
  const gateway = read('web/gateway.js')
  assert.match(gateway, /function requestAs/)
  assert.match(gateway, /customerRequest\('GET', '\/api\/orders'\)/)
  assert.doesNotMatch(gateway, /request\('GET', '\/api\/orders'\)/)
})

test('web preview waits for server before changing local state', () => {
  const phone = read('web/app.js')
  const desktop = read('web/desktop.js')
  assert.match(phone, /gw\('profile'\)\.then\(p => \{[\s\S]{0,160}state\.logged = true/)
  assert.doesNotMatch(phone, /state\.favorites = state\.favorites\.filter[\s\S]{0,80}gw\('removeFavorite'/)
  assert.match(phone, /demoRetry[^\n]*bootstrap\(\)/)
  assert.match(desktop, /loadError/)
  assert.match(desktop, /retry-load/)
})

test('mini pages use server data and shared loading states', () => {
  const helper = read('utils/ui-state.js')
  const detail = read('pages/detail/detail.js')
  const index = read('pages/index/index.js')
  const cart = read('pages/cart/cart.js')
  const orders = read('pages/orders/orders.js')
  assert.match(helper, /function setStatus/)
  assert.match(detail, /UI\.setStatus/)
  assert.doesNotMatch(detail, /require\('\.\.\/\.\.\/data\/data'\)/)
  assert.match(index, /UI\.setStatus/)
  assert.doesNotMatch(index, /require\('\.\.\/\.\.\/data\/data'\)/)
  assert.match(cart, /UI\.setStatus/)
  assert.doesNotMatch(cart, /app\.globalData\.cart\[code\]/)
  assert.doesNotMatch(orders, /模拟支付/)
  assert.match(orders, /确认支付/)
})

test('merchant passwords are stored hashed', () => {
  const db = read('server/db.js')
  const services = read('server/services.js')
  assert.match(db, /hashPassword\('123456'\)/)
  assert.match(db, /isHashed/)
  assert.match(services, /verifyPassword\(password, a\.password\)/)
  assert.doesNotMatch(services, /a\.password !== password/)
})

test('admin operation details are closed loop', () => {
  const admin = read('web/admin/admin.js')
  const logic = read('server/logic.js')
  const routes = read('server/index.js')
  assert.match(admin, /data-act="read-message"/)
  assert.match(admin, /data-act="read-all"/)
  assert.match(admin, /data-act="clear-messages"/)
  assert.match(admin, /id="closeChat"/)
  assert.match(admin, /确认对支付单/)
  assert.match(admin, /data-coupon-edit/)
  assert.match(admin, /id="cancelCouponEdit"/)
  assert.match(logic, /function saveCoupon/)
  assert.match(routes, /POST \/api\/admin\/coupons\/:id/)
})

test('audit results notify authors', () => {
  const logic = read('server/logic.js')
  assert.match(logic, /话题审核结果/)
  assert.match(logic, /评价审核结果/)
  assert.match(logic, /insertMessage\(ROLE\.CUSTOMER, row\.author_id/)
  assert.match(logic, /insertMessage\(ROLE\.CUSTOMER, row\.account_id/)
})

test('customer service exposes rating after session closes', () => {
  const js = read('pages/service/service.js')
  const wxml = read('pages/service/service.wxml')
  assert.match(js, /status: d\.status \|\| 'OPEN'/)
  assert.match(wxml, /status === 'CLOSED' && !rated/)
  assert.match(wxml, /本次客服会话已结束/)
})

test('deployment config externalizes database backend and redis', () => {
  const config = read('server/config.js')
  const redis = read('server/redis.js')
  const index = read('server/index.js')
  const compose = read('docker-compose.yml')
  const env = read('.env.example')
  const contracts = read('shared/contracts.js')
  assert.match(config, /LB_DB_PATH/)
  assert.match(config, /REDIS_URL/)
  assert.match(config, /LB_CORS_ORIGIN/)
  assert.match(config, /LB_SESSION_TTL_MS/)
  assert.match(redis, /function status/)
  assert.match(redis, /function allow/)
  assert.match(index, /GET \/api\/health/)
  assert.match(index, /POST \/api\/admin\/backup/)
  assert.match(index, /SIGTERM/)
  assert.match(compose, /redis:/)
  assert.match(compose, /healthcheck/)
  assert.doesNotMatch(env, /LB_PAY_SECRET=change-me/)
  assert.match(env, /LB_PAY_SECRET=/)
  assert.match(contracts, /rate\.limit/)
})

test('security hardening blocks forged login, price tampering and source leakage', () => {
  const index = read('server/index.js')
  const services = read('server/services.js')
  const payments = read('server/payments.js')
  const logic = read('server/logic.js')
  const app = read('web/app.js')
  const gateway = read('web/gateway.js')
  const api = read('utils/api.js')
  assert.match(index, /body\.openid/)
  assert.match(index, /STATIC_ROOT_ALIASES/)
  assert.doesNotMatch(services, /paymentSignature/)
  assert.match(services, /ORDER_STATUS\.UNPAID/)
  assert.match(payments, /includeSignature/)
  assert.match(logic, /crypto\.randomInt\(100000/)
  assert.match(logic, /attempts/)
  assert.match(app, /esc\(NOTICES\[0\] \|\| ''\)/)
  assert.match(gateway, /async function logout/)
  assert.match(api, /async function logout/)
})

test('dashboard supports range filtering and CSV export', () => {
  const admin = read('web/admin/admin.js')
  const services = read('server/services.js')
  assert.match(admin, /dashboardRange/)
  assert.match(admin, /id="dashRange"/)
  assert.match(admin, /data-act="export-dashboard"/)
  assert.match(admin, /dashboard-\$\{d\.range\}\.csv/)
  assert.match(services, /\['7d', '30d', '90d', 'all'\]/)
  assert.match(services, /trend/)
})

test('homepage config manages notices inline', () => {
  const admin = read('web/admin/admin.js')
  assert.match(admin, /id="saveNotice"/)
  assert.match(admin, /data-notice-key/)
  assert.match(admin, /\/api\/content\/\$\{b\.dataset\.id\}\/status/)
})

test('material guide reads server content', () => {
  const js = read('pages/material/material.js')
  const wxml = read('pages/material/material.wxml')
  assert.match(js, /api\.content\('material'\)/)
  assert.match(js, /UI\.setStatus/)
  assert.doesNotMatch(js, /require\('\.\.\/\.\.\/data\/data'\)/)
  assert.match(wxml, /status === 'error'/)
})

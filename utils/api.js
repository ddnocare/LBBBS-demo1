const ENV = wx.getStorageSync('lb-api-env') || 'dev'
const PRESETS = {
  dev: 'http://127.0.0.1:9124',
  staging: 'https://staging.example.invalid',
  prod: 'https://api.example.invalid'
}
let BASE = wx.getStorageSync('lb-api-base') || PRESETS[ENV] || PRESETS.dev

function setApiBase(url) { BASE = String(url || '').replace(/\/$/, ''); wx.setStorageSync('lb-api-base', BASE) }
function setApiEnv(env) { wx.setStorageSync('lb-api-env', env); BASE = wx.getStorageSync('lb-api-base') || PRESETS[env] || PRESETS.dev }

const CUSTOMER_TOKEN_KEY = 'lb-customer-token'
const MERCHANT_TOKEN_KEY = 'lb-admin-token'
const ROLE_KEY = 'lb-role'

function getRole() { return wx.getStorageSync(ROLE_KEY) || 'customer' }
function setRole(r) { wx.setStorageSync(ROLE_KEY, r || 'customer') }
function tokenKey(role) { return role === 'merchant' ? MERCHANT_TOKEN_KEY : CUSTOMER_TOKEN_KEY }
function getToken(role) { return wx.getStorageSync(tokenKey(role || getRole())) || '' }
function setToken(t, role) {
  const r = role || getRole()
  wx.setStorageSync(tokenKey(r), t)
  setRole(r)
}
function clearToken(role) { wx.removeStorageSync(tokenKey(role || getRole())) }
async function logout(role) {
  const r = role || getRole()
  const token = getToken(r)
  if (token) {
    try { await requestWithRole(r, 'POST', '/api/logout', {}) } catch (e) {}
  }
  clearToken(r)
  if (r === 'merchant') setRole('customer')
}

function requestWithRole(role, method, path, body) {
  return new Promise((resolve, reject) => {
    const header = { 'Content-Type': 'application/json' }
    const token = getToken(role)
    if (token) header.Authorization = 'Bearer ' + token
    wx.request({
      url: BASE + path,
      method,
      data: body || {},
      header,
      success(res) {
        const d = res.data
        if (d && d.ok) return resolve(d.data)
        const code = d && d.error && d.error.code
        if (code && code.indexOf('auth.') === 0) clearToken(role)
        const err = new Error((d && d.error && d.error.message) || '请求失败')
        err.code = code
        reject(err)
      },
      fail(e) { const err = new Error('网络请求失败，请检查服务是否启动'); err.code = 'network.error'; reject(err) }
    })
  })
}
function request(method, path, body) { return requestWithRole(getRole(), method, path, body) }
const qs = params => '?' + Object.keys(params || {}).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&')

function ensureCustomer() {
  if (getToken('customer')) return Promise.resolve()
  let openid = wx.getStorageSync('lb-openid')
  if (!openid) { openid = 'mini-' + Date.now() + '-' + Math.random().toString(36).slice(2); wx.setStorageSync('lb-openid', openid) }
  return requestWithRole('customer', 'POST', '/api/auth/customer', { openid, name: wx.getStorageSync('lb-nickname') || '萝卜用户' })
    .then(d => { setToken(d.token, 'customer'); return d })
}

function loginCustomer() {
  let openid = wx.getStorageSync('lb-openid')
  if (!openid) { openid = 'mini-' + Date.now() + '-' + Math.random().toString(36).slice(2); wx.setStorageSync('lb-openid', openid) }
  return requestWithRole('customer', 'POST', '/api/auth/customer', { openid, name: '萝卜用户' }).then(d => {
    setToken(d.token, 'customer'); return d
  })
}
function loginMerchant(phone, password) {
  return requestWithRole('merchant', 'POST', '/api/auth/merchant', { phone, password }).then(d => {
    setToken(d.token, 'merchant'); return d
  })
}
function sendSmsCode(phone) { return requestWithRole('customer', 'POST', '/api/auth/sms/send', { phone }) }
function loginBySms(phone, code, name) {
  return requestWithRole('customer', 'POST', '/api/auth/sms/login', { phone, code, name }).then(d => {
    setToken(d.token, 'customer'); return d
  })
}
function profile() { return requestWithRole('customer', 'GET', '/api/me') }
function updateProfile(patch) { return requestWithRole('customer', 'PATCH', '/api/me', patch) }
function clearPersonalData() { return requestWithRole('customer', 'DELETE', '/api/me') }

function categories(all) { return request('GET', '/api/categories' + qs(all ? { all: 1 } : {})).then(d => d.list) }
function saveCategory(input) { return requestWithRole('merchant', 'POST', '/api/categories', input) }
function setCategoryStatus(c, status) { return requestWithRole('merchant', 'POST', '/api/categories/' + encodeURIComponent(c) + '/status', { status }) }
function adminProducts() { return requestWithRole('merchant', 'GET', '/api/admin/products').then(d => d.list) }
function saveProduct(input) { return requestWithRole('merchant', 'POST', '/api/admin/products', input) }
function setProductStatus(c, active) { return requestWithRole('merchant', 'POST', '/api/admin/products/' + encodeURIComponent(c) + '/status', { active }) }
function adminReviews(status) { return requestWithRole('merchant', 'GET', '/api/admin/reviews' + qs({ status: status || 'ALL' })).then(d => d.list) }
function setReviewStatus(id, status) { return requestWithRole('merchant', 'POST', '/api/admin/reviews/' + id + '/status', { status }) }
function afterSales(scope) {
  const role = scope === 'mine' ? 'customer' : 'merchant'
  return requestWithRole(role, 'GET', '/api/aftersales' + qs({ scope })).then(d => d.list)
}
function updateAfterSale(id, input) { return requestWithRole('merchant', 'POST', '/api/aftersales/' + id, input) }
function issuedCoupons() { return requestWithRole('merchant', 'GET', '/api/admin/coupons').then(d => d.list) }
function issueCoupon(input) { return requestWithRole('merchant', 'POST', '/api/coupons', input) }
function setCouponStatus(id, status) { return requestWithRole('merchant', 'POST', '/api/admin/coupons/' + id + '/status', { status }) }
function pointsRules() { return requestWithRole('merchant', 'GET', '/api/admin/points-rules').then(d => d.rules) }
function savePointsRules(input) { return requestWithRole('merchant', 'POST', '/api/admin/points-rules', input).then(d => d.rules) }
function products(filter) { return request('GET', '/api/products' + qs(filter)).then(d => d.list) }
function filters(type) { return request('GET', '/api/filters' + qs({ type })) }
function product(code) { return request('GET', '/api/products/' + encodeURIComponent(code)) }
function content(kind) { return request('GET', '/api/content/' + kind).then(d => d.list) }
function config() { return request('GET', '/api/config') }
function reviews(code) { return request('GET', '/api/reviews' + qs({ code })).then(d => d.list) }
function addReview(input) { return requestWithRole('customer', 'POST', '/api/reviews', input) }

function addresses() { return requestWithRole('customer', 'GET', '/api/addresses').then(d => d.list) }
function saveAddress(a) { return requestWithRole('customer', a.id ? 'PATCH' : 'POST', a.id ? '/api/addresses/' + a.id : '/api/addresses', a).then(d => d.list) }
function removeAddress(id) { return requestWithRole('customer', 'DELETE', '/api/addresses/' + id).then(d => d.list) }
function setDefaultAddress(id) { return requestWithRole('customer', 'POST', '/api/addresses/' + id + '/default', {}).then(d => d.list) }

function favorites() { return requestWithRole('customer', 'GET', '/api/favorites').then(d => d.list) }
function addFavorite(code) { return requestWithRole('customer', 'POST', '/api/favorites', { code }).then(d => d.list) }
function removeFavorite(code) { return requestWithRole('customer', 'DELETE', '/api/favorites' + qs({ code })).then(d => d.list) }

function footprints() { return requestWithRole('customer', 'GET', '/api/footprints').then(d => d.list) }
function addFootprint(code) { return requestWithRole('customer', 'POST', '/api/footprints', { code }).then(d => d.list) }
function removeFootprint(code) { return requestWithRole('customer', 'DELETE', '/api/footprints/' + encodeURIComponent(code)).then(d => d.list) }
function clearFootprints() { return requestWithRole('customer', 'DELETE', '/api/footprints') }

function searchHistory() { return requestWithRole('customer', 'GET', '/api/search/history').then(d => d.list) }
function addSearchHistory(keyword) { return requestWithRole('customer', 'POST', '/api/search/history', { keyword }).then(d => d.list) }
function clearSearchHistory() { return requestWithRole('customer', 'DELETE', '/api/search/history') }
function search(q) { return request('GET', '/api/search' + qs({ q })) }

function cart() { return requestWithRole('customer', 'GET', '/api/cart').then(d => d.list) }
function addCart(code, qty, color) { return requestWithRole('customer', 'POST', '/api/cart', { code, qty, color }).then(d => d.list) }
function updateCart(code, qty) { return requestWithRole('customer', 'PATCH', '/api/cart/' + encodeURIComponent(code), { qty }).then(d => d.list) }
function clearCart() { return requestWithRole('customer', 'DELETE', '/api/cart') }

function wallet() { return requestWithRole('customer', 'GET', '/api/wallet') }
function inquiriesMine() { return requestWithRole('customer', 'GET', '/api/inquiries/mine').then(d => d.list) }
function addInquiry(text, source) { return requestWithRole('customer', 'POST', '/api/inquiries', { text, source }) }
function removeInquiry(id) { return requestWithRole('customer', 'DELETE', '/api/inquiries/mine/' + id).then(d => d.list) }
function inquiries() { return requestWithRole('merchant', 'GET', '/api/inquiries').then(d => d.list) }
function replyInquiry(id, reply) { return requestWithRole('merchant', 'POST', '/api/inquiries/' + id + '/reply', { reply }) }
function closeInquiry(id) { return requestWithRole('merchant', 'POST', '/api/inquiries/' + id + '/close', {}) }

function messages() { return requestWithRole('customer', 'GET', '/api/messages').then(d => d.list) }
function readMessage(id) { return requestWithRole('customer', 'POST', '/api/messages/read', { id }) }
function readAllMessages() { return requestWithRole('customer', 'POST', '/api/messages/read-all', {}) }
function clearMessages() { return requestWithRole('customer', 'DELETE', '/api/messages') }
function unreadCount() { return requestWithRole('customer', 'GET', '/api/messages/unread-count') }

function chatMessages(sessionId) { return requestWithRole('customer', 'GET', sessionId ? '/api/chat/sessions/' + sessionId + '/messages' : '/api/chat/messages') }
function sendChat(content, productCode) { return requestWithRole('customer', 'POST', '/api/chat/messages', { content, productCode }) }
function chatSessions() { return requestWithRole('merchant', 'GET', '/api/chat/sessions').then(d => d.list) }
function replyChat(sessionId, content) { return requestWithRole('merchant', 'POST', '/api/chat/sessions/' + sessionId + '/reply', { content }) }
function closeChat(sessionId) { return requestWithRole('merchant', 'POST', '/api/chat/sessions/' + sessionId + '/close', {}) }
function rateChat(rating) { return requestWithRole('customer', 'POST', '/api/chat/rate', { rating }) }

function posts(filter) { return request('GET', '/api/posts' + qs(filter)).then(d => d.list) }
function post(id) { return request('GET', '/api/posts/' + id) }
function createPost(input) { return requestWithRole('customer', 'POST', '/api/posts', input) }
function likePost(id) { return requestWithRole('customer', 'POST', '/api/posts/' + id + '/like', {}) }
function comments(id) { return request('GET', '/api/posts/' + id + '/comments').then(d => d.list) }
function addComment(id, body) { return requestWithRole('customer', 'POST', '/api/posts/' + id + '/comments', { body }) }

function orders(filter) { return requestWithRole('customer', 'GET', '/api/orders' + qs(filter)) }
function order(no) { return requestWithRole('customer', 'GET', '/api/orders/' + encodeURIComponent(no)) }
function submitOrder(payload) { return requestWithRole('customer', 'POST', '/api/orders', payload) }
function advanceOrder(no, to) { return requestWithRole('customer', 'POST', '/api/orders/' + encodeURIComponent(no) + '/advance', { to }) }
function afterSale(no) { return requestWithRole('customer', 'POST', '/api/orders/' + encodeURIComponent(no) + '/aftersale', {}) }
function ensurePayment(no) { return requestWithRole('customer', 'POST', '/api/orders/' + encodeURIComponent(no) + '/payment', {}) }
function pay(paymentId) { return requestWithRole('customer', 'POST', '/api/payments/' + paymentId + '/pay', {}) }
function cancelPay(paymentId) { return requestWithRole('customer', 'POST', '/api/payments/' + paymentId + '/cancel', {}) }
function refund(paymentId) { return requestWithRole('merchant', 'POST', '/api/payments/' + paymentId + '/refund', {}) }
function getBase() { return BASE }
function dashboard() { return requestWithRole('merchant', 'GET', '/api/dashboard') }
function updateProduct(code, patch) { return requestWithRole('merchant', 'POST', '/api/products/' + encodeURIComponent(code) + '/update', patch) }

module.exports = {
  getBase, setApiBase, setApiEnv, getToken, setToken, clearToken, logout, getRole, setRole, request, requestWithRole, ensureCustomer,
  loginCustomer, loginMerchant, sendSmsCode, loginBySms, profile, updateProfile, clearPersonalData,
  categories, saveCategory, setCategoryStatus, adminProducts, saveProduct, setProductStatus,
  adminReviews, setReviewStatus, afterSales, updateAfterSale, issuedCoupons, issueCoupon, setCouponStatus,
  pointsRules, savePointsRules,
  products, filters, product, content, config, reviews, addReview,
  addresses, saveAddress, removeAddress, setDefaultAddress,
  favorites, addFavorite, removeFavorite,
  footprints, addFootprint, removeFootprint, clearFootprints,
  searchHistory, addSearchHistory, clearSearchHistory, search,
  cart, addCart, updateCart, clearCart, wallet,
  inquiriesMine, addInquiry, removeInquiry, inquiries, replyInquiry, closeInquiry,
  messages, readMessage, readAllMessages, clearMessages, unreadCount,
  chatMessages, sendChat, chatSessions, replyChat, closeChat, rateChat,
  posts, post, createPost, likePost, comments, addComment,
  orders, order, submitOrder, advanceOrder, afterSale, ensurePayment, pay, cancelPay, refund,
  dashboard, updateProduct
}

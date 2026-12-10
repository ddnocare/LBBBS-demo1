(function () {
  const API = window.LB_API_BASE || location.origin

  function getRole() { return sessionStorage.getItem('lb-role') || 'customer' }
  function tokenKey(role) { return role === 'merchant' ? 'lb-admin-token' : 'lb-customer-token' }
  function getToken(role) { return sessionStorage.getItem(tokenKey(role || getRole())) || '' }
  function setToken(t, role) {
    const r = role || getRole()
    sessionStorage.setItem(tokenKey(r), t)
    sessionStorage.setItem('lb-role', r)
  }
  function setRole(r) { sessionStorage.setItem('lb-role', r) }
  async function logout(role) {
    const r = role || getRole()
    const token = getToken(r)
    if (token) {
      try { await requestAs(r, 'POST', '/api/logout', {}) } catch (e) {}
    }
    sessionStorage.removeItem(tokenKey(r))
    if (r === 'merchant') setRole('customer')
  }
  function clearToken(role) { sessionStorage.removeItem(tokenKey(role || getRole())) }

  async function requestAs(role, method, path, body) {
    const headers = { 'Content-Type': 'application/json' }
    const token = getToken(role)
    if (token) headers.Authorization = 'Bearer ' + token
    const res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    let data
    try { data = await res.json() } catch (e) { data = { ok: false, error: { code: 'internal.error', message: e.message } } }
    if (!data.ok) {
      const code = data.error && data.error.code
      if (code && code.indexOf('auth.') === 0) clearToken(role)
      const err = new Error((data.error && data.error.message) || '请求失败')
      err.code = code
      throw err
    }
    return data.data
  }
  function request(method, path, body) { return requestAs(getRole(), method, path, body) }
  const qs = params => '?' + new URLSearchParams(params || {})
  const maybe = p => p.catch(() => null)

  async function loginCustomer(openid, name) {
    const d = await request('POST', '/api/auth/customer', { openid, name })
    setToken(d.token, d.role); return d
  }
  async function loginMerchant(phone, password) {
    const d = await request('POST', '/api/auth/merchant', { phone, password })
    setToken(d.token, d.role); return d
  }
  async function sendSmsCode(phone) { return request('POST', '/api/auth/sms/send', { phone }) }
  async function loginBySms(phone, code, name) {
    const d = await request('POST', '/api/auth/sms/login', { phone, code, name })
    setToken(d.token, d.role); return d
  }
  async function profile() { return request('GET', '/api/me') }
  async function updateProfile(patch) { return request('PATCH', '/api/me', patch) }
  async function clearPersonalData() { return request('DELETE', '/api/me') }

  async function bootstrap() {
    const role = getRole()
    if (!getToken('customer')) {
      const openid = sessionStorage.getItem('lb-openid') || ('web-' + Math.random().toString(36).slice(2))
      sessionStorage.setItem('lb-openid', openid)
      await loginCustomer(openid, '访客客户')
      if (getRole() !== 'customer') setRole('customer')
    }
    const customerRequest = (method, path) => requestAs('customer', method, path)
    const [products, orders, messages, wallet, favorites, footprints, history, cart, addresses, inquiries, posts] = await Promise.all([
      customerRequest('GET', '/api/products'),
      customerRequest('GET', '/api/orders'),
      customerRequest('GET', '/api/messages'),
      maybe(customerRequest('GET', '/api/wallet')),
      maybe(customerRequest('GET', '/api/favorites')),
      maybe(customerRequest('GET', '/api/footprints')),
      maybe(customerRequest('GET', '/api/search/history')),
      maybe(customerRequest('GET', '/api/cart')),
      maybe(customerRequest('GET', '/api/addresses')),
      maybe(customerRequest('GET', '/api/inquiries/mine')),
      maybe(customerRequest('GET', '/api/posts'))
    ])
    const cases = await maybe(customerRequest('GET', '/api/content/case'))
    const notices = await maybe(customerRequest('GET', '/api/content/notice'))
    const config = await maybe(request('GET', '/api/config'))
    return {
      role,
      config: config || {},
      products: products.list,
      orders: orders.list,
      messages: messages.list,
      wallet, 
      favorites: favorites ? favorites.list : [],
      footprints: footprints ? footprints.list : [],
      searchHistory: history ? history.list : [],
      cart: cart ? cart.list : [],
      addresses: addresses ? addresses.list : [],
      inquiries: inquiries ? inquiries.list : [],
      posts: posts ? posts.list : [],
      cases: cases ? cases.list : [],
      notices: notices ? notices.list : []
    }
  }

  function toOrderPayload(order) {
    return {
      items: order.items.map(it => ({ p: it.p, qty: it.qty, color: it.color })),
      address: order.address, pay: order.pay, remark: order.remark,
      couponId: order.couponId || null, usePoints: !!order.usePoints
    }
  }

  async function submitOrder(order) { return request('POST', '/api/orders', toOrderPayload(order)) }
  async function ensurePayment(orderNo) { return request('POST', `/api/orders/${orderNo}/payment`, {}) }
  async function pay(paymentId, opts) { return request('POST', `/api/payments/${paymentId}/pay`, opts || {}) }
  async function cancelPay(paymentId) { return request('POST', `/api/payments/${paymentId}/cancel`, {}) }
  async function advanceOrder(no, to) { return request('POST', `/api/orders/${no}/advance`, { to }) }
  async function applyAfterSale(no) { return request('POST', `/api/orders/${no}/aftersale`, {}) }

  async function messages() { return (await request('GET', '/api/messages')).list }
  async function readMessage(id) { return request('POST', '/api/messages/read', { id }) }
  async function readAllMessages() { return request('POST', '/api/messages/read-all', {}) }
  async function clearMessages() { return request('DELETE', '/api/messages') }
  async function unreadCount() { return request('GET', '/api/messages/unread-count') }

  async function categories(all) { return (await request('GET', '/api/categories' + qs(all ? { all: 1 } : {}))).list }
  async function saveCategory(input) { return request('POST', '/api/categories', input) }
  async function setCategoryStatus(c, status) { return request('POST', `/api/categories/${encodeURIComponent(c)}/status`, { status }) }
  async function adminProducts() { return (await request('GET', '/api/admin/products')).list }
  async function saveProduct(input) { return request('POST', '/api/admin/products', input) }
  async function setProductStatus(c, active) { return request('POST', `/api/admin/products/${encodeURIComponent(c)}/status`, { active }) }
  async function adminReviews(status) { return (await request('GET', '/api/admin/reviews' + qs({ status: status || 'ALL' }))).list }
  async function setReviewStatus(id, status) { return request('POST', `/api/admin/reviews/${id}/status`, { status }) }
  async function afterSales(scope) { return (await request('GET', '/api/aftersales' + qs({ scope }))).list }
  async function updateAfterSale(id, input) { return request('POST', `/api/aftersales/${id}`, input) }
  async function issuedCoupons() { return (await request('GET', '/api/admin/coupons')).list }
  async function issueCoupon(input) { return request('POST', '/api/coupons', input) }
  async function setCouponStatus(id, status) { return request('POST', `/api/admin/coupons/${id}/status`, { status }) }
  async function pointsRules() { return (await request('GET', '/api/admin/points-rules')).rules }
  async function savePointsRules(input) { return (await request('POST', '/api/admin/points-rules', input)).rules }

  async function orders(filter) { return request('GET', '/api/orders' + qs(filter)) }
  async function order(no) { return request('GET', '/api/orders/' + encodeURIComponent(no)) }
  async function inquiries() { return (await request('GET', '/api/inquiries')).list }
  async function myInquiries() { return (await request('GET', '/api/inquiries/mine')).list }
  async function addInquiry(text, source) { return request('POST', '/api/inquiries', { text, source }) }
  async function replyInquiry(id, reply) { return request('POST', `/api/inquiries/${id}/reply`, { reply }) }
  async function closeInquiry(id) { return request('POST', `/api/inquiries/${id}/close`, {}) }
  async function removeInquiry(id) { return (await request('DELETE', `/api/inquiries/mine/${id}`)).list }
  async function dashboard() { return request('GET', '/api/dashboard') }
  async function updateProduct(code, patch) { return request('POST', `/api/products/${code}/update`, patch) }

  async function addresses() { return (await request('GET', '/api/addresses')).list }
  async function saveAddress(a) { return (await request(a.id ? 'PATCH' : 'POST', a.id ? `/api/addresses/${a.id}` : '/api/addresses', a)).list }
  async function removeAddress(id) { return (await request('DELETE', `/api/addresses/${id}`)).list }
  async function setDefaultAddress(id) { return (await request('POST', `/api/addresses/${id}/default`, {})).list }

  async function favorites() { return (await request('GET', '/api/favorites')).list }
  async function addFavorite(code) { return (await request('POST', '/api/favorites', { code })).list }
  async function removeFavorite(code) { return (await request('DELETE', '/api/favorites' + qs({ code }))).list }

  async function footprints() { return (await request('GET', '/api/footprints')).list }
  async function addFootprint(code) { return (await request('POST', '/api/footprints', { code })).list }
  async function removeFootprint(code) { return (await request('DELETE', `/api/footprints/${code}`)).list }
  async function clearFootprints() { return request('DELETE', '/api/footprints') }

  async function searchHistory() { return (await request('GET', '/api/search/history')).list }
  async function addSearchHistory(keyword) { return (await request('POST', '/api/search/history', { keyword })).list }
  async function clearSearchHistory() { return request('DELETE', '/api/search/history') }
  async function search(q) { return request('GET', '/api/search' + qs({ q })) }

  async function cart() { return (await request('GET', '/api/cart')).list }
  async function addCart(code, qty, color) { return (await request('POST', '/api/cart', { code, qty, color })).list }
  async function updateCart(code, qty) { return (await request('PATCH', `/api/cart/${code}`, { qty })).list }
  async function clearCart() { return request('DELETE', '/api/cart') }

  async function wallet() { return request('GET', '/api/wallet') }
  async function coupons() { return (await request('GET', '/api/coupons')).list }
  async function pointLedger() { return (await request('GET', '/api/points/ledger')).list }

  async function chatSessions() { return (await request('GET', '/api/chat/sessions')).list }
  async function chatMessages(sessionId) { return request('GET', sessionId ? `/api/chat/sessions/${sessionId}/messages` : '/api/chat/messages') }
  async function sendChat(content, productCode) { return request('POST', '/api/chat/messages', { content, productCode }) }
  async function replyChat(sessionId, content) { return request('POST', `/api/chat/sessions/${sessionId}/reply`, { content }) }
  async function closeChat(sessionId) { return request('POST', `/api/chat/sessions/${sessionId}/close`, {}) }
  async function rateChat(rating) { return request('POST', '/api/chat/rate', { rating }) }

  async function posts(filter) { return (await request('GET', '/api/posts' + qs(filter))).list }
  async function post(id) { return request('GET', `/api/posts/${id}`) }
  async function createPost(input) { return request('POST', '/api/posts', input) }
  async function likePost(id) { return request('POST', `/api/posts/${id}/like`, {}) }
  async function comments(id) { return (await request('GET', `/api/posts/${id}/comments`)).list }
  async function addComment(id, body) { return request('POST', `/api/posts/${id}/comments`, { body }) }
  async function setPostStatus(id, status) { return request('POST', `/api/posts/${id}/status`, { status }) }

  async function reviews(code) { return (await request('GET', '/api/reviews' + qs({ code }))).list }
  async function addReview(input) { return request('POST', '/api/reviews', input) }
  async function content(kind, all) { return (await request('GET', `/api/content/${kind}${qs(all ? { all: 1 } : {})}`)).list }
  async function saveContent(kind, input) { return request('POST', `/api/content/${kind}`, input) }
  async function setContentStatus(id, status) { return request('POST', `/api/content/${id}/status`, { status }) }

  window.LBGateway = {
    getToken, setToken, clearToken, logout, getRole, setRole, request, requestAs,
    categories, saveCategory, setCategoryStatus, adminProducts, saveProduct, setProductStatus,
    adminReviews, setReviewStatus, afterSales, updateAfterSale, issuedCoupons, issueCoupon, setCouponStatus,
    pointsRules, savePointsRules,
    loginCustomer, loginMerchant, sendSmsCode, loginBySms, profile, updateProfile, clearPersonalData, bootstrap,
    submitOrder, ensurePayment, pay, cancelPay, advanceOrder, applyAfterSale, orders, order,
    messages, readMessage, readAllMessages, clearMessages, unreadCount,
    inquiries, myInquiries, addInquiry, replyInquiry, closeInquiry, removeInquiry, dashboard, updateProduct,
    addresses, saveAddress, removeAddress, setDefaultAddress,
    favorites, addFavorite, removeFavorite,
    footprints, addFootprint, removeFootprint, clearFootprints,
    searchHistory, addSearchHistory, clearSearchHistory, search,
    cart, addCart, updateCart, clearCart,
    wallet, coupons, pointLedger,
    chatSessions, chatMessages, sendChat, replyChat, closeChat, rateChat,
    posts, post, createPost, likePost, comments, addComment, setPostStatus,
    reviews, addReview, content, saveContent, setContentStatus
  }
})()

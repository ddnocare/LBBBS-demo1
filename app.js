const KEY = 'luobo-bbs-mini'
const api = require('./utils/api.js')

const defaults = {
  cart: {}, favorites: [], inquiries: [], inquiryRows: [], comments: {}, reviews: {},
  orders: [], addresses: [], messages: [],
  searchHistory: [], footprints: [],
  coupons: [], points: 0, walletRules: { step: 100, useDivisor: 10 }, usedCoupon: null, usePoints: false, serviceRating: 0,
  service: [], logged: false, nickname: '萝卜用户', user: null,
  merchantStats: null, serverReady: false
}

function load() {
  try { return Object.assign({}, defaults, wx.getStorageSync(KEY) || {}) } catch (e) { return Object.assign({}, defaults) }
}
function save(data) {
  try { wx.setStorageSync(KEY, Object.assign({}, defaults, data)) } catch (e) {}
}
function mapCart(list) {
  const cart = {}
  ;(list || []).forEach(i => {
    const p = i.product
    if (p) cart[i.code] = { product: p, qty: i.qty, color: i.color || p.color }
  })
  return cart
}
function mapInquiries(list) { return (list || []).map(i => ({ id: i.id, title: i.text, desc: i.reply || '待回复', status: i.status })) }

App({
  globalData: Object.assign({}, defaults, load()),
  onLaunch() { this.syncServer() },
  syncServer() {
    const app = this
    api.config().then(values => {
      wx.setStorageSync('lb-config', values)
      app.globalData.config = values
    }).catch(() => {})
    if (api.getRole() === 'merchant' && api.getToken('merchant')) return app.syncMerchant()
    return api.ensureCustomer().then(() => Promise.all([
      api.profile().catch(() => null),
      api.wallet().catch(() => null),
      api.messages().catch(() => null),
      api.addresses().catch(() => null),
      api.favorites().catch(() => null),
      api.footprints().catch(() => null),
      api.searchHistory().catch(() => null),
      api.cart().catch(() => null),
      api.inquiriesMine().catch(() => null)
    ])).then(([me, wallet, messages, addresses, favorites, footprints, history, cart, inquiries]) => {
      const g = app.globalData
      if (me) { g.user = me; g.nickname = me.name || g.nickname }
      if (wallet) {
        g.points = wallet.balance
        g.coupons = wallet.coupons
        if (wallet.rules) g.walletRules = wallet.rules
      }
      if (messages) g.messages = messages
      if (addresses) g.addresses = addresses
      if (favorites) g.favorites = favorites
      if (footprints) g.footprints = footprints
      if (history) g.searchHistory = history
      if (cart) g.cart = mapCart(cart)
      if (inquiries) { g.inquiryRows = mapInquiries(inquiries); g.inquiries = g.inquiryRows.map(i => i.title) }
      g.logged = true
      g.serverReady = true
      app.save()
      return g
    }).catch(() => {
      app.globalData.serverReady = false
      return app.globalData
    })
  },
  syncMerchant() {
    const app = this
    return api.dashboard().then(stats => {
      app.globalData.merchantStats = stats
      app.globalData.serverReady = true
      app.save()
      return app.globalData
    }).catch(() => {
      app.globalData.serverReady = false
      return app.globalData
    })
  },
  save() {
    const g = this.globalData
    save({
      cart: g.cart, favorites: g.favorites, inquiries: g.inquiries, inquiryRows: g.inquiryRows,
      comments: g.comments, reviews: g.reviews, orders: g.orders, addresses: g.addresses,
      messages: g.messages, searchHistory: g.searchHistory, footprints: g.footprints,
      coupons: g.coupons, points: g.points, walletRules: g.walletRules, usedCoupon: g.usedCoupon, usePoints: g.usePoints,
      service: g.service, serviceRating: g.serviceRating, logged: g.logged,
      nickname: g.nickname, user: g.user
    })
  },
  addMessage(title, body, link) {
    this.globalData.messages.unshift({ id: Date.now(), title, body, time: '刚刚', read: false, link: link || 'messages' })
    this.save()
  },
  addFootprint(code) {
    const list = this.globalData.footprints
    this.globalData.footprints = [code].concat(list.filter(c => c !== code)).slice(0, 20)
    this.save()
  }
})

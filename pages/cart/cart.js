const app = getApp()
const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')

function applyCart(list, that) {
  const items = (list || []).map(i => ({ code: i.code, ...i }))
  const total = items.reduce((s, i) => s + i.qty * i.product.price, 0)
  app.globalData.cart = {}
  items.forEach(i => { app.globalData.cart[i.code] = { product: i.product, qty: i.qty, color: i.color } })
  app.save()
  that.setData({ items, total, status: items.length ? 'ready' : 'empty', statusText: items.length ? '' : '购物车还是空的' })
}

Page({
  data: { items: [], total: 0, status: 'loading', statusText: '加载中…' },
  onShow() { this.refresh() },
  refresh() {
    const that = this
    UI.setStatus(this, 'loading')
    api.ensureCustomer().then(() => api.cart()).then(list => applyCart(list, that))
      .catch(e => UI.setStatus(that, 'error', e.message || '购物车加载失败'))
  },
  retry() { UI.retry(this) },
  changeQty(e) {
    const code = e.currentTarget.dataset.code, d = +e.currentTarget.dataset.d
    const item = this.data.items.find(i => i.code === code)
    const qty = (item ? item.qty : 0) + d
    api.ensureCustomer().then(() => api.updateCart(code, qty)).then(list => applyCart(list, this)).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  clear() {
    api.ensureCustomer().then(() => api.clearCart()).then(() => {
      app.globalData.cart = {}; app.save(); this.setData({ items: [], total: 0 })
      wx.showToast({ title: '已清空' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  goCheckout() { wx.navigateTo({ url: '/pages/checkout/checkout' }) },
  submit() {
    if (!this.data.items.length) return
    const text = `询价 ${this.data.items.length} 款家具，合计 ¥ ${this.data.total}`
    api.ensureCustomer().then(() => api.addInquiry(text, 'cart')).then(() => api.clearCart()).then(() => {
      app.globalData.cart = {}; app.save()
      this.setData({ items: [], total: 0 })
      wx.showToast({ title: '询价已提交' })
      app.syncServer()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

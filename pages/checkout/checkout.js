const app = getApp()
const api = require('../../utils/api.js')

Page({
  data: {
    items: [], subtotal: 0, total: 0, address: null, pay: 'wechat',
    coupons: [], usedCoupon: null, couponOff: 0,
    points: 0, usePoints: false, pointsOff: 0, discount: 0,
    walletRules: { step: 100, useDivisor: 10 },
    remark: '',
    pays: [{ key: 'wechat', name: '微信支付' }, { key: 'alipay', name: '支付宝' }, { key: 'cod', name: '货到付款' }]
  },
  onShow() {
    const that = this
    app.syncServer().then(() => {
      const g = app.globalData
      const items = Object.keys(g.cart).map(code => ({ code, ...g.cart[code] }))
      const address = g.addresses.find(a => a.def || a.is_default) || g.addresses[0] || null
      that.setData({
        items, address, subtotal: items.reduce((s, i) => s + i.qty * i.product.price, 0),
        coupons: g.coupons || [], usedCoupon: g.usedCoupon,
        points: g.points || 0, usePoints: !!g.usePoints,
        walletRules: g.walletRules || { step: 100, useDivisor: 10 }
      }, () => that.calc())
    })
  },
  calc() {
    const d = this.data
    const coupon = d.coupons.find(c => String(c.id) === String(d.usedCoupon) && d.subtotal >= c.threshold)
    const couponOff = coupon ? coupon.value : 0
    const rules = d.walletRules || { step: 100, useDivisor: 10 }
    const pointsUsed = d.usePoints ? Math.floor(d.points / rules.step) * rules.step : 0
    const pointsOff = Math.min(pointsUsed / rules.useDivisor, Math.max(0, d.subtotal - couponOff))
    const discount = couponOff + pointsOff
    this.setData({ couponOff, pointsOff, discount, total: d.subtotal - discount })
  },
  goAddress() { wx.navigateTo({ url: '/pages/address/address' }) },
  choosePay(e) { this.setData({ pay: e.currentTarget.dataset.key }) },
  chooseCoupon(e) {
    const id = e.currentTarget.dataset.id || null
    app.globalData.usedCoupon = id; app.save()
    this.setData({ usedCoupon: id }, () => this.calc())
  },
  togglePoints() {
    const usePoints = !this.data.usePoints
    app.globalData.usePoints = usePoints; app.save()
    this.setData({ usePoints }, () => this.calc())
  },
  onRemark(e) { this.setData({ remark: e.detail.value }) },
  submit() {
    if (this.submitting) return
    if (!app.globalData.logged) return wx.navigateTo({ url: '/pages/login/login' })
    if (!this.data.address) return wx.navigateTo({ url: '/pages/address/address' })
    if (!this.data.items.length) return wx.showToast({ title: '购物车为空', icon: 'none' })
    this.submitting = true
    const d = this.data
    const payload = {
      items: d.items.map(i => ({ product: i.product, qty: i.qty, color: i.color })),
      address: d.address, pay: d.pay, remark: d.remark,
      couponId: d.usedCoupon, usePoints: d.usePoints
    }
    api.submitOrder(payload).then(saved => {
      app.globalData.cart = {}
      app.globalData.usedCoupon = null
      app.globalData.usePoints = false
      app.save()
      app.syncServer()
      wx.showToast({ title: `订单 ${saved.no} 待支付` })
      wx.redirectTo({ url: '/pages/orders/orders' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' })).finally(() => { this.submitting = false })
  },
  back() { wx.navigateBack() }
})

const api = require('../../utils/api.js')

Page({
  data: { stats: null, merchant: false },
  onShow() {
    if (!api.getToken('merchant') || api.getRole() !== 'merchant') {
      this.setData({ merchant: false })
      return
    }
    this.setData({ merchant: true, uiStatus: 'loading', uiText: '' })
    api.dashboard().then(d => this.setData({ stats: d, uiStatus: 'ready', uiText: '' }))
      .catch(e => this.setData({ uiStatus: 'error', uiText: e.message || '看板加载失败' }))
  },
  goOrders() { wx.navigateTo({ url: '/pages/merchant/orders' }) },
  goAfterSales() { wx.navigateTo({ url: '/pages/merchant/aftersales/aftersales' }) },
  goService() { wx.navigateTo({ url: '/pages/merchant/service' }) },
  goProduct() { wx.navigateTo({ url: '/pages/merchant/product' }) },
  logout() {
    api.logout('merchant')
    this.setData({ merchant: false, stats: null })
    wx.showToast({ title: '已退出商家模式' })
  },
  onPhone(e) { this.phone = e.detail.value },
  onPassword(e) { this.password = e.detail.value },
  login() {
    if (!this.phone || !this.password) return wx.showToast({ title: '请填写账号和密码', icon: 'none' })
    api.loginMerchant(this.phone, this.password).then(() => {
      this.setData({ merchant: true }); this.onShow()
      wx.showToast({ title: '已进入商家工作台' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

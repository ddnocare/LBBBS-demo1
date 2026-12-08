const api = require('../../utils/api.js')

Page({
  data: { orders: [], status: '' },
  onShow() {
    if (!api.getToken('merchant') || api.getRole() !== 'merchant') {
      wx.showToast({ title: '请先进入商家模式', icon: 'none' })
      return wx.navigateBack()
    }
    this.load()
  },
  load() {
    const q = this.data.status ? '?status=' + encodeURIComponent(this.data.status) : ''
    api.request('GET', '/api/orders' + q).then(d => this.setData({ orders: d.list }))
      .catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  filter(e) { this.setData({ status: e.currentTarget.dataset.s || '' }, () => this.load()) },
  ship(e) {
    const no = e.currentTarget.dataset.no
    api.request('POST', `/api/orders/${no}/advance`, { to: '待收货' }).then(() => {
      wx.showToast({ title: '已发货' }); this.load()
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  done(e) {
    const no = e.currentTarget.dataset.no
    api.request('POST', `/api/orders/${no}/advance`, { to: '已完成' }).then(() => {
      wx.showToast({ title: '已完成' }); this.load()
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  afterSale() {
    wx.navigateTo({ url: '/pages/merchant/aftersales/aftersales' })
  },
  back() { wx.navigateBack() }
})

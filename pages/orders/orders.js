const app = getApp()
const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')

Page({
  data: { orders: [], isMerchant: false, status: 'loading', statusText: '加载中…' },
  onShow() {
    this.setData({ isMerchant: api.getRole() === 'merchant' })
    this.refresh()
  },
  refresh() {
    const that = this
    UI.setStatus(this, 'loading')
    api.ensureCustomer().then(() => api.orders()).then(d => {
      const list = d && d.list ? d.list : []
      app.globalData.orders = list
      that.setData({ orders: list, isMerchant: false, status: list.length ? 'ready' : 'empty', statusText: list.length ? '' : '还没有订单' })
      app.save()
    }).catch(e => UI.setStatus(that, 'error', e.message || '订单加载失败'))
  },
  retry() { UI.retry(this) },
  payOrder(e) {
    const no = e.currentTarget.dataset.no
    const that = this
    api.ensureCustomer().then(() => api.ensurePayment(no)).then(p => {
      wx.showModal({
        title: '确认支付', content: `确认支付订单 ${no}？支付结果以服务端回调为准。`,
        success: r => {
          if (!r.confirm) return
          api.pay(p.paymentId).then(res => {
            wx.showToast({ title: res.duplicate ? '订单已支付' : '支付成功' })
            that.refresh()
          }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
        }
      })
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  reorder(e) {
    const o = this.data.orders[e.currentTarget.dataset.i]
    if (!o) return
    const tasks = o.items.map(it => {
      const p = it.product || it
      return api.addCart(it.code || p.code, it.qty, it.color || p.color)
    })
    Promise.all(tasks).then(() => app.syncServer()).then(() => {
      app.save(); wx.showToast({ title: '已加入购物车' }); wx.navigateTo({ url: '/pages/cart/cart' })
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  nextStatus(e) {
    const o = this.data.orders[e.currentTarget.dataset.i]
    const flow = { '待收货': '已完成' }
    if (!o || !flow[o.status]) return
    api.ensureCustomer().then(() => api.advanceOrder(o.no, flow[o.status])).then(updated => {
      o.status = updated.status
      this.setData({ orders: this.data.orders.slice() })
      wx.showToast({ title: `订单已更新为${o.status}` })
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  afterSale(e) {
    const o = this.data.orders[e.currentTarget.dataset.i]
    if (!o || o.status === '售后中') return wx.showToast({ title: '该订单已在售后中', icon: 'none' })
    wx.showModal({
      title: '申请售后', content: `确认为订单 ${o.no} 提交售后申请？`,
      success: r => {
        if (!r.confirm) return
        api.ensureCustomer().then(() => api.afterSale(o.no)).then(() => app.syncServer()).then(() => {
          o.status = '售后中'
          this.setData({ orders: this.data.orders.slice() })
          wx.showToast({ title: '售后已提交' })
        }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
      }
    })
  },
  back() { wx.navigateBack() }
})

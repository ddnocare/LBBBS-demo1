const app = getApp()
const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')

function load(that) {
  UI.setStatus(that, 'loading')
  api.ensureCustomer().then(() => api.messages()).then(list => {
    app.globalData.messages = list
    that.setData({ messages: list || [], status: list && list.length ? 'ready' : 'empty', statusText: list && list.length ? '' : '暂无消息' })
    app.save()
  }).catch(e => UI.setStatus(that, 'error', e.message || '消息加载失败'))
}

Page({
  data: { messages: [], status: 'loading', statusText: '加载中…' },
  onShow() { load(this) },
  retry() { UI.retry(this) },
  read(e) {
    const i = e.currentTarget.dataset.i
    const m = this.data.messages[i]
    if (!m) return
    if (m.id) api.readMessage(m.id).then(() => load(this)).catch(() => {})
    if (m.link === 'orders') wx.navigateTo({ url: '/pages/orders/orders' })
    else if (m.link === 'service') wx.navigateTo({ url: '/pages/service/service' })
  },
  readAll() {
    api.readAllMessages().then(() => { wx.showToast({ title: '已全部标为已读' }); load(this) })
      .catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  clearAll() {
    wx.showModal({
      title: '清空消息', content: '确认清空全部消息？',
      success: r => {
        if (!r.confirm) return
        api.clearMessages().then(() => { wx.showToast({ title: '已清空' }); load(this) })
          .catch(e => wx.showToast({ title: e.message, icon: 'none' }))
      }
    })
  },
  back() { wx.navigateBack() }
})

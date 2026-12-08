const api = require('../../../utils/api.js')
const UI = require('../../../utils/ui-state.js')

const LABELS = { PENDING: '待处理', PROCESSING: '处理中', DONE: '已完成', REJECTED: '已拒绝' }
const STATUSES = ['PENDING', 'PROCESSING', 'DONE', 'REJECTED']

Page({
  data: { list: [], statuses: STATUSES, loading: false, status: 'loading', statusText: '加载中…' },
  onShow() {
    if (!api.getToken('merchant') || api.getRole() !== 'merchant') {
      wx.showToast({ title: '请先进入商家模式', icon: 'none' })
      return wx.navigateBack()
    }
    this.load()
  },
  load() {
    this.setData({ loading: true })
    UI.setStatus(this, 'loading')
    api.afterSales().then(list => {
      const rows = (list || []).map(a => ({
        ...a,
        label: LABELS[a.status] || a.status,
        statusIndex: Math.max(0, STATUSES.indexOf(a.status))
      }))
      this.setData({
        loading: false, list: rows,
        status: rows.length ? 'ready' : 'empty', statusText: rows.length ? '' : '暂无售后工单'
      })
    }).catch(e => {
      this.setData({ loading: false })
      UI.setStatus(this, 'error', e.message || '售后加载失败')
    })
  },
  retry() { UI.retry(this) },
  onStatus(e) {
    const index = Number(e.currentTarget.dataset.index)
    const status = this.data.statuses[Number(e.detail.value)]
    if (index < 0 || !status) return
    this.setData({ ['list[' + index + '].status']: status })
  },
  onReply(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (index < 0) return
    this.setData({ ['list[' + index + '].reply']: e.detail.value })
  },
  save(e) {
    const index = Number(e.currentTarget.dataset.index)
    const item = this.data.list[index]
    if (!item) return
    api.updateAfterSale(item.id, { status: item.status, reply: item.reply || '' }).then(() => {
      wx.showToast({ title: '售后已更新' })
      this.load()
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  back() { wx.navigateBack() }
})

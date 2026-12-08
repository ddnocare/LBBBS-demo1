const api = require('../../utils/api.js')

const LABELS = { PENDING: '待处理', PROCESSING: '处理中', DONE: '已完成', REJECTED: '已拒绝' }

Page({
  data: { list: [] },
  onShow() { this.load() },
  load() {
    api.ensureCustomer().then(() => api.afterSales('mine')).then(list => {
      this.setData({ list: (list || []).map(a => ({ ...a, label: LABELS[a.status] || a.status })) })
    }).catch(() => {})
  },
  back() { wx.navigateBack() }
})

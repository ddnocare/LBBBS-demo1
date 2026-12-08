const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')
const app = getApp()

function mapItems(codes, products) {
  const map = {}
  ;(products || []).forEach(p => { map[p.code] = p })
  return (codes || []).map(code => ({ code, ...(map[code] || {}) })).filter(p => p.name)
}

Page({
  data: { items: [], status: 'loading', statusText: '加载中…' },
  onShow() { this.refresh() },
  refresh() {
    const that = this
    UI.setStatus(this, 'loading')
    api.ensureCustomer().then(() => Promise.all([api.footprints(), api.products()])).then(([codes, products]) => {
      const items = mapItems(codes, products)
      app.globalData.footprints = codes || []
      that.setData({ items, status: items.length ? 'ready' : 'empty', statusText: items.length ? '' : '还没有浏览记录' })
      app.save()
    }).catch(e => UI.setStatus(that, 'error', e.message || '足迹加载失败'))
  },
  retry() { UI.retry(this) },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  remove(e) {
    const code = e.currentTarget.dataset.code
    api.ensureCustomer().then(() => api.removeFootprint(code)).then(codes => {
      app.globalData.footprints = codes; app.save()
      this.refresh()
      wx.showToast({ title: '已移除' })
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  clear() {
    api.ensureCustomer().then(() => api.clearFootprints()).then(() => {
      app.globalData.footprints = []; app.save()
      this.setData({ items: [], status: 'empty', statusText: '还没有浏览记录' })
      wx.showToast({ title: '已清空' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  goCategory() { wx.switchTab({ url: '/pages/category/category' }) },
  back() { wx.navigateBack() }
})

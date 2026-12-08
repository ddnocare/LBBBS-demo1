const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')
const app = getApp()

function favoriteItems(codes, products) {
  const map = {}
  ;(products || []).forEach(p => { map[p.code] = p })
  return (codes || []).map(code => {
    const p = map[code]
    return p ? { id: code, code, title: `${p.code}${p.name}`, desc: `¥ ${p.price} · ${p.material}` } : null
  }).filter(Boolean)
}
function inquiryItems(rows) {
  return (rows || []).map(r => ({ id: r.id, title: r.text, desc: r.reply || '待回复' }))
}

Page({
  data: { title: '我的收藏', type: 'fav', items: [], status: 'loading', statusText: '加载中…' },
  onLoad(options) { this.type = options.type || 'fav'; this.refresh() },
  onShow() { if (this.type) this.refresh() },
  refresh() {
    const that = this
    UI.setStatus(this, 'loading')
    api.ensureCustomer().then(() => {
      if (that.type === 'fav') return Promise.all([api.favorites(), api.products()]).then(([codes, products]) => {
        app.globalData.favorites = codes || []
        return { title: '我的收藏', items: favoriteItems(codes, products) }
      })
      return api.inquiriesMine().then(rows => {
        app.globalData.inquiryRows = rows || []
        return { title: '我的询价', items: inquiryItems(rows) }
      })
    }).then(result => {
      app.save()
      that.setData({
        ...result,
        status: result.items && result.items.length ? 'ready' : 'empty',
        statusText: result.items && result.items.length ? '' : '暂无内容'
      })
    }).catch(e => UI.setStatus(that, 'error', e.message || '列表加载失败'))
  },
  retry() { UI.retry(this) },
  openDetail(e) {
    const code = e.currentTarget.dataset.code
    if (code) wx.navigateTo({ url: '/pages/detail/detail?code=' + code })
    else wx.showToast({ title: '询价单暂无详情' })
  },
  remove(e) {
    const item = this.data.items[e.currentTarget.dataset.index]
    if (!item || !item.id) return
    const task = this.type === 'fav' ? api.removeFavorite(item.code) : api.removeInquiry(item.id)
    task.then(rows => {
      if (this.type === 'fav') app.globalData.favorites = rows
      else app.globalData.inquiryRows = rows
      app.save()
      wx.showToast({ title: '已删除' })
      this.refresh()
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  back() { wx.navigateBack() }
})

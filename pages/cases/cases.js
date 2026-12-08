const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')
const app = getApp()

function withId(list) {
  return (list || []).map((c, i) => ({ ...c, id: String(c.id !== undefined && c.id !== null ? c.id : i) }))
}
function fromContent(rows) {
  return withId((rows || []).map(c => {
    const extra = c.extra || {}
    return { id: c.item_key || c.id, title: c.title, desc: c.body, img: c.img, cat: extra.cat || '家装',
      place: extra.place || '', material: extra.material || '', product: extra.product || '' }
  }))
}

Page({
  data: { categories: ['家装','商业空间','工厂实拍'], active: '家装', cases: [], detail: null,
    status: 'loading', statusText: '加载中…' },
  onLoad() {
    this.allCases = []
    this.loadServer()
  },
  loadServer() {
    const that = this
    UI.setStatus(this, 'loading')
    api.content('case').then(rows => {
      that.allCases = fromContent(rows)
      that.switchCategory({ currentTarget: { dataset: { name: that.data.active } } })
    }).catch(e => UI.setStatus(that, 'error', e.message || '案例加载失败'))
  },
  retry() { UI.retry(this) },
  onShow() {
    if (app.globalData.openCase != null) {
      const key = String(app.globalData.openCase)
      app.globalData.openCase = null
      const source = this.allCases || []
      const c = source.find(x => String(x.id) === key) || source[Number(key)]
      if (c) this.setData({ active: c.cat, cases: source.map((x, i) => ({ ...x, idx: i })).filter(x => x.cat === c.cat), detail: c })
    }
  },
  switchCategory(e) {
    const name = e.currentTarget.dataset.name
    const source = this.allCases || []
    const cases = source.map((c, idx) => ({ ...c, idx })).filter(c => c.cat === name)
    this.setData({ active: name, cases, status: cases.length ? 'ready' : 'empty', statusText: cases.length ? '' : '暂无案例' })
  },
  openCase(e) {
    const key = e.currentTarget.dataset.id
    const source = this.allCases || []
    const c = key !== undefined ? source.find(x => String(x.id) === String(key)) : source[Number(e.currentTarget.dataset.idx)]
    if (c) this.setData({ detail: c })
  },
  closeCase() { this.setData({ detail: null }) },
  noop() {},
  caseInquire() {
    const text = `咨询同款案例：${this.data.detail.title}`
    api.ensureCustomer().then(() => api.addInquiry(text, 'case')).then(() => app.syncServer()).then(() => {
      this.setData({ detail: null })
      wx.showToast({ title: '已提交咨询' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  caseMaterial() { const m = this.data.detail.material; this.setData({ detail: null }); wx.navigateTo({ url: '/pages/material/material?material=' + encodeURIComponent(m) }) },
  caseProduct() { const code = this.data.detail.product; this.setData({ detail: null }); wx.navigateTo({ url: '/pages/detail/detail?code=' + code }) }
})

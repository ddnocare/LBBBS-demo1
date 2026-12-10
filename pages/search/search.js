const app = getApp()
const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const UI = require('../../utils/ui-state.js')
const CFG = require('../../utils/config.js')

Page({
  data: {
    icons: ICONS,
    query: '', tab: 'product', products: [], cases: [], posts: [],
    history: [], hotWords: String(CFG.get('hotSearchWords', '橡木长桌,北美胡桃,圆桌,白橡木,侘寂风,餐边柜')).split(',').filter(Boolean),
    status: 'loading', statusText: '加载中…'
  },
  onShow() {
    const that = this
    api.ensureCustomer().then(() => api.searchHistory()).then(list => {
      app.globalData.searchHistory = list
      that.setData({ history: list })
      app.save()
    }).catch(() => {})
  },
  onInput(e) { this.search(e.detail.value) },
  search(q) {
    const query = (q || '').trim()
    const that = this
    this.setData({ query })
    clearTimeout(this._t)
    if (!query) return this.setData({ products: [], cases: [], posts: [], status: 'ready', statusText: '' })
    UI.setStatus(this, 'loading')
    this._t = setTimeout(() => {
      api.search(query).then(d => {
        const cases = (d.cases || []).map(c => ({
          id: c.item_key || String(c.id || ''),
          title: c.title,
          material: (c.extra || {}).material || '',
          place: (c.extra || {}).place || ''
        }))
        const posts = (d.posts || []).map(p => ({ ...p, author: p.author_name || p.author }))
        const products = d.products || []
        const total = products.length + cases.length + posts.length
        that.setData({ products, cases, posts, status: total ? 'ready' : 'empty', statusText: total ? '' : '没有找到相关内容' })
      }).catch(e => UI.setStatus(that, 'error', e.message || '搜索失败'))
    }, 200)
  },
  retry() { if (this.data.query) return this.search(this.data.query); UI.retry(this) },
  hot(e) {
    const word = e.currentTarget.dataset.word
    api.addSearchHistory(word).then(list => {
      app.globalData.searchHistory = list
      this.setData({ history: list })
      app.save()
    }).catch(() => {})
    this.search(word)
  },
  clearHistory() {
    api.clearSearchHistory().then(() => {
      app.globalData.searchHistory = []
      this.setData({ history: [] })
      app.save()
    }).catch(() => {})
  },
  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }) },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  goCase(e) {
    app.globalData.openCase = e.currentTarget.dataset.id
    wx.switchTab({ url: '/pages/cases/cases' })
  },
  goPost(e) {
    app.globalData.openPost = +e.currentTarget.dataset.id
    wx.switchTab({ url: '/pages/community/community' })
  },
  back() { wx.navigateBack() }
})

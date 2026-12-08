const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const UI = require('../../utils/ui-state.js')
const app = getApp()

Page({
  data: {
    icons: ICONS,
    product: null, faved: false, tab: 'detail', related: [], galleryIdx: 0,
    reviews: [], caseInfo: null, postInfo: null, showReview: false,
    colors: ['原木色', '浅胡桃', '深胡桃', '哑光黑'], selectedColor: '',
    status: 'loading', statusText: '加载中…'
  },
  onLoad(options) {
    this.code = options.code
    this.loadServer()
  },
  loadServer() {
    const that = this
    UI.setStatus(this, 'loading')
    Promise.all([
      api.product(this.code).catch(() => null),
      api.reviews(this.code).catch(() => []),
      api.products().catch(() => []),
      api.content('case').catch(() => []),
      api.posts().catch(() => []),
      api.ensureCustomer().then(() => Promise.all([api.addFootprint(that.code), api.favorites()])).catch(() => null)
    ]).then(([product, reviews, products, cases, posts, customer]) => {
      if (!product || !product.code) return UI.setStatus(that, 'error', '商品不存在或服务暂不可用')
      const related = (products || []).filter(x => x.code !== product.code && (
        x.category_code === product.category_code || x.material === product.material
      )).slice(0, 6)
      const caseInfo = (cases || []).find(c => ((c.extra || {}).product || '') === product.code) || null
      const postInfo = (posts || []).find(p => ((p.title || '') + (p.body || '')).indexOf(product.code) >= 0) || null
      if (customer && customer[1]) app.globalData.favorites = customer[1]
      that.setData({
        product, reviews: reviews || [], related, caseInfo, postInfo,
        faved: (app.globalData.favorites || []).indexOf(product.code) >= 0,
        selectedColor: product.color || that.data.colors[0],
        status: 'ready', statusText: ''
      })
      app.save()
    })
  },
  retry() { UI.retry(this) },
  setTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }) },
  setGallery(e) { this.setData({ galleryIdx: e.currentTarget.dataset.idx }) },
  chooseColor(e) { this.setData({ selectedColor: e.currentTarget.dataset.name }) },
  goDetail(e) { wx.redirectTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  goCase() {
    if (this.data.caseInfo) app.globalData.openCase = this.data.caseInfo.item_key || this.data.caseInfo.id
    wx.switchTab({ url: '/pages/cases/cases' })
  },
  goPost() {
    if (this.data.postInfo) app.globalData.openPost = this.data.postInfo.id
    wx.switchTab({ url: '/pages/community/community' })
  },
  writeReview() { this.setData({ showReview: true }) },
  closeReview() { this.setData({ showReview: false }) },
  noop() {},
  onRvTitle(e) { this.rvTitle = e.detail.value },
  onRvBody(e) { this.rvBody = e.detail.value },
  saveReview() {
    if (!this.rvTitle || !this.rvBody) return wx.showToast({ title: '请填写完整', icon: 'none' })
    const that = this
    api.addReview({ code: this.code, title: this.rvTitle, body: this.rvBody, rating: 5 }).then(list => {
      that.setData({ reviews: list, showReview: false })
      wx.showToast({ title: '评价已发布' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  toggleFav() {
    const that = this
    const faved = this.data.faved
    api.ensureCustomer().then(() => faved ? api.removeFavorite(this.code) : api.addFavorite(this.code)).then(list => {
      if (list) app.globalData.favorites = list
      app.save()
      that.setData({ faved: !faved })
      wx.showToast({ title: faved ? '已取消收藏' : '已收藏' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  addCart() {
    if (!this.data.product || this.data.product.stock <= 0) return wx.showToast({ title: '暂时缺货', icon: 'none' })
    const color = this.data.selectedColor || this.data.product.color
    api.ensureCustomer().then(() => api.addCart(this.code, 1, color)).then(() => app.syncServer()).then(() => {
      wx.showToast({ title: `已加入购物车 · ${color}` })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  goCart() { wx.navigateTo({ url: '/pages/cart/cart' }) },
  inquire() {
    const text = `咨询 ${this.code}${this.data.product.name}`
    api.ensureCustomer().then(() => api.addInquiry(text, 'product')).then(() => app.syncServer()).then(() => {
      wx.showToast({ title: '询价已提交' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const UI = require('../../utils/ui-state.js')
const app = getApp()

Page({
  data: {
    icons: ICONS,
    title: '家具', type: 'desk', categories: [], chips: [], chip: '',
    materials: ['全部材质'], materialFilter: '全部材质',
    prices: [{key:'all',name:'全部价格'},{key:'low',name:'2000以下'},{key:'mid',name:'2000-5000'},{key:'high',name:'5000以上'}],
    priceFilter: 'all', keyword: '', sort: 'default', list: [], status: 'loading', statusText: '加载中…'
  },
  onLoad(options) {
    const type = options.type || 'desk'
    this.setData({ type }, () => {
      this.loadCategories()
      this.loadFilters()
      this.apply()
    })
  },
  onShow() {
    const type = app.globalData.openCategory
    if (!type) return
    app.globalData.openCategory = null
    this.setData({ type, chip: '', keyword: '', list: [] }, () => {
      this.loadCategories()
      this.loadFilters()
      this.apply()
    })
  },
  loadCategories() {
    api.categories().then(list => {
      if (list && list.length) {
        const current = list.find(c => c.code === this.data.type)
        this.setData({ categories: list, title: current ? current.name : this.data.title })
      }
    }).catch(() => {})
  },
  loadFilters() {
    api.filters(this.data.type).then(d => {
      this.setData({ chips: d.chips || [], materials: d.materials || ['全部材质'] })
    }).catch(() => {})
  },
  apply() {
    const d = this.data
    const filter = { type: d.type, chip: d.chip, keyword: d.keyword, material: d.materialFilter, price: d.priceFilter, sort: d.sort }
    UI.setStatus(this, 'loading')
    api.products(filter).then(list => {
      const rows = list || []
      this.setData({ list: rows, status: rows.length ? 'ready' : 'empty', statusText: rows.length ? '' : '没有找到匹配的家具' })
    }).catch(e => UI.setStatus(this, 'error', e.message || '商品加载失败'))
  },
  retry() { UI.retry(this) },
  switchCategory(e) {
    const type = e.currentTarget.dataset.type
    const c = this.data.categories.find(x => x.code === type)
    this.setData({ type, title: c ? c.name : '家具', chip: '', materials: ['全部材质'], materialFilter: '全部材质', list: [] }, () => {
      this.loadFilters()
      this.apply()
    })
  },
  switchChip(e) { this.setData({ chip: e.currentTarget.dataset.name }, () => this.apply()) },
  setMaterial(e) { this.setData({ materialFilter: e.currentTarget.dataset.name }, () => this.apply()) },
  setPrice(e) { this.setData({ priceFilter: e.currentTarget.dataset.name }, () => this.apply()) },
  setSort(e) { this.setData({ sort: e.currentTarget.dataset.sort }, () => this.apply()) },
  onInput(e) { this.setData({ keyword: e.detail.value.trim() }, () => this.apply()) },
  reset() { this.setData({ chip: this.data.chips[0] || '', keyword: '', sort: 'default', materialFilter: '全部材质', priceFilter: 'all' }, () => this.apply()) },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) }
})

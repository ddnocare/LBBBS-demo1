const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')

const EMPTY_FORM = {
  code: '', name: '', categoryIndex: 0, price: '', stock: '',
  material: '', size: '', img: '', color: '', desc: ''
}

Page({
  data: {
    products: [], allProducts: [], categories: [], categoryNames: [],
    filter: 'ALL', form: Object.assign({}, EMPTY_FORM), categoryForm: { code: '', name: '', sort: '' },
    editing: false, loading: false, status: 'loading', statusText: '加载中…'
  },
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
    return Promise.all([api.adminProducts(), api.categories(true)]).then(([products, categories]) => {
      const names = (categories || []).map(c => c.name)
      const all = (products || []).map(p => ({
        ...p,
        categoryName: ((categories || []).find(c => c.code === p.category_code) || {}).name || p.category_code
      }))
      const visible = this.filterProducts(all, this.data.filter)
      this.setData({
        categories: categories || [],
        categoryNames: names,
        allProducts: all,
        products: visible,
        loading: false,
        status: visible.length ? 'ready' : 'empty',
        statusText: visible.length ? '' : '暂无商品'
      })
    }).catch(e => {
      this.setData({ loading: false })
      UI.setStatus(this, 'error', e.message || '商品加载失败')
    })
  },
  retry() { UI.retry(this) },
  filterProducts(list, filter) {
    if (filter === 'ON') return list.filter(p => p.active)
    if (filter === 'OFF') return list.filter(p => !p.active)
    return list
  },
  filter(e) {
    const filter = e.currentTarget.dataset.filter || 'ALL'
    this.setData({ filter, products: this.filterProducts(this.data.allProducts, filter) })
  },
  newProduct() { this.setData({ form: Object.assign({}, EMPTY_FORM), editing: false }) },
  editProduct(e) {
    const p = this.data.allProducts.find(x => x.code === e.currentTarget.dataset.code)
    if (!p) return
    this.setData({
      editing: true,
      form: {
        code: p.code, name: p.name,
        categoryIndex: Math.max(0, this.data.categories.findIndex(c => c.code === p.category_code)),
        price: String(p.price), stock: String(p.stock), material: p.material || '', size: p.size || '',
        img: p.img || '', color: p.color || '', desc: p.desc || ''
      }
    })
  },
  onField(e) {
    const field = e.currentTarget.dataset.field
    if (!field) return
    this.setData({ ['form.' + field]: e.detail.value })
  },
  onCategory(e) {
    const index = Number(e.detail.value) || 0
    this.setData({ 'form.categoryIndex': index })
  },
  saveProduct() {
    const f = this.data.form
    if (!f.code.trim() || !f.name.trim() || !Number(f.price)) {
      return wx.showToast({ title: '请填写编号、名称和价格', icon: 'none' })
    }
    const category = this.data.categories[f.categoryIndex] || { code: 'desk' }
    api.saveProduct({
      code: f.code.trim(), name: f.name.trim(), categoryCode: category.code,
      price: Number(f.price), stock: Number(f.stock) || 0, material: f.material.trim(),
      size: f.size.trim(), img: f.img.trim(), color: f.color.trim(), desc: f.desc.trim()
    }).then(() => {
      wx.showToast({ title: '商品已保存' })
      this.setData({ editing: false, form: Object.assign({}, EMPTY_FORM) })
      this.load()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  toggleProduct(e) {
    const p = this.data.allProducts.find(x => x.code === e.currentTarget.dataset.code)
    if (!p) return
    if (p.active) {
      wx.showModal({
        title: '下架商品', content: `确认下架 ${p.code}？`,
        success: r => { if (r.confirm) this.updateStatus(p.code, false) }
      })
      return
    }
    this.updateStatus(p.code, true)
  },
  updateStatus(code, active) {
    api.setProductStatus(code, active).then(() => {
      wx.showToast({ title: active ? '已上架' : '已下架' })
      this.load()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  onCategoryField(e) {
    const field = e.currentTarget.dataset.field
    if (field) this.setData({ ['categoryForm.' + field]: e.detail.value })
  },
  saveCategory() {
    const f = this.data.categoryForm
    if (!f.code.trim() || !f.name.trim()) return wx.showToast({ title: '请填写分类编号和名称', icon: 'none' })
    api.saveCategory({ code: f.code.trim(), name: f.name.trim(), sort: Number(f.sort) || 0 }).then(() => {
      wx.showToast({ title: '分类已保存' })
      this.setData({ categoryForm: { code: '', name: '', sort: '' } })
      this.load()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  toggleCategory(e) {
    const c = this.data.categories.find(x => x.code === e.currentTarget.dataset.code)
    if (!c) return
    const status = c.status === 'ACTIVE' ? 'HIDDEN' : 'ACTIVE'
    if (status === 'HIDDEN') {
      wx.showModal({
        title: '停用分类', content: `确认停用「${c.name}」？`,
        success: r => { if (r.confirm) this.updateCategory(c.code, status) }
      })
      return
    }
    this.updateCategory(c.code, status)
  },
  updateCategory(code, status) {
    api.setCategoryStatus(code, status).then(() => {
      wx.showToast({ title: status === 'ACTIVE' ? '已启用' : '已停用' })
      this.load()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  back() { wx.navigateBack() }
})

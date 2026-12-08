const app = getApp()
const api = require('../../utils/api.js')

function applyList(list, that) {
  const rows = (list || []).map(a => ({ ...a, def: !!a.is_default }))
  app.globalData.addresses = rows
  app.save()
  that.setData({ list: rows })
}

Page({
  data: { list: [], show: false, editIdx: -1, form: { name: '', phone: '', detail: '' } },
  onShow() { this.refresh() },
  refresh() {
    const that = this
    api.ensureCustomer().then(() => api.addresses()).then(list => applyList(list, that)).catch(() => that.setData({ list: app.globalData.addresses }))
  },
  add() { this.setData({ show: true, editIdx: -1, form: { name: '', phone: '', detail: '' } }) },
  edit(e) {
    const i = e.currentTarget.dataset.i
    const a = this.data.list[i]
    this.setData({ show: true, editIdx: i, id: a.id, form: { name: a.name, phone: a.phone, detail: a.detail } })
  },
  close() { this.setData({ show: false }) }, noop() {},
  onName(e) { this.setData({ 'form.name': e.detail.value }) },
  onPhone(e) { this.setData({ 'form.phone': e.detail.value }) },
  onDetail(e) { this.setData({ 'form.detail': e.detail.value }) },
  save() {
    const f = this.data.form
    if (!f.name || !f.phone || !f.detail) return wx.showToast({ title: '请填写完整', icon: 'none' })
    if (!/^1\d{10}$/.test(f.phone)) return wx.showToast({ title: '手机号格式不正确', icon: 'none' })
    const editing = this.data.editIdx >= 0
    const original = editing ? this.data.list[this.data.editIdx] : null
    const payload = { name: f.name, phone: f.phone, detail: f.detail, isDefault: original ? !!original.def : !this.data.list.length }
    if (editing) payload.id = this.data.id
    api.ensureCustomer().then(() => api.saveAddress(payload)).then(list => {
      applyList(list, this)
      this.setData({ show: false })
      wx.showToast({ title: '已保存' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  del(e) {
    const a = this.data.list[e.currentTarget.dataset.i]
    if (!a || !a.id) return
    wx.showModal({
      title: '删除地址', content: `确认删除「${a.name} ${a.detail}」？`,
      success: r => {
        if (!r.confirm) return
        api.ensureCustomer().then(() => api.removeAddress(a.id)).then(list => {
          applyList(list, this)
          wx.showToast({ title: '已删除' })
        }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
      }
    })
  },
  setDefault(e) {
    const a = this.data.list[e.currentTarget.dataset.i]
    if (!a || !a.id) return
    api.ensureCustomer().then(() => api.setDefaultAddress(a.id)).then(list => applyList(list, this)).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  back() { wx.navigateBack() }
})

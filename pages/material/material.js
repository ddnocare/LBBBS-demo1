const api = require('../../utils/api.js')
const UI = require('../../utils/ui-state.js')

Page({
  data: {
    materials: [], active: '', enName: '', faqs: [], openIdx: 0,
    status: 'loading', statusText: '加载中…'
  },
  onLoad(options) { this.pending = options.material || ''; this.load() },
  load() {
    const that = this
    UI.setStatus(this, 'loading')
    api.content('material').then(list => {
      const rows = (list || []).map(c => ({
        name: c.item_key,
        en: c.body || '',
        faqs: Array.isArray(c.extra) ? c.extra : []
      }))
      that.rows = rows
      const active = rows.find(r => r.name === that.pending) ? that.pending : (rows[0] || {}).name || ''
      const current = rows.find(r => r.name === active) || {}
      that.setData({
        materials: rows.map(r => r.name),
        active,
        enName: current.en || '',
        faqs: current.faqs || [],
        openIdx: 0,
        status: rows.length ? 'ready' : 'empty',
        statusText: rows.length ? '' : '暂无材质资料'
      })
    }).catch(e => UI.setStatus(this, 'error', e.message || '材质资料加载失败'))
  },
  retry() { UI.retry(this) },
  switchMaterial(e) {
    const name = e.currentTarget.dataset.name
    const current = (this.rows || []).find(r => r.name === name)
    if (!current) return
    this.setData({ active: name, enName: current.en, faqs: current.faqs, openIdx: 0 })
  },
  toggle(e) { const i = e.currentTarget.dataset.idx; this.setData({ openIdx: this.data.openIdx === i ? -1 : i }) }
})

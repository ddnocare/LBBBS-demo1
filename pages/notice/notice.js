const api = require('../../utils/api.js')

Page({
  data: { list: [], current: null },
  onLoad(options) { this.load(options.id) },
  load(id) {
    api.content('notice').then(list => {
      this.setData({ list })
      if (id) this.setData({ current: list.find(n => String(n.id) === String(id)) || list[0] || null })
    }).catch(() => {})
  },
  open(e) { this.setData({ current: this.data.list[e.currentTarget.dataset.i] }) },
  back() { if (this.data.current) this.setData({ current: null }); else wx.navigateBack() }
})

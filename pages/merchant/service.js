const api = require('../../utils/api.js')

function mapInquiries(list) {
  return (list || []).map(i => ({ ...i, text: i.reply ? `${i.text}\n回复：${i.reply}` : i.text }))
}

Page({
  data: { inquiries: [] },
  onShow() { this.load() },
  load() {
    const that = this
    api.inquiries().then(list => that.setData({ inquiries: mapInquiries(list) }))
      .catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  reply(e) {
    const id = e.currentTarget.dataset.id
    const that = this
    wx.showModal({
      title: '回复询价',
      editable: true,
      placeholderText: '输入回复内容',
      success(r) {
        if (!r.confirm || !r.content) return
        api.replyInquiry(id, r.content).then(() => {
          that.load()
          wx.showToast({ title: '已回复' })
        }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
      }
    })
  },
  back() { wx.navigateBack() }
})

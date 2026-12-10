const api = require('../../utils/api.js')
const CFG = require('../../utils/config.js')

function mapMessages(d) {
  if (!d) return []
  return d.list.map(m => ({
    from: m.sender_role === 'customer' ? 'me' : 'bot',
    text: m.content,
    code: m.product_code
  }))
}

Page({
  data: {
    messages: [], rating: 0, rated: false, sessionId: null, status: 'OPEN',
    greeting: CFG.get('customerServiceGreeting', '你好，我是萝卜BBS 家具顾问，想了解哪款家具呢？')
  },
  onShow() { this.load() },
  load() {
    const that = this
    this.setData({ uiStatus: 'loading', uiText: '' })
    api.ensureCustomer().then(() => api.chatMessages()).then(d => {
      that.setData({
        messages: mapMessages(d),
        sessionId: d.sessionId,
        status: d.status || 'OPEN',
        rating: d.rating || 0,
        rated: !!d.rating
      })
      that.setData({ uiStatus: 'ready', uiText: '' })
    }).catch(e => this.setData({ uiStatus: 'error', uiText: e.message || '会话加载失败' }))
  },
  noop() {},
  onInput(e) { this.text = e.detail.value },
  send(e) {
    const text = (e.currentTarget.dataset.q || this.text || '').trim()
    if (!text) return wx.showToast({ title: '请输入内容' })
    const that = this
    api.sendChat(text).then(d => {
      that.setData({ messages: mapMessages(d), sessionId: d.sessionId })
      that.text = ''
      that.toBottom()
    }).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  rate(e) {
    const n = +e.currentTarget.dataset.n
    const that = this
    api.rateChat(n).then(() => that.setData({ rating: n, rated: true })).catch(err => wx.showToast({ title: err.message, icon: 'none' }))
  },
  toBottom() { const q = wx.createSelectorQuery(); q.select('.chat-list').boundingClientRect().exec(() => {}) },
  back() { wx.navigateBack() }
})

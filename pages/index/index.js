const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const UI = require('../../utils/ui-state.js')
const CFG = require('../../utils/config.js')

Page({
  data: {
    icons: ICONS,
    shortcuts: [],
    hot: [],
    posts: [],
    bannerImg: '/assets/banner.jpg',
    noticeText: '',
    showNotice: false,
    notices: [],
    mallName: CFG.get('mallName', '萝卜BBS'),
    sections: CFG.get('homeSections', []).reduce((acc, s) => { acc[s.key] = s; return acc }, {}),
    aboutText: CFG.get('aboutContent', '一个关于原木家具与日常生活的分享空间。我们记录木材、工艺与真实入住案例，也欢迎你在这里发起话题、交换经验。'),
    noticeEnabled: CFG.get('noticeBarEnabled', true),
    adPositions: CFG.get('adPositions', []),
    status: 'loading',
    statusText: '加载中…'
  },
  onLoad() { this.loadServer() },
  onShow() {
    const sections = CFG.get('homeSections', []).reduce((acc, s) => { acc[s.key] = s; return acc }, {})
    this.setData({
      mallName: CFG.get('mallName', '萝卜BBS'), sections,
      aboutText: CFG.get('aboutContent', '一个关于原木家具与日常生活的分享空间。我们记录木材、工艺与真实入住案例，也欢迎你在这里发起话题、交换经验。'),
      noticeEnabled: CFG.get('noticeBarEnabled', true), adPositions: CFG.get('adPositions', [])
    })
    this.loadServer()
  },
  loadServer() {
    const that = this
    UI.setStatus(this, 'loading')
    Promise.all([
      api.products().catch(() => null),
      api.posts().catch(() => null),
      api.content('notice').catch(() => null),
      api.content('banner').catch(() => null),
      api.categories().catch(() => null)
    ]).then(([products, posts, notices, banners, categories]) => {
      if ([products, posts, notices, banners, categories].every(x => !x)) {
        return UI.setStatus(that, 'error', '服务暂不可用，请稍后重试')
      }
      const hero = (banners || []).find(x => x.item_key === 'home')
      const shortcuts = (categories || []).map(c => ({ name: c.name, type: c.code }))
      shortcuts.push({ name: '材质选择', type: 'material' })
      that.setData({
        hot: (products || []).slice(0, 5),
        posts: (posts || []).slice(0, 2).map(p => ({ ...p, author: p.author_name || p.author })),
        notices: (notices || []).map(n => n.body),
        noticeText: notices && notices.length ? notices[0].body : '',
        bannerImg: hero && hero.img ? hero.img : '/assets/banner.jpg',
        shortcuts,
        status: 'ready',
        statusText: ''
      })
    })
  },
  retry() { UI.retry(this) },
  showNotice() { wx.navigateTo({ url: '/pages/notice/notice' }) },
  goAd(e) {
    const url = e.currentTarget.dataset.url
    if (url && url.charAt(0) === '/') wx.navigateTo({ url })
  },
  hideNotice() { this.setData({ showNotice: false }) },
  noop() {},
  goCategory(e) {
    const type = (e.currentTarget.dataset.type || 'desk')
    if (type === 'material') wx.navigateTo({ url: '/pages/material/material' })
    else {
      getApp().globalData.openCategory = type
      wx.switchTab({ url: '/pages/category/category' })
    }
  },
  goDetail(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  goSearch() { wx.navigateTo({ url: '/pages/search/search' }) },
  goCommunity() { wx.switchTab({ url: '/pages/community/community' }) },
  goPost(e) {
    getApp().globalData.openPost = +e.currentTarget.dataset.id
    wx.switchTab({ url: '/pages/community/community' })
  }
})

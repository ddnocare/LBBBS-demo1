const app = getApp()
const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const CFG = require('../../utils/config.js')

Page({
  data: {
    showAuthModal: false, showAbout: false, showProfile: false, showReserve: false, logged: false,
    inquiries: [], nickname: '萝卜用户', points: 0, couponsCount: 0, level: 'LV1',
    levelName: CFG.get('memberLevels', {})['1'] || '普通会员',
    aboutText: CFG.get('aboutContent', '一个关于原木家具与生活方式的分享空间。记录木材、工艺与真实案例，也欢迎发起话题交流。'),
    reserveForm: { name: '', phone: '', time: '' },
    funcs: [
      { key: 'fav', name: '我的收藏', icon: ICONS.heart }, { key: 'cart', name: '购物车', icon: ICONS.cart },
      { key: 'footprints', name: '我的足迹', icon: ICONS.search }, { key: 'inquiry', name: '我的询价', icon: ICONS.message },
      { key: 'reserve', name: '预约量尺', icon: ICONS.service }, { key: 'orders', name: '我的订单', icon: ICONS.home },
      { key: 'addresses', name: '地址管理', icon: ICONS.user },       { key: 'messages', name: '消息中心', icon: ICONS.message },
      { key: 'aftersales', name: '售后进度', icon: ICONS.message },
      { key: 'service', name: '客服咨询', icon: ICONS.service }, { key: 'merchant', name: '商家工作台', icon: ICONS.home },
      { key: 'search', name: '全局搜索', icon: ICONS.search }, { key: 'profile', name: '编辑资料', icon: ICONS.user },
      { key: 'clear', name: '清空数据', icon: ICONS.close }, { key: 'about', name: '关于', icon: ICONS.message }
    ]
  },
  onShow() { this.refresh() },
  refresh() {
    const that = this
    app.syncServer().then(() => {
      const g = app.globalData
      const points = g.points || 0
      that.setData({
        logged: !!g.logged,
        inquiries: g.inquiries || [],
        nickname: g.nickname || '萝卜用户',
        points, couponsCount: (g.coupons || []).length,
        level: points >= 1000 ? 'LV2' : 'LV1',
        levelName: (CFG.get('memberLevels', {})[points >= 1000 ? '2' : '1']) || (points >= 1000 ? '银卡会员' : '普通会员')
      })
    })
  },
  showAuth() { this.setData({ showAuthModal: true }) },
  hideAuth() { this.setData({ showAuthModal: false }) },
  noop() {},
  login() {
    const that = this
    api.loginCustomer().then(() => app.syncServer()).then(() => {
      that.setData({ showAuthModal: false, logged: true })
      wx.showToast({ title: '登录成功' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  hideAbout() { this.setData({ showAbout: false }) },
  onNick(e) { this.nick = e.detail.value },
  saveProfile() {
    const v = (this.nick || '').trim()
    if (!v) return wx.showToast({ title: '请输入昵称' })
    const that = this
    api.updateProfile({ name: v }).then(p => {
      app.globalData.nickname = p.name; app.globalData.logged = true; app.save()
      wx.setStorageSync('lb-nickname', p.name)
      that.setData({ showProfile: false, nickname: p.name, logged: true })
      wx.showToast({ title: '已保存' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  hideProfile() { this.setData({ showProfile: false }) },
  goCommunity() { wx.switchTab({ url: '/pages/community/community' }) },
  goLogin() { wx.navigateTo({ url: '/pages/login/login' }) },
  onFunc(e) {
    const key = e.currentTarget.dataset.key
    if (key === 'cart') wx.navigateTo({ url: '/pages/cart/cart' })
    if (key === 'fav') wx.navigateTo({ url: '/pages/list/list?type=fav' })
    if (key === 'footprints') wx.navigateTo({ url: '/pages/footprints/footprints' })
    if (key === 'search') wx.navigateTo({ url: '/pages/search/search' })
    if (key === 'inquiry') wx.navigateTo({ url: '/pages/list/list?type=inquiry' })
    if (key === 'reserve') this.setData({ showReserve: true, reserveForm: { name: '', phone: '', time: '' } })
    if (key === 'clear') {
      wx.showModal({
        title: '清空数据',
        content: '将清空当前客户的购物车、收藏、足迹、搜索历史与询价记录，确认继续？',
        confirmText: '清空',
        confirmColor: '#B25C4A',
        success: r => {
          if (!r.confirm) return
          api.clearPersonalData().catch(() => {}).then(() => {
            const g = app.globalData
            g.cart = {}; g.favorites = []; g.inquiries = []; g.inquiryRows = []
            g.footprints = []; g.searchHistory = []; g.service = []; g.serviceRating = 0
            app.save()
            this.setData({ inquiries: [], points: g.points, couponsCount: (g.coupons || []).length })
            wx.showToast({ title: '已清空' })
          })
        }
      })
    }
    if (key === 'orders') wx.navigateTo({ url: '/pages/orders/orders' })
    if (key === 'addresses') wx.navigateTo({ url: '/pages/address/address' })
    if (key === 'messages') wx.navigateTo({ url: '/pages/messages/messages' })
    if (key === 'aftersales') wx.navigateTo({ url: '/pages/aftersales/aftersales' })
    if (key === 'service') wx.navigateTo({ url: '/pages/service/service' })
    if (key === 'merchant') wx.navigateTo({ url: '/pages/merchant/home' })
    if (key === 'profile') this.setData({ showProfile: true })
    if (key === 'about') this.setData({ showAbout: true })
  },
  onReserveInput(e) { this.setData({ ['reserveForm.' + e.currentTarget.dataset.field]: e.detail.value }) },
  hideReserve() { this.setData({ showReserve: false }) },
  submitReserve() {
    const f = this.data.reserveForm
    if (!f.name || !f.time) return wx.showToast({ title: '请填写称呼和时间', icon: 'none' })
    if (f.phone && !/^1\d{10}$/.test(f.phone)) return wx.showToast({ title: '手机号格式不正确', icon: 'none' })
    const text = `预约量尺：${f.name}${f.phone ? ' · ' + f.phone : ''} · ${f.time}`
    api.addInquiry(text, 'reserve').then(() => app.syncServer()).then(() => {
      this.setData({ showReserve: false, inquiries: app.globalData.inquiries || [] })
      wx.showToast({ title: '预约成功' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

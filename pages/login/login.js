const app = getApp()
const api = require('../../utils/api.js')

Page({
  data: { agree: false },
  onPhone(e) { this.phone = e.detail.value },
  onCode(e) { this.code = e.detail.value },
  getCode() {
    if (!/^1\d{10}$/.test(this.phone || '')) return wx.showToast({ title: '请输入正确手机号', icon: 'none' })
    api.sendSmsCode(this.phone).then(() => {
      wx.showToast({ title: '验证码已发送' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  toggleAgree() { this.setData({ agree: !this.data.agree }) },
  submit() {
    if (!/^1\d{10}$/.test(this.phone || '')) return wx.showToast({ title: '请输入正确手机号', icon: 'none' })
    if (!this.code || !/^\d{4}$/.test(this.code)) return wx.showToast({ title: '请输入 4 位验证码', icon: 'none' })
    if (!this.data.agree) return wx.showToast({ title: '请先同意协议', icon: 'none' })
    api.loginBySms(this.phone, this.code, app.globalData.nickname).then(() => app.syncServer()).then(() => {
      app.globalData.logged = true; app.save()
      wx.showToast({ title: '登录成功' })
      wx.navigateBack()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

const api = require('../../utils/api.js')
const ICONS = require('../../utils/icons.js')
const app = getApp()

function normalize(p) {
  return { ...p, author: p.author_name || p.author, comments: p.comment_count || p.comments || 0 }
}

Page({
  data: {
    icons: ICONS,
    cats: ['全部','选购经验','搭配灵感','保养 DIY'], cat: '全部', posts: [], detail: null,
    comments: [], showModal: false, showComment: false, modalType: 'post', modalTitle: '发起话题'
  },
  onLoad(options) { if (options.id) this.openById(+options.id) },
  onShow() {
    this.load()
    if (app.globalData.openPost != null) {
      const id = app.globalData.openPost
      app.globalData.openPost = null
      this.openById(id)
    }
  },
  load() {
    api.posts().then(list => {
      const posts = list.map(normalize)
      app.globalData.posts = posts
      this.setData({ posts: this.filter(posts) })
    }).catch(() => {})
  },
  filter(posts) { return this.data.cat === '全部' ? posts : posts.filter(p => p.cat === this.data.cat) },
  openById(id) {
    api.post(id).then(p => {
      const detail = normalize(p)
      this.setData({ detail, comments: p.comments || [], showComment: false })
    }).catch(() => {})
  },
  switchCat(e) {
    const cat = e.currentTarget.dataset.name
    this.setData({ cat, posts: this.filter(this.data.posts || app.globalData.posts || []) })
  },
  goProduct(e) { wx.navigateTo({ url: '/pages/detail/detail?code=' + e.currentTarget.dataset.code }) },
  openPost(e) { this.openById(+e.currentTarget.dataset.id) },
  openComment() { this.setData({ showComment: true }) },
  closeComment() { this.setData({ showComment: false }) },
  onComment(e) { this.commentText = e.detail.value },
  sendComment() {
    const v = (this.commentText || '').trim()
    if (!v) { wx.showToast({ title: '请输入回复内容' }); return }
    const id = this.data.detail.id
    api.addComment(id, v).then(p => {
      this.setData({ comments: p.comments || [], detail: { ...this.data.detail, comment_count: p.comment_count }, showComment: false })
      this.load()
      wx.showToast({ title: '回复已发布' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  like() {
    const id = this.data.detail.id
    api.likePost(id).then(r => {
      const d = this.data.detail; d.likes = r.likes
      this.setData({ detail: { ...d } })
      this.load()
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  },
  newPost() { this.setData({ showModal: true, modalType: 'post', modalTitle: '发起话题' }) },
  onTitle(e) { this.title = e.detail.value },
  onBody(e) { this.body = e.detail.value },
  closeModal() { this.setData({ showModal: false }) },
  noop() {},
  publish() {
    if (!this.title || !this.body) { wx.showToast({ title: '请填写完整' }); return }
    api.createPost({ cat: '选购经验', title: this.title, body: this.body }).then(p => {
      this.setData({ showModal: false, cat: '全部', detail: null })
      this.load()
      wx.showToast({ title: '发布成功' })
    }).catch(e => wx.showToast({ title: e.message, icon: 'none' }))
  }
})

const A = '../assets/'
const screen = document.getElementById('screen')
const tabbar = document.getElementById('tabbar')
const toastEl = document.getElementById('toast')

const saved = window.LBStore ? LBStore.load() : null

const state = Object.assign({
  page: 'index',
  type: 'desk', chip: '橡木桌', keyword: '', sort: 'default',
  detail: null, material: '缅甸柚木', caseCat: '家装',
  cart: {}, favorites: [], inquiries: [], comments: {}, reviews: {},
  orders: [], addresses: [], messages: [], service: [],
  history: [], scrolls: {}, searchHistory: [], footprints: [],
  coupons: [{ id:'C1', name:'满3000减200', threshold:3000, value:200 }, { id:'C2', name:'满1000减80', threshold:1000, value:80 }],
  points: 0, walletRules: { step: 100, useDivisor: 10 }, usedCoupon: null, usePoints: false, serviceRating: 0,
  searchQuery: '', searchTab: 'product',
  modal: null, postCat: '全部', postDetail: null, detailTab: 'detail',
  materialFilter: '全部材质', priceFilter: 'all', galleryIdx: 0, selectedColor: null,
  logged: false, notify: true, nickname: '萝卜用户', user: null, pay: 'wechat', errorDemo: false,
  pending: {}
}, saved || {})

const NOTICES = [
  '萝卜BBS 家具图册持续更新，新增 12 款原木设计',
  '本周社区话题榜：实木餐桌选购避坑指南',
  '预约上门量尺服务已开放，提交后 24 小时内联系'
]

const TITLES = LBData.TITLES, CHIPS = LBData.CHIPS
const PRODUCTS = LBData.PRODUCTS, MATERIALS = LBService.materials(), CASES = LBData.CASES
let posts = Array.isArray(saved && saved.posts) ? saved.posts : LBData.POSTS.slice()
const findProduct = code => (window.LB_SERVER_PRODUCT_MAP && window.LB_SERVER_PRODUCT_MAP[code]) || LBService.findProduct(code)

function persist() {
  LBStore.save({
    cart: state.cart, favorites: state.favorites, inquiries: state.inquiries,
    comments: state.comments, reviews: state.reviews, orders: state.orders, addresses: state.addresses,
    messages: state.messages, service: state.service, posts, user: state.user,
    logged: state.logged, nickname: state.nickname, notify: state.notify,
    searchHistory: state.searchHistory, footprints: state.footprints,
    coupons: state.coupons, points: state.points, serviceRating: state.serviceRating
  })
}
function gw(name) {
  if (!window.LBGateway || typeof LBGateway[name] !== 'function') return Promise.resolve(null)
  return LBGateway[name].apply(LBGateway, Array.prototype.slice.call(arguments, 1))
    .catch(e => { toast(e.message || '操作失败'); return null })
}
function syncCart(list) {
  state.cart = {}
  ;(list || []).forEach(i => {
    const p = findProduct(i.code) || i.product
    if (p) state.cart[i.code] = { p, qty: i.qty, color: i.color || p.color }
  })
}
function syncSearchResults(result) {
  if (!result) return
  state.searchResults = result
  state.searchServerProducts = result.products || []
  state.searchServerCases = result.cases || []
  state.searchServerPosts = result.posts || []
}
function syncChat(d) {
  if (!d) return
  state.chatSessionId = d.sessionId
  state.serviceRating = d.rating || state.serviceRating
  state.service = d.list.map(m => ({ from: m.sender_role === 'customer' ? 'me' : 'bot', text: m.content, code: m.product_code }))
}

function toast(msg) {
  toastEl.textContent = msg
  toastEl.classList.add('show')
  clearTimeout(toast._t)
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 1800)
}
const BUSY = Symbol('busy')
async function once(key, fn) {
  if (state.pending[key]) { toast('正在处理，请稍候'); return BUSY }
  state.pending[key] = true
  try { return await fn() } finally { state.pending[key] = false }
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const nav = (title, back) => `<div class="nav">${back ? '<div class="back" data-act="back">‹</div>' : ''}<div class="nav-title">${esc(title)}</div><div class="nav-caps"><span>···</span><span>◎</span></div></div>`
const svg = shape => shape === 'round' ? '<svg viewBox="0 0 30 24"><ellipse cx="15" cy="8" rx="13" ry="4"/><path d="M9 12v9M21 12v9"/></svg>' : shape === 'chair' ? '<svg viewBox="0 0 30 24"><path d="M5 7h20M9 7v12M21 7v12"/></svg>' : shape === 'cabinet' ? '<svg viewBox="0 0 30 24"><rect x="4" y="3" width="22" height="19"/><path d="M15 3v19"/></svg>' : shape === 'bed' ? '<svg viewBox="0 0 30 24"><path d="M2 18h26M4 18v-7h22v7M8 11V6h14v5"/></svg>' : '<svg viewBox="0 0 30 24"><path d="M2 7h26M8 7v13M22 7v13"/></svg>'

function home() {
  const hot = PRODUCTS.desk.slice(0, 5)
  return nav(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS') + `
    <img class="hero" src="${A}banner.jpg" />
    <div class="quick-search" data-act="search"><span>搜索家具编号 / 材质 / 风格</span><span>搜索</span></div>
    <div class="notice-bar" data-act="notice"><span class="notice-tag">公告</span><span>${esc(NOTICES[0] || '')}</span><span style="margin-left:auto">更多 ›</span></div>
    <div class="home-content">
      <div class="banner" data-act="goCategory" style="background:url('${A}banner.jpg') center/cover;height:150px;border-radius:12px;display:flex;align-items:center;padding:24px;box-sizing:border-box;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.5)"><div><div style="font-size:22px;font-weight:600">近期家具上新</div><div style="font-size:13px;margin-top:8px">白橡木 · 北美胡桃 · 侘寂生活</div><div style="font-size:12px;margin-top:12px;border:1px solid rgba(255,255,255,.8);border-radius:20px;padding:6px 16px;display:inline-block">点击进入 ›</div></div></div>
      <div class="section-head"><b>品类导航</b><small data-act="goCategory">查看全部 ›</small></div>
      <div class="shortcuts">
        ${[['长桌类','desk','desk'],['圆桌类','round','round'],['椅类','chair','chair'],['柜类','cabinet','cabinet'],['床类','bed','bed'],['材质选择','material','material']].map(s => `<div class="shortcut" data-act="goCategory" data-type="${s[1]}"><div class="circle">${svg(s[2])}</div><span>${s[0]}</span></div>`).join('')}
      </div>
      <div class="section-head"><b>热门推荐</b><small data-act="goCategory">更多 ›</small></div>
      <div class="h-scroll">${hot.map(p => `<div class="mini-card" data-act="detail" data-code="${esc(p.code)}"><img src="${A}${esc(p.img)}" /><div class="n">${esc(p.code)}${esc(p.name)}</div><div class="p">¥ ${p.price}</div></div>`).join('')}</div>
      <div class="section-head"><b>案例灵感</b><small data-act="goCases">全部案例 ›</small></div>
      <div class="h-scroll">${LBData.CASES.slice(0, 4).map((c, i) => `<div class="mini-card" data-act="case" data-idx="${i}"><img src="${A}${esc(c.img)}" style="height:100px;object-fit:cover" /><div class="n">${esc(c.title)}</div><div class="p">${esc(c.material)}</div></div>`).join('')}</div>
      <div class="story" data-act="about"><h4>关于${esc(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS')}</h4><p>${esc(state.config && state.config.aboutContent ? state.config.aboutContent : '一个关于原木家具与日常生活的分享空间。我们记录木材、工艺与真实入住案例，也欢迎你在这里发起话题、交换经验。')}</p><p style="color:#A6844F;margin-top:6px">了解更多 ›</p></div>
      <div class="section-head"><b>社区热帖</b><small data-act="goCommunity">进入社区 ›</small></div>
      ${posts.slice(0, 2).map(p => `<div class="post-mini" data-act="post" data-id="${p.id}"><b>${esc(p.title)}</b><p>${esc(p.body.slice(0, 40))}…</p><div class="meta">${esc(p.author)} · ${p.likes} 赞 · ${(state.comments[p.id] || []).length + p.comments} 评论</div></div>`).join('')}
    </div>`
}

function filteredProducts() {
  const opts = { type: state.type, chip: state.chip, keyword: state.keyword,
    material: state.materialFilter, price: state.priceFilter, sort: state.sort }
  if (!window.LB_SERVER_PRODUCTS) return LBService.filterProducts(opts)
  let list = window.LB_SERVER_PRODUCTS.slice()
  if (opts.type) {
    const codes = Object.values(LBData.PRODUCTS[opts.type] || {}).map(p => p.code)
    list = list.filter(p => codes.includes(p.code))
  }
  if (opts.chip) list = list.filter(p => p.chip === opts.chip)
  if (opts.material && opts.material !== '全部材质') list = list.filter(p => p.material === opts.material)
  if (opts.keyword) list = list.filter(p => (p.code + p.name + p.material + p.tag).includes(opts.keyword))
  if (opts.sort === 'up') list.sort((a, b) => a.price - b.price)
  if (opts.sort === 'down') list.sort((a, b) => b.price - a.price)
  if (opts.sort === 'sales') list.sort((a, b) => b.sales - a.sales)
  return list
}
const productCard = p => `<div class="product" data-act="detail" data-code="${esc(p.code)}"><img src="${A}${esc(p.img)}" /><div class="n">${esc(p.code)}${esc(p.name)}</div><div class="tagline">${esc(p.tag)} · ${esc(p.material)}</div><div class="p">¥ ${p.price}<span>${esc(p.rating)} 分 · 已售${p.sales}</span></div></div>`

function category() {
  const list = filteredProducts()
  return nav(TITLES[state.type] || '商品分类', true) + `
    <div class="search"><span>⌕</span><input id="kw" placeholder="请输入编号或品类" value="${esc(state.keyword)}" /></div>
    <div class="chips">${CHIPS.map(c => `<div class="chip ${c === state.chip ? 'on' : ''}" data-act="chip" data-name="${c}">${c}</div>`).join('')}</div>
    <div class="chips">${LBData.MATERIAL_LIST.map(c => `<div class="chip ${c === state.materialFilter ? 'on' : ''}" data-act="materialFilter" data-name="${c}">${c}</div>`).join('')}</div>
    <div class="chips">${[['all','全部价格'],['low','¥2000以下'],['mid','¥2000-5000'],['high','¥5000以上']].map(c => `<div class="chip ${c[0] === state.priceFilter ? 'on' : ''}" data-act="priceFilter" data-name="${c[0]}">${c[1]}</div>`).join('')}</div>
    <div class="sortbar">${[['default','综合'],['sales','销量优先'],['up','价格从低到高'],['down','价格从高到低']].map(s => `<span class="${state.sort === s[0] ? 'on' : ''}" data-act="sort" data-name="${s[0]}">${s[1]}</span>`).join('')}</div>
    <div class="result-count">共 ${list.length} 件商品</div>
    ${list.length ? `<div class="products">${list.map(productCard).join('')}</div>` : `<div class="empty-state">没有找到匹配的家具<br/>试试其他品类或关键词<br/><span class="link" data-act="resetFilter">清空筛选</span></div>`}`
}

function detail() {
  const p = findProduct(state.detail)
  if (!p) return category()
  const faved = state.favorites.includes(p.code)
  const c = LBService.caseByProduct(p.code)
  const relatedPosts = LBService.postsByProduct(p.code)
  const reviews = (state.reviews[p.code] || []).concat(LBService.reviews(p.code))
  return nav('商品详情', true) + `
    <div class="gallery">
      <img class="detail-hero" src="${A}${esc(p.gallery[state.galleryIdx] || p.img)}" />
      <div class="thumbs">${p.gallery.map((g, i) => `<img class="${i === state.galleryIdx ? 'on' : ''}" src="${A}${esc(g)}" data-act="gallery" data-idx="${i}" />`).join('')}</div>
    </div>
    <div class="detail-info"><h2>${esc(p.code)}${esc(p.name)}</h2><div class="code">${esc(p.tag)} · 评分 ${esc(p.rating)} · 已售 ${p.sales} · 库存 ${p.stock}</div><div class="price">¥ ${p.price}</div>
      <div class="color-row"><span>颜色</span>${['原木色','浅胡桃','深胡桃','哑光黑'].map(col => `<span class="color ${col === (state.selectedColor || p.color) ? 'on' : ''}" data-act="chooseColor" data-name="${col}">${col}</span>`).join('')}</div>
    </div>
    <div class="detail-tabs">${[['detail','商品详情'],['spec','规格参数'],['review','用户评价'],['related','同款推荐']].map(t => `<div class="${state.detailTab === t[0] ? 'on' : ''}" data-act="detailTab" data-name="${t[0]}">${t[1]}</div>`).join('')}</div>
    <div class="desc">${state.detailTab === 'spec'
      ? `<div class="spec"><span>材质</span><span>${esc(p.material)}</span></div><div class="spec"><span>尺寸</span><span>${esc(p.size)}</span></div><div class="spec"><span>涂装</span><span>${esc(state.selectedColor || p.color)} · 木蜡油 / 哑光清漆可选</span></div><div class="spec"><span>工艺</span><span>实木榫卯 / 手工打磨</span></div><div class="spec"><span>发货</span><span>现货 3 天 / 定制 15-20 个工作日</span></div><div class="spec"><span>安装</span><span>同城免费上门安装</span></div>`
      : state.detailTab === 'related'
      ? `<div class="related-note">同为「${esc(p.material)}」材质的家具</div><div class="products">${LBService.related(p.code).map(productCard).join('')}</div>`
      : state.detailTab === 'review'
      ? `<div class="review-head"><b>${esc(p.rating)} 分</b><span>共 ${reviews.length} 条评价</span><span class="link" data-act="writeReview">写评价</span></div>${reviews.map(r => `<div class="review"><div class="rh"><b>${esc(r.author)}</b><span>${esc(r.rating)} 分 · ${esc(r.date)}</span></div><div class="rt">${esc(r.title)}</div><div class="rb">${esc(r.body)}</div></div>`).join('')}`
      : `<p>${esc(p.desc)}</p>
        ${c ? `<div class="link-card" data-act="viewCase" data-idx="${LBData.CASES.indexOf(c)}"><div class="lc-t">同款案例 · ${esc(c.title)}</div><div class="lc-d">${esc(c.desc)}</div><div class="lc-more">查看案例 ›</div></div>` : ''}
        ${relatedPosts.length ? `<div class="link-card" data-act="viewPost" data-id="${relatedPosts[0].id}"><div class="lc-t">社区讨论 · ${esc(relatedPosts[0].title)}</div><div class="lc-d">${esc(relatedPosts[0].body.slice(0, 50))}…</div><div class="lc-more">去看看 ›</div></div>` : ''}`}</div>
    <div class="action-bar">
      <div class="mini" data-act="fav">${faved ? '已收藏' : '收藏'}</div>
      <div class="mini" data-act="goCart">购物车</div>
      <div class="btn cart" data-act="addCart">加入购物车</div>
      <div class="btn buy" data-act="inquire">立即询价</div>
    </div>`
}

function cart() {
  const items = Object.values(state.cart)
  const total = items.reduce((s, i) => s + i.qty * i.p.price, 0)
  return nav('购物车', true) + `
    ${items.length ? `<div class="cart-list">${items.map(i => `<div class="cart-item"><img src="${A}${esc(i.p.img)}" /><div class="info"><div class="nm">${esc(i.p.code)}${esc(i.p.name)}</div><div class="pr">¥ ${i.p.price}</div><div class="qty"><b data-act="qty" data-code="${esc(i.p.code)}" data-d="-1">−</b><i>${i.qty}</i><b data-act="qty" data-code="${esc(i.p.code)}" data-d="1">＋</b></div></div></div>`).join('')}</div>
    <div class="cart-foot"><span class="clear" data-act="clearCart">清空</span><div class="total">合计 <b>¥ ${total}</b></div><span class="clear" data-act="submitCart">询价</span><div class="submit" data-act="checkout">去结算</div></div>` : `<div class="empty-state">购物车还是空的<br/>去挑选一件喜欢的家具吧<br/><span class="link" data-act="goCategory">去挑选家具 ›</span></div>`}`
}

function material() {
  const m = MATERIALS[state.material]
  return nav('材质选择', true) + `
    <div class="notice">产品图册持续更新中，更多家具款式敬请期待</div>
    <img class="cover" src="${A}material.jpg" />
    <div class="chips">${Object.keys(MATERIALS).map(k => `<div class="chip ${k === state.material ? 'on' : ''}" data-act="material" data-name="${k}">${k}</div>`).join('')}</div>
    <div class="guide"><div class="guide-en">ZWOD ${esc(m.en)} GUIDE</div><div class="guide-title">${esc(state.material)}实木家具常见问题</div>
      ${m.faqs.map((f, i) => `<div class="qa ${i === 0 ? 'open' : ''}"><div class="q" data-act="accordion">${esc(f[0])}<span>${i === 0 ? '−' : '+'}</span></div><div class="a">${esc(f[1])}</div></div>`).join('')}
    </div>`
}

function cases() {
  const list = LBService.cases(state.caseCat)
  return nav(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS') + `<div class="section-title">案例展示</div><div class="underline"></div>
    <div class="cases-body"><div class="case-side">${['家装','商业空间','工厂实拍'].map(c => `<div class="${c === state.caseCat ? 'on' : ''}" data-act="caseCat" data-name="${c}">${c}</div>`).join('')}</div>
    <div class="case-grid">${list.map(c => `<div class="case-card" data-act="case" data-idx="${CASES.indexOf(c)}"><img src="${A}${esc(c.img)}" /><div class="t">${esc(c.title)}</div><div class="p">${esc(c.place)}</div><div class="case-product">同款 ${esc(c.product)}</div></div>`).join('')}</div></div>`
}

function community() {
  const cats = ['全部', '选购经验', '搭配灵感', '保养 DIY']
  const list = state.postCat === '全部' ? posts : posts.filter(p => p.cat === state.postCat)
  return nav('萝卜社区') + `
    <div class="community-head"><b>萝卜社区</b><span data-act="newPost">发起话题</span></div>
    <div class="community-tags">${cats.map(c => `<div class="chip ${c === state.postCat ? 'on' : ''}" data-act="postCat" data-name="${c}">${c}</div>`).join('')}</div>
    <div class="post-list">${list.map(p => { const pr = p.product && findProduct(p.product); return `<div class="post" data-act="post" data-id="${p.id}"><span class="tag">${esc(p.cat)}</span><h4>${esc(p.title)}</h4><p>${esc(p.body.slice(0, 48))}…</p>${pr ? `<div class="post-product" data-act="detail" data-code="${esc(pr.code)}"><img src="${A}${esc(pr.img)}" /><div><b>${esc(pr.code)}${esc(pr.name)}</b><span>¥${pr.price} · 查看同款 ›</span></div></div>` : ''}<div class="meta"><span>${esc(p.author)}</span><span>${p.likes} 赞</span><span>${(state.comments[p.id] || []).length + p.comments} 回复</span></div></div>` }).join('')}</div>`
}

function postDetail() {
  const p = posts.find(x => x.id === state.postDetail)
  if (!p) return community()
  const cs = state.comments[p.id] || []
  const pr = p.product && findProduct(p.product)
  return nav('话题详情', true) + `<div class="post-detail"><span class="tag">${esc(p.cat)}</span><h2>${esc(p.title)}</h2><div class="meta" style="font-size:12px;color:#999">${esc(p.author)} · ${p.likes} 赞 · ${cs.length} 条回复</div><div class="body">${esc(p.body)}</div>
    ${pr ? `<div class="link-card" data-act="detail" data-code="${esc(pr.code)}"><div class="lc-t">话题同款 · ${esc(pr.code)}${esc(pr.name)}</div><div class="lc-d">¥${pr.price} · ${esc(pr.material)} · ${esc(pr.size)}</div><div class="lc-more">查看商品详情 ›</div></div>` : ''}
    <div style="margin-top:30px;display:flex;gap:10px"><div style="flex:1;text-align:center;padding:12px;background:#EFEAE0;border-radius:20px;cursor:pointer" data-act="like" data-id="${p.id}">点赞 ${p.likes}</div><div style="flex:1;text-align:center;padding:12px;background:#A6844F;color:#fff;border-radius:20px;cursor:pointer" data-act="comment">写回复</div></div>
    <div style="font-size:14px;font-weight:600;margin-top:26px">全部回复</div>
    ${cs.length ? cs.map(c => `<div class="comment"><b>${esc(c.author)}</b><p>${esc(c.body)}</p></div>`).join('') : '<div class="empty-state" style="padding:30px 0">还没有回复，来说两句吧</div>'}
  </div>`
}

function mine() {
  const funcs = [
    ['收藏','favList','♡'],['购物车','goCart','▤'],['询价单','inquiryList','✎'],['订单','orders','▧'],
    ['地址','addresses','⌖'],['消息','messages','✉'],['客服','service','☏'],['预约','reserve','◷'],
    ['设计系统','design','◈'],['浏览足迹','footprints','◷'],['设置','settings','⚙']
  ]
  return nav('个人中心') + `
    <div class="user"><div class="avatar">萝</div><div class="user-info"><div class="n" data-act="profile">${state.logged ? esc(state.nickname) : '请点击登录'}</div><div class="t">${state.logged ? '欢迎回到萝卜BBS' : '注册/登录享更多特权'}</div></div><div class="login-btn" data-act="${state.logged ? 'profile' : 'auth'}">${state.logged ? '已登录' : '立即登录'}</div></div>
    <div class="member-card"><div><b>${esc((state.config && state.config.memberLevels && (state.config.memberLevels[state.points >= 1000 ? '2' : '1'] || state.config.memberLevels[state.points >= 1000 ? 2 : 1])) || (state.points >= 1000 ? '银卡会员' : '普通会员'))}</b><span>积分 ${state.points} · 优惠券 ${state.coupons.length} 张</span></div><div class="mc-level">${state.points >= 1000 ? 'LV2' : 'LV1'}</div></div>
    <div class="panel"><h3>我的功能</h3><div class="funcs">${funcs.map(f => `<div class="func" data-act="${f[1]}"><div class="fi">${f[2]}</div><span>${f[0]}</span></div>`).join('')}</div></div>
    <div class="panel"><h3>我的询价</h3>${(state.inquiryRows || []).slice(0, 3).map((i, idx) => `<div class="list-row"><span>${esc(i.title || i.text)} · ${esc(i.desc || i.status || '待回复')}</span><span class="del" data-act="delInquiry" data-idx="${idx}">删除</span></div>`).join('') || '<div class="list-row"><span>暂无询价记录</span><span>›</span></div>'}<div class="list-row" data-act="inquiryList"><span>查看全部</span><span>›</span></div></div>
    <div class="panel"><h3>更多</h3><div class="list-row" data-act="goCommunity"><span>萝卜社区</span><span>›</span></div><div class="list-row" data-act="login"><span>${state.logged ? '账号与安全' : '登录 / 注册'}</span><span>›</span></div><div class="list-row" data-act="about"><span>关于萝卜BBS</span><span>›</span></div></div>`
}

function favListView() {
  const items = state.favorites.map(c => findProduct(c)).filter(Boolean)
  return nav('我的收藏', true) + `<div style="padding:12px">${items.length ? items.map(p => `<div class="cart-item"><img src="${A}${esc(p.img)}" /><div class="info"><div class="nm" data-act="detail" data-code="${esc(p.code)}">${esc(p.code)}${esc(p.name)} · ¥${p.price}</div><div class="pr"><span data-act="delFav" data-code="${esc(p.code)}" style="color:#B25C4A">移除收藏</span></div></div></div>`).join('') : '<div class="empty-state">还没有收藏的家具<br/><span class="link" data-act="goCategory">去挑几件 ›</span></div>'}</div>`
}
function inquiryListView() {
  const rows = state.inquiryRows || state.inquiries.map((x, i) => ({ id: null, title: x, desc: '待回复' }))
  return nav('我的询价', true) + `<div style="padding:12px">${rows.length ? rows.map((x, idx) => `<div class="list-row"><span>${esc(x.title || x.text)} · ${esc(x.desc || x.status || '待回复')}</span><span class="del" data-act="delInquiry" data-idx="${idx}">删除</span></div>`).join('') : '<div class="empty-state">暂无询价记录<br/><span class="link" data-act="goCategory">去逛逛 ›</span></div>'}</div>`
}

function modalHtml() {
  if (!state.modal) return ''
  const m = state.modal
  if (m.type === 'auth') return `<div class="modal-mask"><div class="modal"><div class="title">微信授权</div><div class="body"><div class="brand">萝</div><div class="brand-name">萝卜BBS</div><div class="permission-title">申请获取以下权限</div><div class="permission">获取您的公开信息（头像、昵称等）</div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="authConfirm">确认授权</div></div></div></div>`
  if (m.type === 'notice') return `<div class="modal-mask"><div class="modal"><div class="title">公告与动态</div><div class="body">${NOTICES.map((n, i) => `<div class="list-row"><span>${i + 1}. ${esc(n)}</span></div>`).join('')}</div><div class="actions"><div data-act="closeModal">知道了</div></div></div></div>`
  if (m.type === 'case') { const c = CASES[m.idx]; return `<div class="modal-mask"><div class="modal"><div class="title">${esc(c.title)}</div><div class="body"><img src="${A}${esc(c.img)}" style="width:100%;border-radius:8px" /><div style="text-align:left;font-size:13px;line-height:1.9;color:#6F6A5F;margin-top:12px">${esc(c.desc)}</div><div class="case-meta">用材：${esc(c.material)}</div></div><div class="actions" style="font-size:13px"><div data-act="closeModal">关闭</div><div data-act="caseInquire">咨询同款</div><div data-act="caseMaterial">看材质</div><div data-act="caseProduct">看同款</div></div></div></div>` }
  if (m.type === 'newPost') return `<div class="modal-mask"><div class="modal"><div class="title">发起话题</div><div class="body"><div class="form-field"><label>分类</label><select id="postCatSel" style="width:100%;padding:9px;border:1px solid var(--line);border-radius:8px"><option>选购经验</option><option>搭配灵感</option><option>保养 DIY</option></select></div><div class="form-field"><label>标题</label><input id="postTitle" placeholder="说点什么吧" /></div><div class="form-field"><label>内容</label><textarea id="postBody" placeholder="分享你的经验或问题"></textarea></div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="publish">发布</div></div></div></div>`
  if (m.type === 'comment') return `<div class="modal-mask"><div class="modal"><div class="title">写回复</div><div class="body"><div class="form-field"><label>回复内容</label><textarea id="commentBody" placeholder="友善地分享你的想法"></textarea></div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="sendComment">发布回复</div></div></div></div>`
  if (m.type === 'reserve') return `<div class="modal-mask"><div class="modal"><div class="title">预约上门量尺</div><div class="body"><div class="form-field"><label>称呼</label><input id="rsName" placeholder="怎么称呼您" /></div><div class="form-field"><label>联系电话</label><input id="rsPhone" placeholder="手机号码" /></div><div class="form-field"><label>预计时间</label><input id="rsTime" placeholder="例如：本周末" /></div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="reserveSubmit">提交预约</div></div></div></div>`
  if (m.type === 'profile') return `<div class="modal-mask"><div class="modal"><div class="title">编辑资料</div><div class="body"><div class="form-field"><label>昵称</label><input id="nickInput" value="${esc(state.nickname)}" /></div><div class="permission" style="font-size:12px;color:#8D887C;text-align:center">资料将同步到服务端账号</div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="saveProfile">保存</div></div></div></div>`
  if (m.type === 'settings') return `<div class="modal-mask"><div class="modal"><div class="title">设置</div><div class="body"><div class="list-row" data-act="profile"><span>个人资料</span><span>${esc(state.nickname)} ›</span></div><div class="list-row" data-act="toggleNotify"><span>消息通知</span><span>${state.notify ? '已开启' : '已关闭'}</span></div>${state.logged ? '<div class="list-row" data-act="logout"><span>退出登录</span><span>›</span></div>' : ''}<div class="list-row" data-act="clearData"><span>清空本地数据</span><span>›</span></div></div><div class="actions"><div data-act="closeModal">关闭</div></div></div></div>`
  if (m.type === 'about') return `<div class="modal-mask"><div class="modal"><div class="title">关于${esc(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS')}</div><div class="body"><div class="brand">萝</div><div class="brand-name">${esc(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS')}</div><div style="font-size:13px;line-height:2;color:#6F6A5F;margin-top:14px;text-align:left">${esc(state.config && state.config.aboutContent ? state.config.aboutContent : '一个关于原木家具与生活方式的分享空间。')}<br/>版本 1.4.0 · 独立复刻预览版</div></div><div class="actions"><div data-act="closeModal">关闭</div></div></div></div>`
  if (m.type === 'address') { const a = m.address || {}; return `<div class="modal-mask"><div class="modal"><div class="title">${m.idx != null ? '编辑' : '新增'}地址</div><div class="body"><div class="form-field"><label>收货人</label><input id="adName" value="${esc(a.name || '')}" placeholder="姓名" /></div><div class="form-field"><label>手机号</label><input id="adPhone" value="${esc(a.phone || '')}" placeholder="手机号" /></div><div class="form-field"><label>详细地址</label><input id="adDetail" value="${esc(a.detail || '')}" placeholder="省市区 + 街道门牌" /></div><div class="form-field"><label>设为默认</label><select id="adDef"><option ${a.def ? 'selected' : ''}>是</option><option ${!a.def ? 'selected' : ''}>否</option></select></div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="saveAddress">保存</div></div></div></div>` }
  if (m.type === 'rate') return `<div class="modal-mask"><div class="modal"><div class="title">评价本次服务</div><div class="body"><div class="stars">${[1,2,3,4,5].map(n => `<span data-act="setStar" data-n="${n}">${state.serviceRating >= n ? '★' : '☆'}</span>`).join('')}</div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="saveRating">提交</div></div></div></div>`
  if (m.type === 'review') return `<div class="modal-mask"><div class="modal"><div class="title">写评价</div><div class="body"><div class="form-field"><label>一句话评价</label><input id="rvTitle" placeholder="例如：质感很好" /></div><div class="form-field"><label>详细体验</label><textarea id="rvBody" placeholder="说说你的使用感受"></textarea></div></div><div class="actions"><div data-act="closeModal">取消</div><div data-act="saveReview">发布</div></div></div></div>`
  if (m.type === 'pay') return `<div class="modal-mask"><div class="modal"><div class="title">确认支付</div><div class="body" style="text-align:center"><div class="brand">¥</div><div class="brand-name">${esc(m.total)}</div><div class="permission-title">订单 ${esc(m.no)}</div><div class="permission">确认后服务端会创建支付流水并等待回调结果</div></div><div class="actions"><div data-act="cancelPay" data-pid="${esc(m.pid)}">取消支付</div><div data-act="confirmPay" data-pid="${esc(m.pid)}">确认支付</div></div></div></div>`
  if (m.type === 'order') { const o = state.orders[m.idx]; return `<div class="modal-mask"><div class="modal"><div class="title">订单详情</div><div class="body"><div style="text-align:left"><div class="order-no">${esc(o.no)} · ${esc(o.status)}</div>${o.items.map(it => { const p = it.p || findProduct(it.code); return `<div class="oi"><img src="${A}${esc((p && p.img) || it.img || '')}"/><span>${esc(it.code || (p && p.code))}${esc(it.name || (p && p.name))} ×${it.qty}</span></div>` }).join('')}<div class="order-total">商品 ¥${o.subtotal || o.total} · 优惠 -¥${o.discount || 0}<br/>实付 ¥${o.total}</div><div class="muted">优惠券：${esc(o.coupon || '无')} · 支付方式：${esc(o.pay || '微信支付')}<br/>收货：${esc(o.address ? o.address.name + ' ' + o.address.detail : '未填写')}</div></div></div><div class="actions" style="font-size:13px"><div data-act="closeModal">关闭</div>${o.status === '待收货' ? `<div data-act="nextStatus" data-idx="${m.idx}">确认收货</div>` : ''}<div data-act="reorder" data-idx="${m.idx}">再次购买</div>${o.status !== '售后中' ? `<div data-act="afterSale" data-idx="${m.idx}">申请售后</div>` : ''}</div></div></div>` }
  return ''
}

function login() {
  return nav('会员登录', true) + `<div class="login-page">
    <div class="login-brand">萝</div><h2>登录萝卜BBS</h2>
    <div class="form-field"><label>手机号</label><input id="phone" placeholder="请输入手机号" /></div>
    <div class="form-field"><label>验证码</label><div class="code-row"><input id="smsCode" placeholder="6 位验证码" /><span data-act="getCode">获取验证码</span></div></div>
    <div class="agree" data-act="toggleAgree"><span>${state.agree ? '☑' : '☐'}</span> 我已阅读并同意《用户协议》与《隐私政策》</div>
    <div class="primary-btn" data-act="submitLogin">登录 / 注册</div>
    <div class="login-tip">验证码由服务端校验，请在短信中获取后填写</div>
  </div>`
}

function addresses() {
  return nav('收货地址', true) + `<div class="addr-list">
    ${state.addresses.length ? state.addresses.map((a, i) => `<div class="addr-card"><div class="an">${esc(a.name)} <span>${esc(a.phone)}</span>${a.def ? '<em>默认</em>' : ''}</div><div class="ad">${esc(a.detail)}</div><div class="aa"><span data-act="setDefault" data-idx="${i}">${a.def ? '已设为默认' : '设为默认'}</span><span data-act="editAddress" data-idx="${i}">编辑</span><span class="del" data-act="delAddress" data-idx="${i}">删除</span></div></div>`).join('') : '<div class="empty-state">还没有收货地址<br/><span class="link" data-act="newAddress">新增地址</span></div>'}
  </div><div class="primary-btn fixed-bottom" data-act="newAddress">新增收货地址</div>`
}

function checkout() {
  const items = Object.values(state.cart)
  if (!items.length) return nav('确认订单', true) + '<div class="empty-state">购物车为空<br/><span class="link" data-act="goCategory">去挑选家具</span></div>'
  const subtotal = items.reduce((s, i) => s + i.qty * i.p.price, 0)
  const rules = state.walletRules || { step: 100, useDivisor: 10 }
  const coupon = state.coupons.find(c => c.id === state.usedCoupon && subtotal >= c.threshold &&
    (c.usable === true || (c.usable === undefined && c.status !== 'USED' && c.status !== 'CANCELED')))
  const couponOff = coupon ? coupon.value : 0
  const pointsOff = state.usePoints ? Math.min(Math.floor(state.points / rules.step) * rules.step / rules.useDivisor, Math.max(0, subtotal - couponOff)) : 0
  const total = subtotal - couponOff - pointsOff
  const addr = state.addresses.find(a => a.def) || state.addresses[0]
  return nav('确认订单', true) + `<div class="checkout">
    <div class="checkout-card" data-act="addresses"><div class="ct">${addr ? esc(addr.name) + ' ' + esc(addr.phone) : '请选择收货地址'}</div><div class="cd">${addr ? esc(addr.detail) : '点击添加'}</div><span>›</span></div>
    <div class="checkout-card"><div class="ct">商品清单</div>${items.map(i => `<div class="co"><img src="${A}${esc(i.p.img)}" /><div><div>${esc(i.p.code)}${esc(i.p.name)}</div><div class="muted">${esc(i.color || '原木色')} · ¥${i.p.price} × ${i.qty}</div></div></div>`).join('')}</div>
    <div class="checkout-card"><div class="ct">优惠券</div><div class="pay-row ${state.usedCoupon ? '' : 'on'}" data-act="chooseCoupon" data-id="">${state.usedCoupon ? '○' : '◉'} 不使用优惠券</div>${state.coupons.filter(c => c.usable !== false && c.status !== 'USED' && c.status !== 'CANCELED').map(c => `<div class="pay-row ${subtotal < c.threshold ? 'disabled' : ''} ${state.usedCoupon === c.id ? 'on' : ''}" data-act="chooseCoupon" data-id="${esc(c.id)}">${state.usedCoupon === c.id ? '◉' : '○'} ${esc(c.name)}${subtotal < c.threshold ? '（未满足）' : ''}</div>`).join('')}</div>
    <div class="checkout-card"><div class="ct">积分抵扣</div><div class="pay-row ${state.usePoints ? 'on' : ''}" data-act="togglePoints">${state.usePoints ? '◉' : '○'} 使用积分（${state.points} 积分，${rules.step} 积分抵 ¥${rules.step / rules.useDivisor}）</div></div>
    <div class="checkout-card"><div class="ct">支付方式</div>${[['wechat','微信支付'],['alipay','支付宝'],['cod','货到付款']].map(p => `<div class="pay-row" data-act="choosePay" data-name="${p[0]}"><span>${state.pay === p[0] ? '◉' : '○'}</span> ${p[1]}</div>`).join('')}</div>
    <div class="checkout-card"><div class="ct">订单备注</div><input id="remark" placeholder="选填，如送货时间" /></div>
  </div><div class="cart-foot"><div class="total">商品 ¥${subtotal} · 优惠 -¥${couponOff + pointsOff}<br/>实付款 <b>¥ ${total}</b></div><div class="submit" data-act="submitOrder">提交订单</div></div>`
}

function orders() {
  return nav('我的订单', true) + `<div class="order-list">${state.orders.length ? state.orders.map((o, i) => `<div class="order-card" data-act="orderDetail" data-idx="${i}"><div class="oh"><span>订单号 ${esc(o.no)}</span><em>${esc(o.status)}</em></div>${o.items.map(it => { const p = it.p || findProduct(it.code); return `<div class="oi"><img src="${A}${esc((p && p.img) || it.img || '')}"/><span>${esc(it.code || (p && p.code))}${esc(it.name || (p && p.name))} ×${it.qty}</span></div>` }).join('')}<div class="of">合计 ¥${o.total}</div>${o.status === '待支付' ? `<div class="pay-cta" data-act="payOrder" data-no="${esc(o.no)}" data-pid="${esc(o.paymentId || '')}" data-total="${o.total}">去支付 ¥${o.total} ›</div>` : ''}</div>`).join('') : '<div class="empty-state">还没有订单<br/><span class="link" data-act="goCategory">去逛逛 ›</span></div>'}</div>`
}

function messages() {
  return nav('消息中心', true) + `<div class="msg-tools"><span data-act="readAll">全部标为已读</span><span data-act="clearMessages">清空消息</span></div><div class="msg-list">${state.messages.length ? state.messages.map((m, i) => `<div class="msg ${m.read ? '' : 'unread'}" data-act="messageLink" data-idx="${i}" data-link="${esc(m.link || 'messages')}"><div class="mt">${esc(m.title)}</div><div class="mb">${esc(m.body)}</div><div class="mf">${esc(m.time)}</div></div>`).join('') : '<div class="empty-state">暂无消息</div>'}</div>`
}

function service() {
  return nav('客服咨询', true) + `<div class="chat">
    <div class="chat-tip">萝卜家具顾问 · 通常几分钟内回复</div>
    <div class="chat-list">${state.service.length ? state.service.map(m => m.code ? `<div class="bubble bot chat-product" data-act="detail" data-code="${esc(m.code)}"><b>${esc(m.text)}</b><span>${esc(findProduct(m.code).code)}${esc(findProduct(m.code).name)} · ¥${findProduct(m.code).price} · 查看详情 ›</span></div>` : `<div class="bubble ${esc(m.from)}">${esc(m.text)}</div>`).join('') : `<div class="bubble bot">${esc(state.config && state.config.customerServiceGreeting ? state.config.customerServiceGreeting : '你好，我是萝卜BBS 家具顾问，想了解哪款家具呢？')}</div>`}</div>
    <div class="quick">${['这款桌子是什么木材？','多久可以发货？','可以定制尺寸吗？'].map(q => `<span data-act="quickAsk" data-q="${esc(q)}">${esc(q)}</span>`).join('')}</div>
    <div class="chat-input"><input id="chatText" placeholder="输入你的问题" /><span data-act="sendChat">发送</span></div>
    <div class="service-foot"><span data-act="rateService">${state.serviceRating ? `本次服务已评价 ${state.serviceRating} 星` : '评价本次服务'}</span></div>
  </div>`
}

function design() {
  return nav('设计系统', true) + `<div class="design-page">
    <div class="ds-block"><h3>色彩</h3><div class="swatches">${[['--bg','背景'],['--surface','卡片'],['--accent','主色'],['--accent-dark','深主色'],['--ink','正文'],['--muted','辅助']].map(c => `<div><i style="background:var(${c[0]})"></i><span>${c[1]}</span></div>`).join('')}</div></div>
    <div class="ds-block"><h3>字阶</h3><div class="type-scale"><div><b>24px</b><span>页面标题</span></div><div><b>17px</b><span>区块标题</span></div><div><b>14px</b><span>正文</span></div><div><b>12px</b><span>辅助信息</span></div></div></div>
    <div class="ds-block"><h3>间距节奏</h3><div class="spacing">${[4,8,12,16,24].map(n => `<div><i style="width:${n * 4}px"></i><span>${n * 4}px</span></div>`).join('')}</div></div>
    <div class="ds-block"><h3>按钮</h3><div class="ds-row"><span class="ds-btn primary">主要按钮</span><span class="ds-btn ghost">次要按钮</span><span class="ds-btn disabled">禁用</span></div></div>
    <div class="ds-block"><h3>商品卡片</h3><div class="products">${PRODUCTS.desk.slice(0,2).map(productCard).join('')}</div></div>
    <div class="ds-block"><h3>状态演示</h3><div class="ds-row"><span class="ds-state" data-act="demoLoading">加载中</span><span class="ds-state" data-act="demoError">请求失败</span><span class="ds-state" data-act="demoEmpty">空状态</span></div>
    ${state.errorDemo === 'loading' ? '<div class="skeleton"><i></i><i></i><i></i></div>' : ''}
    ${state.errorDemo === 'error' ? '<div class="error-box">网络异常，请重试 <span data-act="demoRetry">重试</span></div>' : ''}
    ${state.errorDemo === 'empty' ? '<div class="empty-state">这里还没有内容</div>' : ''}
    </div>
  </div>`
}

function searchPage() {
  const q = state.searchQuery.trim()
  const products = q ? (state.searchServerProducts || LBService.filterProducts({ keyword: q })) : []
  const cases = q ? (state.searchServerCases || CASES.filter(c => (c.title + c.place + c.material + c.desc).indexOf(q) >= 0)) : []
  const foundPosts = q ? (state.searchServerPosts || posts.filter(p => (p.title + p.body + p.cat).indexOf(q) >= 0)) : []
  const tabs = [['product', `商品 ${products.length}`], ['case', `案例 ${cases.length}`], ['post', `话题 ${foundPosts.length}`]]
  const caseRows = cases.map(c => {
    const extra = c.extra || {}
    const idx = CASES.findIndex(x => x.title === (c.title || extra.title))
    return `<div class="search-row" data-act="case" data-idx="${idx < 0 ? 0 : idx}"><b>${esc(c.title || extra.title)}</b><span>${esc(extra.material || c.material || '')} · ${esc(extra.place || c.place || '')}</span></div>`
  }).join('')
  const list = state.searchTab === 'case' ? caseRows
    : state.searchTab === 'post' ? foundPosts.map(p => `<div class="search-row" data-act="post" data-id="${p.id}"><b>${esc(p.title)}</b><span>${esc(p.cat)} · ${esc(p.author_name || p.author || '')}</span></div>`).join('')
    : products.map(productCard).join('')
  return nav('搜索', true) + `<div class="search"><span>⌕</span><input id="globalSearch" value="${esc(q)}" placeholder="搜索商品 / 案例 / 话题" /></div>
    ${q ? `<div class="search-tabs">${tabs.map(t => `<span class="${state.searchTab === t[0] ? 'on' : ''}" data-act="searchTab" data-name="${t[0]}">${t[1]}</span>`).join('')}</div><div class="${state.searchTab === 'product' ? 'products' : 'search-list'}">${list || '<div class="empty-state">没有找到相关内容</div>'}</div>`
    : `<div class="search-panel"><div class="sp-title">热门搜索</div><div class="hot-words">${String(state.config && state.config.hotSearchWords ? state.config.hotSearchWords : '沙发,床垫,衣柜,餐桌,书桌').split(',').filter(Boolean).map(w => `<span data-act="hotWord" data-name="${esc(w)}">${esc(w)}</span>`).join('')}</div>
      <div class="sp-title">搜索历史</div>${state.searchHistory.length ? state.searchHistory.map(h => `<div class="search-row" data-act="hotWord" data-name="${esc(h)}"><b>${esc(h)}</b><span>›</span></div>`).join('') : '<div class="muted" style="padding:20px 0">暂无历史</div>'}
      ${state.searchHistory.length ? '<div class="link" data-act="clearHistory">清空历史</div>' : ''}</div>`}`
}

function footprints() {
  const items = state.footprints.map(findProduct).filter(Boolean)
  return nav('我的足迹', true) + `<div style="padding:12px">${items.length ? items.map(p => `<div class="cart-item"><img src="${A}${esc(p.img)}" /><div class="info"><div class="nm" data-act="detail" data-code="${esc(p.code)}">${esc(p.code)}${esc(p.name)} · ¥${p.price}</div><div class="pr"><span data-act="delFoot" data-code="${esc(p.code)}" style="color:#B25C4A">移除</span></div></div></div>`).join('') + '<div class="link" data-act="clearFoot">清空足迹</div>' : '<div class="empty-state">还没有浏览记录<br/><span class="link" data-act="goCategory">去逛逛 ›</span></div>'}</div>`
}

const VIEWS = {
  index: home, category, detail, cart, material, cases, community,
  search: searchPage, footprints,
  'post-detail': postDetail, mine, login, addresses, checkout, orders, messages, service, design
}
const TABS = [['index','首页','⌂'],['category','分类','▦'],['cases','案例','▣'],['community','社区','◎'],['mine','我的','♙']]

function render() {
  if (state.page) state.scrolls[state.page] = screen.scrollTop
  screen.innerHTML = (VIEWS[state.page] || home)() + modalHtml()
  screen.scrollTop = state.scrolls[state.page] || 0
  const hidden = ['detail','cart','material','post-detail','favList','inquiryList','login','addresses','checkout','orders','messages','service','design','search','footprints'].includes(state.page)
  tabbar.style.display = hidden ? 'none' : 'flex'
  tabbar.innerHTML = TABS.map(t => `<div class="tab ${t[0] === state.page ? 'on' : ''}" data-tab="${t[0]}"><div class="ic">${t[2]}</div><span>${t[1]}</span></div>`).join('')
}

tabbar.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]')
  if (!t) return
  if (state.page !== t.dataset.tab) state.history.push(state.page)
  state.page = t.dataset.tab
  if (t.dataset.tab === 'category') { state.type = 'desk'; state.chip = '橡木桌'; state.keyword = ''; state.sort = 'default'; state.materialFilter = '全部材质'; state.priceFilter = 'all' }
  render(); persist()
})

screen.addEventListener('click', e => {
  const el = e.target.closest('[data-act]')
  if (!el) return
  const prevPage = state.page
  const act = el.dataset.act, name = el.dataset.name
  switch (act) {
    case 'retryBootstrap': bootstrap(); break
    case 'goCategory':
      if (name === 'material') { state.page = 'material' }
      else { state.page = 'category'; state.type = name || 'desk'; state.chip = PRODUCTS[state.type][0].chip; state.keyword = ''; state.sort = 'default'; state.materialFilter = '全部材质'; state.priceFilter = 'all' }
      render(); break
    case 'goCommunity': state.page = 'community'; render(); break
    case 'goCases': state.page = 'cases'; render(); break
    case 'search': state.searchQuery = ''; state.searchTab = 'product'; state.page = 'search'; render(); break
    case 'hotWord': {
      state.searchQuery = name
      state.searchHistory = [name].concat(state.searchHistory.filter(h => h !== name)).slice(0, 10)
      render()
      gw('addSearchHistory', name).then(list => { if (list) { state.searchHistory = list; render() } })
      gw('search', name).then(r => { syncSearchResults(r); render() })
      break
    }
    case 'clearHistory': state.searchHistory = []; gw('clearSearchHistory'); toast('已清空'); render(); break
    case 'searchTab': state.searchTab = name; render(); break
    case 'footprints': state.page = 'footprints'; render(); break
    case 'delFoot': {
      const code = el.dataset.code
      state.footprints = state.footprints.filter(c => c !== code)
      gw('removeFootprint', code)
      render(); break
    }
    case 'clearFoot': state.footprints = []; gw('clearFootprints'); toast('已清空'); render(); break
    case 'goCart': state.page = 'cart'; render(); break
    case 'back': state.page = state.history.pop() || 'index'; state._noPush = true; render(); break
    case 'detail': {
      state.detail = el.dataset.code; state.detailTab = 'detail'; state.galleryIdx = 0; state.selectedColor = null
      state.footprints = [state.detail].concat(state.footprints.filter(c => c !== state.detail)).slice(0, 20)
      state.page = 'detail'; render()
      gw('addFootprint', state.detail).then(list => { if (list) { state.footprints = list; render() } })
      gw('reviews', state.detail).then(list => { if (list) { state.reviews[state.detail] = list; render() } })
      break
    }
    case 'detailTab': state.detailTab = name; render(); break
    case 'resetFilter': state.chip = PRODUCTS[state.type][0].chip; state.keyword = ''; state.sort = 'default'; state.materialFilter = '全部材质'; state.priceFilter = 'all'; render(); break
    case 'materialFilter': state.materialFilter = name; render(); break
    case 'priceFilter': state.priceFilter = name; render(); break
    case 'gallery': state.galleryIdx = +el.dataset.idx; render(); break
    case 'chooseColor': state.selectedColor = name; render(); break
    case 'writeReview': state.modal = { type: 'review' }; render(); break
    case 'saveReview': {
      const title = document.getElementById('rvTitle').value.trim(), body = document.getElementById('rvBody').value.trim()
      if (!title || !body) { toast('请填写完整'); break }
      gw('addReview', { code: state.detail, title, body, rating: 5 }).then(list => {
        if (list) state.reviews[state.detail] = list
        state.modal = null; toast('评价已发布'); render()
      })
      break
    }
    case 'messageLink': {
      const i = +el.dataset.idx, m = state.messages[i]
      if (m && m.id) gw('readMessage', m.id)
      if (m) m.read = true
      const link = el.dataset.link
      state.page = link === 'orders' ? 'orders' : link === 'service' ? 'service' : 'messages'
      render(); break
    }
    case 'notice': state.modal = { type: 'notice' }; render(); break
    case 'chip': state.chip = name; render(); break
    case 'sort': state.sort = name; render(); break
    case 'material': state.material = name; state.page = 'material'; render(); break
    case 'caseCat': state.caseCat = name; render(); break
    case 'case': state.modal = { type: 'case', idx: +el.dataset.idx }; render(); break
    case 'caseInquire': {
      const c = CASES[state.modal.idx]
      gw('addInquiry', `咨询同款案例：${c.title}`, 'case')
      state.inquiries.unshift(`咨询同款案例：${c.title}`)
      state.modal = null; toast('已提交咨询'); render(); break
    }
    case 'caseMaterial': { const c = CASES[state.modal.idx]; state.material = c.material; state.modal = null; state.page = 'material'; render(); break }
    case 'caseProduct': { const c = CASES[state.modal.idx]; state.modal = null; state.detail = c.product; state.detailTab = 'detail'; state.galleryIdx = 0; state.page = 'detail'; render(); break }
    case 'viewCase': state.modal = { type: 'case', idx: +el.dataset.idx }; render(); break
    case 'viewPost': state.postDetail = +el.dataset.id; state.page = 'post-detail'; render(); break
    case 'accordion': el.parentNode.classList.toggle('open'); el.querySelector('span').textContent = el.parentNode.classList.contains('open') ? '−' : '+'; break
    case 'postCat': state.postCat = name; render(); break
    case 'post': state.postDetail = +el.dataset.id; state.page = 'post-detail'; render(); break
    case 'like': {
      const id = +el.dataset.id
      gw('likePost', id).then(r => {
        if (!r) return
        const p = posts.find(x => x.id === id); if (p) p.likes = r.likes
        render()
      })
      toast('已点赞'); break
    }
    case 'comment': state.modal = { type: 'comment' }; render(); break
    case 'sendComment': {
      const body = document.getElementById('commentBody').value.trim()
      if (!body) { toast('请输入回复内容'); break }
      const id = state.postDetail
      gw('addComment', id, body).then(p => {
        if (p) {
          state.comments[id] = p.comments || []
          const local = posts.find(x => x.id === id); if (local) local.comment_count = p.comment_count
          state.modal = null; toast('回复已发布'); render()
        }
      })
      break
    }
    case 'newPost': state.modal = { type: 'newPost' }; render(); break
    case 'publish': {
      const t = document.getElementById('postTitle').value.trim(), b = document.getElementById('postBody').value.trim()
      if (!t || !b) { toast('请填写标题和内容'); break }
      gw('createPost', { cat: document.getElementById('postCatSel').value, title: t, body: b }).then(p => {
        if (p) {
          posts.unshift({ ...p, author: p.author_name, comments: 0 })
          state.modal = null; state.postCat = '全部'; state.page = 'community'; toast('发布成功'); render()
        }
      })
      break
    }
    case 'auth': state.modal = { type: 'auth' }; render(); break
    case 'authConfirm': {
      gw('profile').then(p => {
        if (!p) return toast('授权失败，请重试')
        state.user = p; state.nickname = p.name || state.nickname; state.logged = true
        state.modal = null; toast('已授权登录'); render()
      })
      break
    }
    case 'closeModal': state.modal = null; render(); break
    case 'fav': {
      const code = state.detail
      const removing = state.favorites.includes(code)
      gw(removing ? 'removeFavorite' : 'addFavorite', code).then(list => {
        if (!list) return
        state.favorites = list || []
        toast(removing ? '已取消收藏' : '已收藏'); render()
      })
      break
    }
    case 'favList': state.page = 'favList'; render(); break
    case 'delFav': {
      const code = el.dataset.code
      gw('removeFavorite', code).then(list => {
        if (!list) return
        state.favorites = list; toast('已移除'); render()
      })
      break
    }
    case 'inquiryList': state.page = 'inquiryList'; render(); break
    case 'delInquiry': {
      const idx = +el.dataset.idx, row = (state.inquiryRows || [])[idx]
      if (!row || !row.id) break
      gw('removeInquiry', row.id).then(list => {
        if (!list) return
        state.inquiries.splice(idx, 1)
        state.inquiryRows = list
        toast('已删除'); render()
      })
      break
    }
    case 'profile': state.modal = { type: 'profile' }; render(); break
    case 'saveProfile': {
      const v = document.getElementById('nickInput').value.trim()
      if (!v) { toast('请输入昵称'); break }
      gw('updateProfile', { name: v }).then(p => {
        if (!p) return
        state.nickname = p.name; state.logged = true; state.modal = null; toast('资料已保存'); render()
      })
      break
    }
    case 'addCart': {
      const p = findProduct(state.detail)
      gw('addCart', p.code, 1, state.selectedColor || p.color).then(() => {
        gw('cart').then(list => { if (list) { syncCart(list); render() } })
      })
      toast('已加入购物车'); break
    }
    case 'qty': {
      const c = el.dataset.code, d = +el.dataset.d
      const next = (state.cart[c] ? state.cart[c].qty : 0) + d
      gw('updateCart', c, next).then(() => {
        gw('cart').then(list => { if (list) { syncCart(list); render() } })
      })
      break
    }
    case 'clearCart':
      once('clearCart', () => gw('clearCart')).then(r => {
        if (r === BUSY) return
        state.cart = {}; toast('购物车已清空'); render()
      })
      break
    case 'submitCart': {
      const items = Object.values(state.cart)
      if (!items.length) { toast('购物车为空'); break }
      const text = `询价 ${items.length} 款家具，合计 ¥ ${items.reduce((s,i) => s + i.qty*i.p.price, 0)}`
      once('submitCart', () => gw('addInquiry', text, 'cart')).then(async r => {
        if (r === BUSY) return
        state.inquiries.unshift(text)
        const list = await gw('cart')
        if (list) syncCart(list)
        toast('询价已提交，客服会尽快联系您'); render()
      })
      break
    }
    case 'inquire': {
      const p = findProduct(state.detail)
      const text = `咨询 ${p.code}${p.name}`
      once('inquire', () => gw('addInquiry', text, 'product')).then(r => {
        if (r === BUSY) return
        state.inquiries.unshift(text)
        toast('询价已提交'); render()
      })
      break
    }
    case 'reserve': state.modal = { type: 'reserve' }; render(); break
    case 'reserveSubmit': {
      const n = document.getElementById('rsName').value.trim()
      const ph = document.getElementById('rsPhone').value.trim()
      const t = document.getElementById('rsTime').value.trim()
      if (!n || !t) { toast('请填写称呼和时间'); break }
      if (ph && !/^1\d{10}$/.test(ph)) { toast('手机号格式不正确'); break }
      const text = `预约量尺：${n}${ph ? ' · ' + ph : ''} · ${t}`
      once('reserve', () => gw('addInquiry', text, 'reserve')).then(r => {
        if (r === BUSY) return
        state.inquiries.unshift(text)
        state.modal = null; toast('预约成功'); render()
      })
      break
    }
    case 'settings': state.modal = { type: 'settings' }; render(); break
    case 'toggleNotify': state.notify = !state.notify; render(); break
    case 'clearData':
      if (!window.confirm('确认清空当前客户的购物车、收藏、地址、消息等数据？')) break
      once('clearData', () => gw('clearPersonalData')).then(r => {
        if (r === BUSY) return
        state.cart = {}; state.favorites = []; state.inquiries = []; state.inquiryRows = []
        state.addresses = []; state.messages = []; state.service = []; state.comments = {}
        state.reviews = {}; state.footprints = []; state.searchHistory = []
        state.serviceRating = 0
        state.modal = null; toast('已清空'); render()
      })
      break
    case 'logout':
      once('logout', () => gw('logout', 'customer')).then(r => {
        if (r === BUSY) return
        state.logged = false; state.user = null; state.nickname = '萝卜用户'
        state.modal = null; toast('已退出登录'); render()
      })
      break
    case 'about': state.modal = { type: 'about' }; render(); break
    case 'login': state.page = 'login'; render(); break
    case 'getCode': {
      const phone = (document.getElementById('phone').value || '').trim()
      if (!/^1\d{10}$/.test(phone)) { toast('请输入正确手机号'); break }
      gw('sendSmsCode', phone).then(() => toast('验证码已发送'))
      break
    }
    case 'toggleAgree': state.agree = !state.agree; render(); break
    case 'submitLogin': {
      const phone = (document.getElementById('phone').value || '').trim()
      const code = (document.getElementById('smsCode').value || '').trim()
      if (!/^1\d{10}$/.test(phone)) { toast('请输入正确手机号'); break }
      if (!/^\d{6}$/.test(code)) { toast('请输入 6 位验证码'); break }
      if (!state.agree) { toast('请先同意协议'); break }
      once('login', () => gw('loginBySms', phone, code, state.nickname)).then(u => {
        if (u === BUSY || !u) return
        state.logged = true; state.user = u; state.nickname = u.name || state.nickname
        state.page = 'mine'; toast('登录成功'); render()
      })
      break
    }
    case 'addresses': state.page = 'addresses'; render(); break
    case 'newAddress': state.modal = { type: 'address' }; render(); break
    case 'editAddress': state.modal = { type: 'address', idx: +el.dataset.idx, address: state.addresses[+el.dataset.idx] }; render(); break
    case 'saveAddress': {
      const a = { name: document.getElementById('adName').value.trim(), phone: document.getElementById('adPhone').value.trim(), detail: document.getElementById('adDetail').value.trim(), isDefault: document.getElementById('adDef').value === '是' }
      if (!a.name || !a.phone || !a.detail) { toast('请填写完整'); break }
      const idx = state.modal.idx
      if (idx != null && state.addresses[idx]) a.id = state.addresses[idx].id
      gw('saveAddress', a).then(list => {
        if (list) { state.addresses = list; state.modal = null; toast('地址已保存'); render() }
      })
      break
    }
    case 'delAddress': {
      const a = state.addresses[+el.dataset.idx]
      if (!a || !a.id) break
      gw('removeAddress', a.id).then(list => {
        if (!list) return
        state.addresses = list; toast('已删除'); render()
      })
      break
    }
    case 'setDefault': {
      const a = state.addresses[+el.dataset.idx]
      if (a && a.id) gw('setDefaultAddress', a.id).then(list => { if (list) { state.addresses = list; render() } })
      break
    }
    case 'checkout': {
      if (!state.logged) { state.page = 'login'; toast('请先登录'); render(); break }
      if (!state.addresses.length) { state.page = 'addresses'; toast('请先添加地址'); render(); break }
      state.page = 'checkout'; render(); break
    }
    case 'choosePay': state.pay = name; render(); break
    case 'chooseCoupon': state.usedCoupon = el.dataset.id || null; render(); break
    case 'togglePoints': state.usePoints = !state.usePoints; render(); break
    case 'submitOrder': {
      const items = Object.values(state.cart)
      if (!items.length) { toast('购物车为空'); break }
      const order = {
        items: items.map(i => ({ p: i.p, qty: i.qty, color: i.color || i.p.color })),
        address: state.addresses.find(a => a.def) || state.addresses[0],
        pay: state.pay, remark: (document.getElementById('remark') || {}).value || '',
        couponId: state.usedCoupon, usePoints: state.usePoints
      }
      if (!window.LBGateway) { toast('服务端未连接'); break }
      once('submitOrder', () => LBGateway.submitOrder(order)).then(async saved => {
        if (saved === BUSY || !saved) return
        state.cart = {}; state.page = 'orders'
        state.usedCoupon = null; state.usePoints = false
        try {
          const w = await LBGateway.wallet()
          state.points = w.balance; state.coupons = w.coupons
          if (w.rules) state.walletRules = w.rules
          state.messages = await LBGateway.messages()
        } catch (e) {}
        toast(`订单 ${saved.no} 已创建，请完成支付`); render()
      }).catch(e => toast(e.message || '下单失败'))
      break
    }
    case 'payOrder': {
      const total = el.dataset.total, no = el.dataset.no
      if (!window.LBGateway) { toast('服务端未连接'); break }
      LBGateway.ensurePayment(no).then(p => {
        state.modal = { type: 'pay', pid: p.paymentId, no, total }
        render()
      }).catch(e => toast(e.message || '无法发起支付'))
      break
    }
    case 'confirmPay': {
      const m = state.modal, pid = el.dataset.pid || (m && m.pid)
      if (!window.LBGateway) break
      LBGateway.pay(pid).then(async r => {
        state.modal = null
        try {
          const snap = await LBGateway.bootstrap()
          state.orders = snap.orders; state.messages = snap.messages
        } catch (e) {}
        toast(r.duplicate ? '订单已支付' : `支付成功，订单 ${r.orderNo} 已待发货`); render()
      }).catch(e => toast(e.message || '支付失败'))
      break
    }
    case 'cancelPay': {
      const pid = el.dataset.pid
      if (!window.LBGateway) break
      LBGateway.cancelPay(pid).then(() => {
        state.modal = null; toast('已取消支付'); render()
      }).catch(e => toast(e.message || '取消失败'))
      break
    }
    case 'orders': state.page = 'orders'; render(); break
    case 'orderDetail': state.modal = { type: 'order', idx: +el.dataset.idx }; render(); break
    case 'nextStatus': {
      const o = state.orders[+el.dataset.idx]
      const flow = { '待收货': '已完成' }
      if (!flow[o.status]) break
      if (!window.LBGateway) { toast('服务端未连接'); break }
      LBGateway.advanceOrder(o.no, flow[o.status]).then(async updated => {
        o.status = updated.status
        try { state.messages = await LBGateway.messages() } catch (e) {}
        toast(`订单已更新为${o.status}`); render()
      }).catch(e => toast(e.message || '操作失败'))
      break
    }
    case 'reorder': {
      const o = state.orders[+el.dataset.idx]
      o.items.forEach(it => {
        const p = it.p || findProduct(it.code)
        state.cart[it.code] = { p, qty: (state.cart[it.code]?.qty || 0) + it.qty, color: it.color || p.color }
        gw('addCart', it.code, it.qty, it.color || p.color)
      })
      state.modal = null; state.page = 'cart'; toast('已加入购物车'); render(); break
    }
    case 'afterSale': {
      const o = state.orders[+el.dataset.idx]
      if (o.status === '售后中') { toast('该订单已在售后中'); break }
      if (!window.LBGateway) { toast('服务端未连接'); break }
      LBGateway.applyAfterSale(o.no).then(async () => {
        o.status = '售后中'
        state.inquiries.unshift(`售后申请：${o.no}`)
        try { state.messages = await LBGateway.messages() } catch (e) {}
        state.modal = null; toast('售后已提交'); render()
      }).catch(e => toast(e.message || '操作失败'))
      break
    }
    case 'messages': state.page = 'messages'; render(); break
    case 'readAll':
      gw('readAllMessages').then(r => {
        if (!r) return
        gw('messages').then(list => { if (list) { state.messages = list; render() } })
        toast('已全部标为已读')
      })
      break
    case 'clearMessages':
      once('clearMessages', () => gw('clearMessages')).then(async r => {
        if (r === BUSY || !r) return
        const list = await gw('messages')
        if (list) { state.messages = list; render() }
        toast('已清空')
      })
      break
    case 'service':
      state.page = 'service'; render()
      gw('chatMessages').then(syncChat).then(render)
      break
    case 'rateService': state.modal = { type: 'rate' }; render(); break
    case 'setStar': state.serviceRating = +el.dataset.n; render(); break
    case 'saveRating':
      gw('rateChat', state.serviceRating).then(r => {
        if (!r) return
        state.serviceRating = r.rating
        state.service.push({ from: 'bot', text: `感谢你的 ${state.serviceRating} 星评价，我们会继续改进服务。` })
        state.modal = null; toast('感谢你的评价'); render()
      })
      break
    case 'quickAsk': case 'sendChat': {
      const text = act === 'quickAsk' ? el.dataset.q : (document.getElementById('chatText').value || '').trim()
      if (!text) { toast('请输入内容'); break }
      gw('sendChat', text).then(syncChat).then(() => {
        const input = document.getElementById('chatText'); if (input) input.value = ''
        render(); const cl = document.querySelector('.chat-list'); if (cl) cl.scrollTop = cl.scrollHeight
      })
      break
    }
    case 'design': state.page = 'design'; render(); break
    case 'demoLoading': case 'demoError': case 'demoEmpty': state.errorDemo = act.replace('demo', '').toLowerCase(); render(); break
    case 'demoRetry': state.errorDemo = null; toast('正在重新加载'); bootstrap(); break
  }
  if (!state._noPush && state.page !== prevPage) { state.history.push(prevPage); if (state.history.length > 30) state.history.shift() }
  state._noPush = false
  persist()
})

screen.addEventListener('input', e => {
  if (e.target.id === 'globalSearch') {
    state.searchQuery = e.target.value.trim()
    state.searchTab = 'product'
    const scr = screen.scrollTop, caret = e.target.selectionStart
    screen.innerHTML = searchPage()
    const ni = document.getElementById('globalSearch')
    if (ni) { ni.focus(); ni.setSelectionRange(caret, caret) }
    screen.scrollTop = scr
    clearTimeout(state._searchT)
    state._searchT = setTimeout(() => {
      gw('search', state.searchQuery).then(r => { syncSearchResults(r); render() })
    }, 200)
  }
  if (e.target.id === 'kw') {
    state.keyword = e.target.value.trim()
    const list = filteredProducts()
    const box = document.querySelector('.products') || document.querySelector('.empty-state')
    if (!box) return
    if (list.length) box.outerHTML = `<div class="products">${list.map(productCard).join('')}</div>`
    else box.outerHTML = `<div class="empty-state">没有找到匹配的家具<br/>试试其他关键词<br/><span class="link" data-act="resetFilter">清空筛选</span></div>`
  }
  persist()
})

screen.addEventListener('keydown', e => {
  if (e.target.id !== 'globalSearch' || e.key !== 'Enter') return
  const q = state.searchQuery.trim()
  if (!q) return
  state.searchHistory = [q].concat(state.searchHistory.filter(h => h !== q)).slice(0, 10)
  gw('addSearchHistory', q).then(list => { if (list) { state.searchHistory = list; render() } })
  gw('search', q).then(r => { syncSearchResults(r); render() })
  persist()
  toast('已搜索：' + q)
})

VIEWS.favList = favListView
VIEWS.inquiryList = inquiryListView

async function bootstrap() {
  if (!window.LBGateway) return render()
  try {
    const snap = await LBGateway.bootstrap()
    state.logged = !!(window.LBGateway.getToken && window.LBGateway.getToken('customer'))
    state.config = snap.config || {}
    state.orders = snap.orders
    state.messages = snap.messages
    if (snap.products && snap.products.length) {
      window.LB_SERVER_PRODUCTS = snap.products
      const byCode = {}
      snap.products.forEach(p => { byCode[p.code] = p })
      window.LB_SERVER_PRODUCT_MAP = byCode
    }
    if (snap.wallet) {
      state.points = snap.wallet.balance; state.coupons = snap.wallet.coupons
      if (snap.wallet.rules) state.walletRules = snap.wallet.rules
    }
    if (snap.addresses) state.addresses = snap.addresses
    if (snap.favorites) state.favorites = snap.favorites
    if (snap.footprints) state.footprints = snap.footprints
    if (snap.searchHistory) state.searchHistory = snap.searchHistory
    if (snap.cart) syncCart(snap.cart)
    if (snap.inquiries) {
      state.inquiryRows = snap.inquiries
      state.inquiries = snap.inquiries.map(i => i.title || i.text)
    }
    if (snap.posts && snap.posts.length) {
      posts = snap.posts.map(p => ({ ...p, author: p.author_name || p.author, comments: p.comment_count || p.comments || 0 }))
    }
    if (snap.cases && snap.cases.length) {
      const rows = snap.cases.map(c => {
        const extra = c.extra || {}
        return { title: c.title, desc: c.body, img: c.img, place: extra.place || '', cat: extra.cat || '家装',
          material: extra.material || '', product: extra.product || '' }
      })
      CASES.splice(0, CASES.length, ...rows)
    }
    if (snap.notices && snap.notices.length) NOTICES.splice(0, NOTICES.length, ...snap.notices.map(n => n.body))
    persist()
    render()
  } catch (e) {
    console.warn('[gateway] 服务端不可用', e)
    state.online = false
    screen.innerHTML = '<div class="empty-state" style="padding:60px 20px;text-align:center">服务暂时不可用<br/><span class="link" data-act="retryBootstrap">重新连接</span></div>'
  }
}
bootstrap()

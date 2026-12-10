(function () {
  const root = document.getElementById('desktop-app')
  const G = window.LBGateway
  const state = {
    page: 'home', params: {}, products: [], cases: [], posts: [], notices: [], wallet: null,
    cart: [], addresses: [], orders: [], messages: [], favorites: [], inquiries: [], categories: [], banners: [], afterSales: [],
    searchHistory: [], searchResult: null, searchQuery: '',
    selectedColor: '', reviews: [], post: null, comments: [], chat: null,
    filter: { keyword: '', category: '', material: '全部材质', price: 'all', sort: 'default' },
    orderFilter: 'ALL', pay: 'wechat', usePoints: false, couponId: null, remark: '',
    addressId: null, smsCode: null, loading: true, loadError: null,
    form: {}, pending: {}, logged: false
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const icon = name => window.LBIcon ? window.LBIcon(name) : ''
  const asset = p => esc(p && String(p).charAt(0) === '/' ? p : '../' + p)

  function toast(message) {
    let t = document.getElementById('desktop-toast')
    if (!t) { t = document.createElement('div'); t.id = 'desktop-toast'; document.body.appendChild(t) }
    t.textContent = message
    t.className = 'show'
    clearTimeout(state._toastT)
    state._toastT = setTimeout(() => { t.className = '' }, 2400)
  }

  const BUSY = Symbol('busy')
  async function once(key, fn) {
    if (state.pending[key]) { toast('正在处理，请稍候'); return BUSY }
    state.pending[key] = true
    try { return await fn() } finally { state.pending[key] = false }
  }

  function askText(title, defaultValue, multiline) {
    return new Promise(resolve => {
      const mask = document.createElement('div')
      mask.className = 'ui-modal-mask'
      mask.innerHTML = `<div class="ui-modal"><h3>${esc(title)}</h3><div class="body">${multiline
        ? `<textarea rows="4">${esc(defaultValue || '')}</textarea>`
        : `<input value="${esc(defaultValue || '')}" />`}</div><div class="actions"><button data-act="ask-cancel" data-v="cancel">取消</button><button data-act="ask-ok" class="ui-btn ui-btn--primary" data-v="ok">确定</button></div></div>`
      document.body.appendChild(mask)
      const field = mask.querySelector('textarea,input')
      field.focus()
      const done = value => { mask.remove(); resolve(value || null) }
      mask.querySelectorAll('[data-v]').forEach(btn => btn.onclick = () => done(btn.dataset.v === 'ok' ? field.value.trim() : null))
    })
  }

  function statusPill(status) {
    const cls = status === '已完成' || status === 'REPLIED' || status === 'ACTIVE' ? 'ui-pill--success'
      : status === '待支付' || status === '待发货' || status === 'OPEN' ? 'ui-pill--warning'
      : status === '售后中' || status === 'HIDDEN' ? 'ui-pill--danger' : ''
    return `<span class="ui-pill ${cls}">${esc(status || '')}</span>`
  }

  function header() {
    return `<header class="site-header">
      <div class="brand" data-page="home">${esc(state.config && state.config.mallName ? state.config.mallName : '萝卜BBS')}</div>
      <nav>
        <button data-page="home">首页</button>
        <button data-page="category">家具</button>
        <button data-page="cases">案例</button>
        <button data-page="community">社区</button>
        <button data-page="service">客服</button>
      </nav>
      <div class="header-actions">
        <button class="ui-btn ui-btn--ghost" data-page="search">${icon('search')} 搜索</button>
        <button class="ui-btn ui-btn--ghost" data-page="favorites">${icon('heart')} 收藏</button>
        <button class="ui-btn ui-btn--ghost" data-page="messages">${icon('message')} 消息</button>
        <button class="ui-btn ui-btn--ghost" data-page="orders">订单</button>
        <button class="ui-btn ui-btn--ghost" data-page="profile">${icon('user')} 我的</button>
        <button class="ui-btn ui-btn--primary" data-act="open-cart">${icon('cart')} 购物车</button>
      </div>
    </header>`
  }

  const views = {}

  views.home = function () {
    const hero = state.banners.find(b => b.item_key === 'home') || {}
    const extra = hero.extra || {}
    return `<section class="scene-hero">
      <div><span class="eyebrow">SOLID WOOD LIVING</span>
      <h1>${esc(hero.title || '把木头的温度<br/>带回日常')}</h1>
      <p>${esc(hero.body || '原木家具、真实案例与生活方式内容，在这里一起被认真记录。')}</p>
      <button class="ui-btn ui-btn--primary" data-page="${esc(extra.link || 'category')}">${esc(extra.cta || '开始逛家具')} ${icon('arrow')}</button></div>
      <img src="${asset(hero.img || '/assets/banner.jpg')}" alt="原木家具场景" />
    </section>
    ${state.notices.length ? `<section class="notice-strip">${state.notices.slice(0, 3).map(n => `<button data-page="notice" data-id="${n.id}">${esc(n.body || n.title)}</button>`).join('')}</section>` : ''}
    <section class="desktop-section">
      <div class="section-title"><h2>本周精选</h2><button data-page="category">查看全部 ${icon('arrow')}</button></div>
      <div class="desktop-product-grid">${state.products.slice(0, 8).map(productCard).join('')}</div>
    </section>
    <section class="desktop-section editorial">
      <div><span class="eyebrow">CASES</span><h2>真实空间里的家具</h2><p>从餐桌到书房，看它们如何进入生活。</p><button class="ui-btn ui-btn--ghost" data-page="cases">看全部案例</button></div>
      <img src="../assets/case1.jpg" alt="案例场景" />
    </section>`
  }

  views.category = function () {
    const list = state.products.filter(p => {
      if (state.filter.keyword && !(p.name + p.code + p.material).includes(state.filter.keyword)) return false
      if (state.filter.category && p.category_code !== state.filter.category) return false
      if (state.filter.material !== '全部材质' && p.material !== state.filter.material) return false
      if (state.filter.price === 'low' && p.price >= 2000) return false
      if (state.filter.price === 'mid' && (p.price < 2000 || p.price > 5000)) return false
      if (state.filter.price === 'high' && p.price <= 5000) return false
      return true
    })
    const sorted = state.filter.sort === 'price' ? list.slice().sort((a, b) => a.price - b.price)
      : state.filter.sort === 'sales' ? list.slice().sort((a, b) => b.sales - a.sales) : list
    return `<section class="desktop-section">
      <div class="filter-bar">
        <input data-act="filter-keyword" placeholder="搜索商品名称 / 编号" value="${esc(state.filter.keyword)}" />
        <select data-act="filter-category"><option value="">全部分类</option>${state.categories.map(c => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('')}</select>
        <select data-act="filter-material"><option>全部材质</option>${['白橡木','北美胡桃','缅甸柚木'].map(m => `<option ${state.filter.material === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
        <select data-act="filter-price"><option value="all">全部价格</option><option value="low">2000 以下</option><option value="mid">2000-5000</option><option value="high">5000 以上</option></select>
        <select data-act="filter-sort"><option value="default">默认排序</option><option value="price">价格从低到高</option><option value="sales">销量优先</option></select>
        <button class="ui-btn ui-btn--primary" data-act="apply-filter">筛选</button>
        <button class="ui-btn ui-btn--ghost" data-act="reset-filter">重置</button>
      </div>
      <div class="section-title"><h2>家具图册</h2><span>${sorted.length} 件</span></div>
      <div class="desktop-product-grid">${sorted.map(productCard).join('')}</div>
    </section>`
  }

  views.cases = function () {
    return `<section class="desktop-section">
      <div class="section-title"><h2>真实案例</h2><span>${state.cases.length} 个</span></div>
      <div class="desktop-product-grid">${state.cases.map(caseCard).join('')}</div>
    </section>`
  }

  views.case = function () {
    const c = state.cases.find(x => String(x.id) === String(state.params.id)) || {}
    const extra = c.extra || {}
    return `<section class="case-detail">
      <img src="${asset(c.img)}" alt="${esc(c.title)}" />
      <div><span class="eyebrow">REAL SPACE</span><h1>${esc(c.title)}</h1><p>${esc(c.body || c.desc || '')}</p>
      <p class="detail-meta">${esc(extra.place || c.place || '')} · ${esc(extra.material || c.material || '')}</p>
      <div class="detail-actions">
        <button class="ui-btn ui-btn--primary" data-act="case-inquiry" data-id="${esc(c.id)}">咨询同款</button>
        ${extra.product || c.product ? `<button class="ui-btn ui-btn--ghost" data-page="detail" data-code="${esc(extra.product || c.product)}">查看家具</button>` : ''}
      </div></div>
    </section>`
  }

  views.community = function () {
    return `<section class="desktop-section">
      <div class="section-title"><h2>萝卜社区</h2><button class="ui-btn ui-btn--primary" data-act="new-post">发起话题</button></div>
      <div class="feed-grid">${state.posts.map(postCard).join('')}</div>
    </section>`
  }

  views.post = function () {
    const p = state.post || {}
    return `<section class="post-hero">
      <img src="../assets/case${((Number(state.params.id) || 1) % 6) + 1}.jpg" alt="话题封面" />
      <div><span class="ui-pill">${esc(p.cat || '')}</span><h1>${esc(p.title || '')}</h1>
      <p>${esc(p.author_name || p.author || '')} · ${p.likes || 0} 赞 · ${(state.comments || []).length} 回复</p></div>
    </section>
    <section class="desktop-section post-body">
      <p>${esc(p.body || '')}</p>
      <div class="detail-actions">
        <button class="ui-btn ui-btn--ghost" data-act="like-post" data-id="${esc(p.id)}">点赞 ${p.likes || 0}</button>
        <button class="ui-btn ui-btn--primary" data-act="focus-comment">写回复</button>
      </div>
      <div class="comment-list">${(state.comments || []).map(c => `<div class="comment-row"><b>${esc(c.author_name || c.author || '用户')}</b><p>${esc(c.body)}</p></div>`).join('') || '<p class="muted">还没有回复，来写第一条。</p>'}</div>
      <textarea data-act="comment-input" placeholder="写下你的回复"></textarea>
      <button class="ui-btn ui-btn--primary" data-act="submit-comment" data-id="${esc(p.id)}">发布回复</button>
    </section>`
  }

  views.detail = function () {
    const p = findProduct(state.params.code)
    if (!p) return views.category()
    return `<section class="detail-layout">
      <div class="detail-gallery">
        <img src="${asset(p.img)}" alt="${esc(p.name)}" />
        <img src="../assets/case1.jpg" alt="场景图" />
        <img src="../assets/material.jpg" alt="材质细节" />
      </div>
      <div class="detail-panel">
        <span class="eyebrow">${esc(p.tag)}</span>
        <h1>${esc(p.code)}${esc(p.name)}</h1>
        <p class="detail-price">¥ ${p.price}</p>
        <p class="detail-meta">${esc(p.material)} · ${esc(p.size)} · 评分 ${esc(p.rating)} · 已售 ${esc(p.sales)}</p>
        <div class="color-row"><span>颜色</span>${['原木色','浅胡桃','深胡桃','哑光黑'].map(c => `<button class="ui-btn ui-btn--ghost ${state.selectedColor === c ? 'on' : ''}" data-act="color" data-color="${c}">${c}</button>`).join('')}</div>
        <div class="detail-actions">
          <button class="ui-btn ui-btn--primary" data-act="add-cart" data-code="${esc(p.code)}">加入购物车</button>
          <button class="ui-btn ui-btn--ghost" data-act="favorite" data-code="${esc(p.code)}">${state.favorites.includes(p.code) ? '取消收藏' : '收藏'}</button>
          <button class="ui-btn ui-btn--ghost" data-act="inquiry" data-code="${esc(p.code)}">预约量尺 / 询价</button>
        </div>
        <div class="detail-modules">
          <article><h3>尺寸示意</h3><p>${esc(p.size)}。建议预留桌边 75cm 通行距离，搭配椅背高度 80-90cm。</p></article>
          <article><h3>材质工艺</h3><p>${esc(p.material)}，实木榫卯结构，手工打磨，木蜡油 / 哑光清漆可选。</p></article>
          <article><h3>配送与安装</h3><p>现货 3 天内发出，定制款 15-20 个工作日；同城免费上门安装。</p></article>
        </div>
        <div class="review-block">
          <h3>用户评价</h3>
          ${(state.reviews || []).map(r => `<div class="comment-row"><b>${esc(r.title || '用户评价')}</b><p>${esc(r.body)}</p></div>`).join('') || '<p class="muted">还没有评价。</p>'}
          <input data-act="review-title" placeholder="评价标题" />
          <textarea data-act="review-body" placeholder="写下体验"></textarea>
          <button class="ui-btn ui-btn--primary" data-act="add-review" data-code="${esc(p.code)}">发布评价</button>
        </div>
      </div>
    </section>`
  }

  views.search = function () {
    const results = state.searchResult || {}
    return `<section class="desktop-section">
      <div class="filter-bar">
        <input data-act="search-input" placeholder="搜索家具、案例、话题" value="${esc(state.searchQuery)}" />
        <button class="ui-btn ui-btn--primary" data-act="search">搜索</button>
        <button class="ui-btn ui-btn--ghost" data-act="clear-history">清空历史</button>
      </div>
      <div class="history-row">${state.searchHistory.map(h => `<button class="ui-pill" data-act="search-history" data-q="${esc(h)}">${esc(h)}</button>`).join('')}</div>
      <div class="section-title"><h2>搜索结果</h2><span>${(results.products || []).length + (results.cases || []).length + (results.posts || []).length} 条</span></div>
      <div class="desktop-product-grid">${(results.products || []).map(productCard).join('')}</div>
      <div class="desktop-product-grid">${(results.cases || []).map(c => caseCard({ ...c, id: c.item_key || c.id })).join('')}</div>
      <div class="feed-grid">${(results.posts || []).map(postCard).join('')}</div>
    </section>`
  }

  views.favorites = function () {
    const list = state.favorites.map(findProduct).filter(Boolean)
    return `<section class="desktop-section"><div class="section-title"><h2>我的收藏</h2><span>${list.length} 件</span></div>
      <div class="desktop-product-grid">${list.map(p => `<article class="desktop-product">
        <img src="${asset(p.img)}" alt="${esc(p.name)}" />
        <div class="desktop-product-info"><b data-page="detail" data-code="${esc(p.code)}">${esc(p.code)}${esc(p.name)}</b><span>¥ ${p.price}</span>
        <button class="ui-btn ui-btn--ghost" data-act="remove-favorite" data-code="${esc(p.code)}">取消收藏</button></div>
      </article>`).join('') || '<p class="muted">还没有收藏商品。</p>'}</div></section>`
  }

  views.cart = function () {
    const subtotal = state.cart.reduce((s, i) => s + i.qty * i.product.price, 0)
    return `<section class="desktop-section"><div class="section-title"><h2>购物车</h2><span>${state.cart.length} 种商品</span></div>
      ${state.cart.map(i => `<div class="cart-row"><img src="${asset(i.product.img)}" alt="" /><b>${esc(i.code)}${esc(i.product.name)}</b><span>${esc(i.color)}</span>
        <button class="ui-btn ui-btn--ghost" data-act="cart-qty" data-code="${esc(i.code)}" data-d="-1">−</button><span>${i.qty}</span><button class="ui-btn ui-btn--ghost" data-act="cart-qty" data-code="${esc(i.code)}" data-d="1">＋</button><strong>¥ ${i.qty * i.product.price}</strong></div>`).join('') || '<div class="empty-panel">购物车还是空的。<button class="ui-btn ui-btn--primary" data-page="category">去逛逛</button></div>'}
      <div class="cart-summary"><span>合计 ¥ ${subtotal}</span><button class="ui-btn ui-btn--ghost" data-act="cart-inquiry">转为询价</button><button class="ui-btn ui-btn--ghost" data-act="clear-cart">清空</button><button class="ui-btn ui-btn--primary" data-page="checkout">去结算</button></div>
    </section>`
  }

  views.checkout = function () {
    const c = calcCheckout()
    const coupons = (state.wallet && state.wallet.coupons) || []
    return `<section class="desktop-section"><div class="section-title"><h2>结算</h2><span>${state.cart.length} 种商品</span></div>
      <div class="checkout-layout">
        <div>
          <h3>收货地址</h3>
          ${state.addresses.length ? `<select data-act="address-select">${state.addresses.map(a => `<option value="${a.id}" ${a.def ? 'selected' : ''}>${esc(a.name)} ${esc(a.phone)} ${esc(a.detail)}</option>`).join('')}</select>` : '<p>还没有地址。</p>'}
          <button class="ui-btn ui-btn--ghost" data-page="addresses">管理地址</button>
          <h3>优惠</h3>
          <select data-act="coupon-select"><option value="">不使用优惠券</option>${coupons.filter(x => x.usable === true || (x.usable === undefined && x.status === 'UNUSED')).map(x => `<option value="${x.id}" ${String(state.couponId) === String(x.id) ? 'selected' : ''}>${esc(x.name)} · 满${x.threshold}减${x.value}</option>`).join('')}</select>
          <label><input type="checkbox" data-act="points-toggle" ${state.usePoints ? 'checked' : ''} /> 使用积分（可用 ${state.wallet ? state.wallet.balance : 0}）</label>
          <h3>支付方式</h3>
          ${['wechat','alipay','cod'].map(p => `<label><input type="radio" name="pay" value="${p}" data-act="pay-choice" ${state.pay === p ? 'checked' : ''} /> ${{ wechat:'微信支付', alipay:'支付宝', cod:'货到付款' }[p]}</label>`).join('')}
          <textarea data-act="order-remark" placeholder="订单备注">${esc(state.remark)}</textarea>
        </div>
        <aside class="checkout-summary">
          <h3>订单明细</h3>
          ${state.cart.map(i => `<div class="drawer-row"><b>${esc(i.product.name)} × ${i.qty}</b><strong>¥ ${i.qty * i.product.price}</strong></div>`).join('')}
          <div class="drawer-row"><span>商品小计</span><strong>¥ ${c.subtotal}</strong></div>
          <div class="drawer-row"><span>优惠</span><strong>− ¥ ${c.discount}</strong></div>
          <div class="drawer-row total"><span>应付</span><strong>¥ ${c.total}</strong></div>
          <button class="ui-btn ui-btn--primary" data-act="submit-order">提交订单</button>
        </aside>
      </div>
    </section>`
  }

  views.orders = function () {
    const list = state.orderFilter === 'ALL' ? state.orders : state.orders.filter(o => o.status === state.orderFilter)
    return `<section class="desktop-section"><div class="section-title"><h2>我的订单</h2><span>${list.length} 单</span></div>
      <div class="filters">${['ALL','待支付','待发货','待收货','已完成','售后中'].map(s => `<button class="ui-btn ui-btn--ghost ${state.orderFilter === s ? 'on' : ''}" data-act="order-filter" data-status="${s}">${s === 'ALL' ? '全部' : s}</button>`).join('')}</div>
      ${list.map(o => `<div class="order-card"><div class="order-head"><b>${esc(o.no)}</b>${statusPill(o.status)}<span>¥ ${o.total}</span></div>
        <div class="order-items">${(o.items || []).map(i => `<span>${esc(i.name || i.productName || i.code)} × ${i.qty}</span>`).join('')}</div>
        <div class="order-actions"><button class="ui-btn ui-btn--ghost" data-page="order" data-no="${esc(o.no)}">详情</button>
        ${o.status === '待支付' ? `<button class="ui-btn ui-btn--primary" data-act="pay-order" data-no="${esc(o.no)}">去支付</button>` : ''}
        ${o.status === '待收货' ? `<button class="ui-btn ui-btn--primary" data-act="advance-order" data-no="${esc(o.no)}">确认收货</button>` : ''}
        ${['待发货','待收货','已完成'].includes(o.status) ? `<button class="ui-btn ui-btn--ghost" data-act="after-sale" data-no="${esc(o.no)}">申请售后</button>` : ''}</div>
      </div>`).join('') || '<div class="empty-panel">没有符合条件的订单。</div>'}
    </section>`
  }

  views.order = function () {
    const o = state.orders.find(x => x.no === state.params.no) || {}
    const steps = ['待支付','待发货','待收货','已完成']
    const idx = o.status === '售后中' ? 3 : steps.indexOf(o.status)
    return `<section class="desktop-section"><div class="section-title"><h2>订单 ${esc(o.no || '')}</h2>${statusPill(o.status)}</div>
      <div class="timeline">${steps.map((s, i) => `<span class="${i <= idx ? 'done' : ''}">${s}</span>`).join('')}</div>
      <div class="order-detail">
        <h3>商品</h3>${(o.items || []).map(i => `<div class="drawer-row"><b>${esc(i.name || i.productName || i.code)} × ${i.qty}</b><strong>¥ ${i.price * i.qty}</strong></div>`).join('')}
        <h3>收货信息</h3><p>${esc((o.address && o.address.name) || '')} ${esc(maskPhone(o.address && o.address.phone))} · ${esc((o.address && o.address.detail) || '')}</p>
        <h3>支付</h3><p>${esc(o.paymentStatus || '')} · 应付 ¥ ${o.total}</p>
        <div class="detail-actions">
          ${o.status === '待支付' ? `<button class="ui-btn ui-btn--primary" data-act="pay-order" data-no="${esc(o.no)}">去支付</button>` : ''}
          ${o.status === '待收货' ? `<button class="ui-btn ui-btn--primary" data-act="advance-order" data-no="${esc(o.no)}">确认收货</button>` : ''}
          ${['待发货','待收货','已完成'].includes(o.status) ? `<button class="ui-btn ui-btn--ghost" data-act="after-sale" data-no="${esc(o.no)}">申请售后</button>` : ''}
          <button class="ui-btn ui-btn--ghost" data-page="messages">查看消息</button>
          <button class="ui-btn ui-btn--ghost" data-page="aftersales">售后进度</button>
        </div>
      </div>
    </section>`
  }

  views.messages = function () {
    return `<section class="desktop-section"><div class="section-title"><h2>消息中心</h2><div><button class="ui-btn ui-btn--ghost" data-act="read-all">全部已读</button><button class="ui-btn ui-btn--ghost" data-act="clear-messages">清空</button></div></div>
      ${state.messages.map(m => `<div class="message-row ${m.read ? '' : 'unread'}"><div><b>${esc(m.title)}</b><p>${esc(m.body)}</p><span>${esc(m.time)}</span></div><button class="ui-btn ui-btn--ghost" data-act="read-message" data-id="${esc(m.id)}">标记已读</button></div>`).join('') || '<div class="empty-panel">暂无消息。</div>'}
    </section>`
  }

  views.addresses = function () {
    return `<section class="desktop-section"><div class="section-title"><h2>地址管理</h2><span>${state.addresses.length} 个</span></div>
      ${state.addresses.map(a => `<div class="cart-row"><b>${esc(a.name)} ${esc(a.phone)}</b><span>${esc(a.detail)}</span>${a.def ? statusPill('默认') : ''}
        <button class="ui-btn ui-btn--ghost" data-act="set-default-address" data-id="${esc(a.id)}">设为默认</button>
        <button class="ui-btn ui-btn--ghost" data-act="edit-address" data-id="${esc(a.id)}">编辑</button>
        <button class="ui-btn ui-btn--danger" data-act="delete-address" data-id="${esc(a.id)}">删除</button></div>`).join('')}
      <div class="address-form"><h3>新增 / 编辑地址</h3>
        <input data-act="address-name" placeholder="收货人" />
        <input data-act="address-phone" placeholder="手机号" />
        <input data-act="address-detail" placeholder="详细地址" />
        <button class="ui-btn ui-btn--primary" data-act="save-address">保存地址</button>
      </div>
    </section>`
  }

  views.service = function () {
    const d = state.chat || { list: [] }
    return `<section class="desktop-section"><div class="section-title"><h2>客服咨询</h2><span>服务商 : 萝卜家具</span></div>
      <div class="chat-panel">${d.list.map(m => `<div class="chat-row ${m.sender_role === 'customer' ? 'me' : ''}"><span>${esc(m.content)}</span></div>`).join('') || '<p class="muted">有任何家具选购问题，直接留言。</p>'}</div>
      <div class="filter-bar"><input data-act="chat-input" placeholder="输入咨询内容" /><button class="ui-btn ui-btn--primary" data-act="send-chat">发送</button></div>
      <div class="filter-bar">${[1,2,3,4,5].map(n => `<button class="ui-btn ui-btn--ghost" data-act="rate-chat" data-n="${n}">${n} 星</button>`).join('')}<span>当前评分：${d.rating || 0}</span></div>
    </section>`
  }

  views.profile = function () {
    const w = state.wallet || { balance: 0, coupons: [] }
    return `<section class="desktop-section"><div class="section-title"><h2>个人中心</h2><span>${esc(state.form.profileName || '访客客户')}</span></div>
      <div class="cards"><div class="card"><span>积分</span><b>${w.balance}</b></div><div class="card"><span>优惠券</span><b>${w.coupons.length}</b></div><div class="card"><span>订单</span><b>${state.orders.length}</b></div></div>
      <div class="profile-grid">
        <input data-act="profile-name" placeholder="修改昵称" value="${esc(state.form.profileName || '')}" />
        <button class="ui-btn ui-btn--ghost" data-act="save-profile">保存昵称</button>
        <input data-act="login-phone" placeholder="手机号" />
        <input data-act="login-code" placeholder="验证码" />
        <button class="ui-btn ui-btn--ghost" data-act="get-code">获取验证码</button>
        <button class="ui-btn ui-btn--primary" data-act="login-sms">短信登录</button>
        ${state.logged ? '<button class="ui-btn ui-btn--danger" data-act="logout-customer">退出登录</button>' : ''}
      </div>
      <div class="filters">
        <button class="ui-btn ui-btn--ghost" data-page="orders">订单</button>
        <button class="ui-btn ui-btn--ghost" data-page="addresses">地址</button>
        <button class="ui-btn ui-btn--ghost" data-page="favorites">收藏</button>
        <button class="ui-btn ui-btn--ghost" data-page="inquiries">询价</button>
        <button class="ui-btn ui-btn--ghost" data-page="messages">消息</button>
        <button class="ui-btn ui-btn--ghost" data-page="aftersales">售后</button>
        <button class="ui-btn ui-btn--ghost" data-page="service">客服</button>
      </div>
    </section>`
  }

  views.notice = function () {
    const n = state.notices.find(x => String(x.id) === String(state.params.id)) || {}
    return `<section class="desktop-section post-body"><span class="eyebrow">NOTICE</span><h1>${esc(n.title || '公告详情')}</h1><p>${esc(n.body || '')}</p><button class="ui-btn ui-btn--ghost" data-page="home">返回首页</button></section>`
  }

  views.aftersales = function () {
    return `<section class="desktop-section"><div class="section-title"><h2>售后进度</h2><span>${state.afterSales.length} 单</span></div>
      ${state.afterSales.map(a => `<div class="order-card"><div class="order-head"><b>${esc(a.order_no)}</b>${statusPill(a.status)}</div>
        <p>${esc(a.reason || '客户申请售后')}</p>${a.reply ? `<p>商家回复：${esc(a.reply)}</p>` : ''}</div>`).join('') || '<div class="empty-panel">暂无售后单。</div>'}
    </section>`
  }

  views.inquiries = function () {
    return `<section class="desktop-section"><div class="section-title"><h2>我的询价</h2><span>${state.inquiries.length} 条</span></div>
      ${state.inquiries.map(i => `<div class="message-row"><div><b>${esc(i.title || i.text)}</b><p>${esc(i.desc || i.reply || '待回复')}</p></div><button class="ui-btn ui-btn--danger" data-act="remove-inquiry" data-id="${esc(i.id)}">删除</button></div>`).join('') || '<div class="empty-panel">暂无询价。</div>'}
    </section>`
  }

  function findProduct(code) {
    return state.products.find(p => p.code === code) || Object.values(LBData.PRODUCTS).flat().find(p => p.code === code)
  }
  function maskPhone(phone) { return String(phone || '').replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2') }
  function productCard(p) {
    return `<article class="desktop-product" data-page="detail" data-code="${esc(p.code)}">
      <img src="${asset(p.img)}" alt="${esc(p.name)}" />
      <div class="desktop-product-info"><b>${esc(p.code)}${esc(p.name)}</b><span>${esc(p.material)} · ${esc(p.size)}</span><strong>¥ ${p.price}</strong></div>
    </article>`
  }
  function caseCard(c) {
    return `<article class="desktop-product" data-page="case" data-id="${esc(c.id)}">
      <img src="${asset(c.img)}" alt="${esc(c.title)}" />
      <div class="desktop-product-info"><b>${esc(c.title)}</b><span>${esc(c.place || (c.extra && c.extra.place) || '')}</span><strong>${esc(c.material || (c.extra && c.extra.material) || '')}</strong></div>
    </article>`
  }
  function postCard(p) {
    return `<article class="feed-card" data-page="post" data-id="${esc(p.id)}">
      <img src="../assets/case${(p.id % 6) + 1}.jpg" alt="${esc(p.title)}" />
      <div class="feed-body"><span class="ui-pill">${esc(p.cat)}</span><h3>${esc(p.title)}</h3><p>${esc(String(p.body || '').slice(0, 50))}…</p>
      <div class="feed-meta">${esc(p.author || p.author_name)} · ${p.likes || 0} 赞 · ${p.comment_count || 0} 回复</div></div>
    </article>`
  }
  function calcCheckout() {
    const subtotal = state.cart.reduce((s, i) => s + i.qty * i.product.price, 0)
    const coupon = (state.wallet && state.wallet.coupons || []).find(c =>
      String(c.id) === String(state.couponId) && subtotal >= c.threshold &&
      (c.usable === true || (c.usable === undefined && c.status === 'UNUSED')))
    const couponOff = coupon ? coupon.value : 0
    const rules = (state.wallet && state.wallet.rules) || { step: 100, useDivisor: 10 }
    const pointsUsed = state.usePoints && state.wallet ? Math.floor(state.wallet.balance / rules.step) * rules.step : 0
    const pointsOff = Math.min(pointsUsed / rules.useDivisor, Math.max(0, subtotal - couponOff))
    const discount = couponOff + pointsOff
    return { subtotal, couponOff, pointsOff, discount, total: subtotal - discount }
  }

  function render() {
    const notice = state.loadError
      ? `<div class="desktop-notice desktop-notice--error">服务连接失败：${esc(state.loadError)} <button data-act="retry-load">重试</button></div>`
      : state.loading ? '<div class="desktop-notice">正在加载数据…</div>' : ''
    root.innerHTML = header() + `${notice}<main class="site-main">${(views[state.page] || views.home)()}</main>`
  }

  async function loadPage() {
    const Gw = window.LBGateway
    if (state.page === 'detail') {
      const p = findProduct(state.params.code)
      state.selectedColor = p ? p.color : ''
      state.reviews = await Gw.reviews(state.params.code).catch(() => [])
    }
    if (state.page === 'post') {
      const d = await Gw.post(state.params.id).catch(() => ({}))
      state.post = d
      state.comments = await Gw.comments(state.params.id).catch(() => [])
    }
    if (state.page === 'service') state.chat = await Gw.chatMessages().catch(() => ({ list: [] }))
    if (state.page === 'messages') state.messages = await Gw.messages().catch(() => state.messages)
    if (state.page === 'orders') {
      const d = await Gw.orders().catch(() => ({ list: state.orders }))
      state.orders = d.list || []
    }
    if (state.page === 'order') {
      const d = await Gw.order(state.params.no).catch(() => null)
      if (d) {
        const idx = state.orders.findIndex(o => o.no === d.no)
        if (idx >= 0) state.orders[idx] = d
        else state.orders.unshift(d)
      }
    }
    if (state.page === 'addresses') state.addresses = await Gw.addresses().catch(() => state.addresses)
    if (state.page === 'favorites') state.favorites = await Gw.favorites().catch(() => state.favorites)
    if (state.page === 'inquiries') state.inquiries = await Gw.myInquiries().catch(() => state.inquiries)
    if (state.page === 'checkout') {
      state.cart = await Gw.cart().catch(() => state.cart)
      state.addresses = await Gw.addresses().catch(() => state.addresses)
      state.wallet = await Gw.wallet().catch(() => state.wallet)
    }
    if (state.page === 'search') state.searchHistory = await Gw.searchHistory().catch(() => state.searchHistory)
    if (state.page === 'profile') {
      state.wallet = await Gw.wallet().catch(() => state.wallet)
      const me = await Gw.profile().catch(() => null)
      if (me && me.name) state.form.profileName = me.name
    }
  }

  async function go(page, params) {
    state.page = page
    state.params = params || {}
    await loadPage()
    render()
  }

  async function refreshData() {
    state.loading = true
    state.loadError = null
    try {
      const snap = await G.bootstrap()
      state.config = snap.config || {}
      Object.assign(state, {
        products: snap.products || [], orders: snap.orders || [], messages: snap.messages || [],
        wallet: snap.wallet || null, favorites: snap.favorites || [], cart: snap.cart || [],
        addresses: snap.addresses || [], inquiries: snap.inquiries || [], posts: snap.posts || [],
        cases: snap.cases || [], notices: snap.notices || [], searchHistory: snap.searchHistory || []
      })
      state.categories = await G.categories().catch(() => [])
      state.banners = await G.content('banner').catch(() => [])
      state.afterSales = await G.afterSales('mine').catch(() => [])
      if (!state.addressId && state.addresses.length) {
        state.addressId = (state.addresses.find(a => a.def) || state.addresses[0]).id
      }
    } catch (e) {
      state.loadError = e.message || '服务端暂时不可用'
    } finally {
      state.loading = false
    }
  }

  async function reload() {
    await refreshData()
    await loadPage()
    render()
  }

  async function openCartDrawer() {
    const list = await G.cart()
    const rows = list.map(i => `<div class="drawer-row"><b>${esc(i.code)}</b><span>× ${i.qty}</span><strong>¥ ${i.price * i.qty}</strong></div>`).join('')
    const drawer = document.createElement('div')
    drawer.className = 'desktop-drawer'
    drawer.innerHTML = `<div class="drawer-mask" data-act="close-drawer"></div>
      <aside class="drawer-panel">
        <div class="drawer-head"><h3>购物车</h3><button class="ui-btn ui-btn--ghost" data-act="close-drawer">${icon('close')}</button></div>
        ${rows || '<p class="muted">购物车还是空的</p>'}
        <button class="ui-btn ui-btn--primary" data-page="cart">查看购物车</button>
        <button class="ui-btn ui-btn--ghost" data-act="close-drawer">继续挑选</button>
      </aside>`
    document.body.appendChild(drawer)
  }

  async function addToCart(code) {
    await G.addCart(code, 1, state.selectedColor || '原木色')
    await refreshData()
    await openCartDrawer()
  }

  async function handleAction(act, d) {
    try {
      if (act === 'retry-load') return reload()
      if (act === 'ask-cancel' || act === 'ask-ok') return
      if (act === 'open-cart') return openCartDrawer()
      if (act === 'close-drawer') {
        const el = document.querySelector('.desktop-drawer')
        if (el) el.remove()
        return
      }
      if (act === 'add-cart') return addToCart(d.code)
      if (act === 'color') { state.selectedColor = d.color; return render() }
      if (act === 'favorite') {
        if (state.favorites.includes(d.code)) await G.removeFavorite(d.code)
        else await G.addFavorite(d.code)
        toast('收藏状态已更新'); return reload()
      }
      if (act === 'inquiry') {
        const text = await askText('咨询内容', '这款家具支持定制吗？')
        if (!text) return
        await G.addInquiry(text, 'product'); toast('询价已提交'); state.form.inquiryText = text; return reload()
      }
      if (act === 'case-inquiry') {
        const c = state.cases.find(x => String(x.id) === String(d.id)) || {}
        const text = await askText('咨询同款案例', `咨询同款：${c.title || ''}`)
        if (!text) return
        await G.addInquiry(text, 'case'); toast('咨询已提交'); return reload()
      }
      if (act === 'cart-qty') {
        const item = state.cart.find(i => i.code === d.code)
        if (!item) return
        await G.updateCart(d.code, item.qty + Number(d.d)); return reload()
      }
      if (act === 'clear-cart') {
        if (!window.confirm('确认清空购物车？')) return
        await G.clearCart(); toast('购物车已清空'); return reload()
      }
      if (act === 'cart-inquiry') {
        if (!state.cart.length) return toast('购物车为空')
        const text = `询价 ${state.cart.length} 款家具，合计 ¥ ${state.cart.reduce((s, i) => s + i.qty * i.product.price, 0)}`
        await G.addInquiry(text, 'cart'); await G.clearCart(); toast('询价已提交'); return reload()
      }
      if (act === 'apply-filter') return render()
      if (act === 'reset-filter') {
        state.filter = { keyword: '', category: '', material: '全部材质', price: 'all', sort: 'default' }
        return render()
      }
      if (act === 'new-post') {
        const title = await askText('话题标题', '')
        if (!title) return
        const body = await askText('话题内容', '', true)
        if (!title || !body) return
        await G.createPost({ cat: '选购经验', title, body }); toast('话题已发布'); await refreshData(); return go('community')
      }
      if (act === 'like-post') { await G.likePost(d.id); toast('已点赞'); await refreshData(); return go('post', { id: d.id }) }
      if (act === 'focus-comment') { const el = document.querySelector('[data-act="comment-input"]'); if (el) el.focus(); return }
      if (act === 'submit-comment') {
        const body = state.form['comment-input']
        if (!body) return toast('请输入回复内容')
        await G.addComment(d.id, body); state.form['comment-input'] = ''; toast('回复已发布'); return go('post', { id: d.id })
      }
      if (act === 'search' || act === 'search-history') {
        const q = act === 'search-history' ? d.q : state.form['search-input']
        if (!q) return toast('请输入搜索词')
        state.searchQuery = q
        await G.addSearchHistory(q)
        state.searchResult = await G.search(q)
        return reload()
      }
      if (act === 'clear-history') { await G.clearSearchHistory(); toast('历史已清空'); return reload() }
      if (act === 'remove-favorite') { await G.removeFavorite(d.code); toast('已取消收藏'); return reload() }
      if (act === 'submit-order') {
        if (!state.addressId) return go('addresses')
        if (!state.cart.length) return toast('购物车为空')
        const payload = {
          items: state.cart.map(i => ({ p: i.product, qty: i.qty, color: i.color })),
          address: state.addresses.find(a => String(a.id) === String(state.addressId)),
          pay: state.pay, remark: state.form['order-remark'] || '',
          couponId: state.couponId, usePoints: state.usePoints
        }
        const saved = await once('submitOrder', () => G.submitOrder(payload))
        if (saved === BUSY) return
        await G.clearCart()
        state.couponId = null; state.usePoints = false
        toast(`订单 ${saved.no} 已创建，请完成支付`)
        await refreshData(); return go('orders')
      }
      if (act === 'order-filter') { state.orderFilter = d.status; return render() }
      if (act === 'pay-order') {
        const result = await once('pay:' + d.no, async () => {
          const p = await G.ensurePayment(d.no)
          return G.pay(p.paymentId)
        })
        if (result === BUSY) return
        toast('支付成功'); await refreshData(); return go('order', { no: d.no })
      }
      if (act === 'advance-order') { await G.advanceOrder(d.no, '已完成'); toast('订单已完成'); return reload() }
      if (act === 'after-sale') { await G.applyAfterSale(d.no); toast('售后已提交'); return reload() }
      if (act === 'read-all') { await G.readAllMessages(); toast('已全部标为已读'); return reload() }
      if (act === 'clear-messages') {
        if (!window.confirm('确认清空消息？')) return
        await G.clearMessages(); toast('消息已清空'); return reload()
      }
      if (act === 'read-message') { await G.readMessage(d.id); return reload() }
      if (act === 'set-default-address') { await G.setDefaultAddress(d.id); toast('已设为默认'); return reload() }
      if (act === 'edit-address') {
        const a = state.addresses.find(x => String(x.id) === String(d.id))
        if (!a) return
        state.form['address-name'] = a.name; state.form['address-phone'] = a.phone; state.form['address-detail'] = a.detail
        state.editAddressId = a.id
        const name = document.querySelector('[data-act="address-name"]'); const phone = document.querySelector('[data-act="address-phone"]'); const detail = document.querySelector('[data-act="address-detail"]')
        if (name) name.value = a.name; if (phone) phone.value = a.phone; if (detail) detail.value = a.detail
        return
      }
      if (act === 'delete-address') {
        if (!window.confirm('确认删除该地址？')) return
        await G.removeAddress(d.id); toast('地址已删除'); return reload()
      }
      if (act === 'save-address') {
        const payload = { name: state.form['address-name'], phone: state.form['address-phone'], detail: state.form['address-detail'] }
        if (!payload.name || !payload.phone || !payload.detail) return toast('请填写完整')
        if (state.editAddressId) payload.id = state.editAddressId
        await G.saveAddress(payload)
        state.editAddressId = null
        toast('地址已保存'); return reload()
      }
      if (act === 'send-chat') {
        const content = state.form['chat-input']
        if (!content) return toast('请输入咨询内容')
        await G.sendChat(content); state.form['chat-input'] = ''; return go('service')
      }
      if (act === 'rate-chat') { await G.rateChat(Number(d.n)); toast('感谢评价'); return go('service') }
      if (act === 'get-code') {
        const phone = state.form['login-phone']
        if (!/^1\d{10}$/.test(phone || '')) return toast('请输入正确手机号')
        await G.sendSmsCode(phone); toast('验证码已发送'); return
      }
      if (act === 'login-sms') {
        const code = state.form['login-code']
        if (!/^\d{6}$/.test(code || '')) return toast('请输入 6 位验证码')
        const result = await once('login', () => G.loginBySms(state.form['login-phone'], code, state.form['profile-name'] || '萝卜用户'))
        if (result === BUSY) return
        state.logged = true
        toast('登录成功'); return reload()
      }
      if (act === 'logout-customer') {
        const result = await once('logout', () => G.logout('customer'))
        if (result === BUSY) return
        state.logged = false
        state.form.profileName = '访客客户'
        toast('已退出登录'); return reload()
      }
      if (act === 'save-profile') {
        const name = state.form['profile-name']
        if (!name) return toast('请输入昵称')
        await G.updateProfile({ name }); toast('资料已保存'); return reload()
      }
      if (act === 'add-review') {
        const title = state.form['review-title']; const body = state.form['review-body']
        if (!title || !body) return toast('请填写评价标题和内容')
        await G.addReview({ code: d.code, title, body, rating: 5 }); toast('评价已发布')
        state.form['review-title'] = ''; state.form['review-body'] = ''
        return go('detail', { code: d.code })
      }
      if (act === 'remove-inquiry') { await G.removeInquiry(d.id); toast('询价已删除'); return reload() }
    } catch (e) {
      toast(e.message || '操作失败')
    }
  }

  function bind() {
    document.addEventListener('click', async function (e) {
      const pageEl = e.target.closest('[data-page]')
      if (pageEl) return go(pageEl.dataset.page, { code: pageEl.dataset.code, id: pageEl.dataset.id, no: pageEl.dataset.no })
      const actEl = e.target.closest('[data-act]')
      if (actEl) await handleAction(actEl.dataset.act, actEl.dataset)
    })
    document.addEventListener('input', function (e) {
      const a = e.target.dataset.act
      if (!a) return
      state.form[a] = e.target.value
      if (a === 'order-remark') state.remark = e.target.value
    })
    document.addEventListener('change', function (e) {
      const a = e.target.dataset.act
      if (!a) return
      state.form[a] = e.target.value
      if (a === 'filter-category') state.filter.category = e.target.value
      if (a === 'filter-material') state.filter.material = e.target.value
      if (a === 'filter-price') state.filter.price = e.target.value
      if (a === 'filter-sort') state.filter.sort = e.target.value
      if (a === 'filter-keyword') state.filter.keyword = e.target.value
      if (a === 'address-select') state.addressId = e.target.value
      if (a === 'coupon-select') state.couponId = e.target.value || null
      if (a === 'pay-choice') state.pay = e.target.value
      if (a === 'points-toggle') state.usePoints = e.target.checked
      if (a === 'apply-filter' || a === 'filter-category' || a === 'filter-material' || a === 'filter-price' || a === 'filter-sort') render()
      if (a === 'coupon-select' || a === 'points-toggle' || a === 'pay-choice') render()
    })
  }

  async function bootstrap() {
    state.logged = !!(G.getToken && G.getToken('customer'))
    await refreshData()
    bind()
    render()
    return state
  }

  window.Desktop = { state, views, go, render, bootstrap, openCartDrawer, addToCart }
  bootstrap()
})()

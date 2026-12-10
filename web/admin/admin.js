(function () {
  const BASE = location.origin
  let token = sessionStorage.getItem('lb-admin-token') || ''
  let role = ''
  let page = 'dashboard'
  let dashboardRange = '30d'
  let orderFilter = ''
  let orderSort = 'newest'
  let orderPage = 1
  let productFilter = 'ALL'
  let productSort = 'code'
  let productPage = 1
  let activeSession = null
  let editingCouponId = null
  let contentKind = 'case'
  const PAGE_SIZE = 8
  const $ = id => document.getElementById(id)
  const E = AdminUI.esc

  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show')
    setTimeout(() => el.classList.remove('show'), 1800)
  }

  async function api(method, path, body) {
    const headers = { 'Content-Type': 'application/json' }
    if (token) headers.Authorization = 'Bearer ' + token
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
    const data = await res.json()
    if (!data.ok) { const e = new Error(data.error.message); e.code = data.error.code; throw e }
    return data.data
  }

  const items = [
    { key: 'dashboard', name: '数据看板' }, { key: 'products', name: '商品管理' },
    { key: 'categories', name: '分类管理' }, { key: 'homepage', name: '首页配置' },
    { key: 'config', name: '运营配置' },
    { key: 'orders', name: '订单管理' }, { key: 'aftersales', name: '售后处理' },
    { key: 'inquiries', name: '询价处理' }, { key: 'chat', name: '客服会话' },
    { key: 'reviews', name: '评价审核' }, { key: 'posts', name: '社区审核' },
    { key: 'contents', name: '内容管理' }, { key: 'coupons', name: '优惠券管理' },
    { key: 'points', name: '积分规则' }, { key: 'messages', name: '消息中心' }
  ]

  function renderNav() {
    $('nav').innerHTML = items.map(i => `<div data-key="${i.key}" class="${page === i.key ? 'on' : ''}">${i.name}</div>`).join('')
    $('nav').querySelectorAll('div').forEach(d => d.onclick = () => { page = d.dataset.key; render() })
  }

  async function render() {
    renderNav()
    $('title').textContent = (items.find(i => i.key === page) || {}).name || ''
    const box = $('content')
    box.innerHTML = AdminUI.listState('loading')
    try {
      if (page === 'dashboard') {
        const d = await api('GET', `/api/dashboard?range=${encodeURIComponent(dashboardRange)}`)
        box.innerHTML = `<div class="cards">
          <div class="stat" data-go="orders"><div class="label">订单总数</div><div class="value">${d.orders}</div></div>
          <div class="stat" data-go="orders"><div class="label">待处理</div><div class="value">${d.pending}</div></div>
          <div class="stat" data-go="orders"><div class="label">在途</div><div class="value">${d.inTransit}</div></div>
          <div class="stat" data-go="aftersales"><div class="label">售后</div><div class="value">${d.afterSale}</div></div>
        </div><div class="panel"><h3>待办与趋势</h3>
          <div class="filters"><select id="dashRange">${[['7d','近 7 天'],['30d','近 30 天'],['90d','近 90 天'],['all','全部']].map(r => `<option value="${r[0]}" ${dashboardRange === r[0] ? 'selected' : ''}>${r[1]}</option>`).join('')}</select><button data-act="export-dashboard">导出 CSV</button></div>
          <p>待处理订单 <b>${d.pending}</b> · 待回复询价 <b>${d.inquiries}</b> · 在售商品 <b>${d.products}</b> · 生成于 ${E(d.generatedAt)}</p>
          ${d.trend && d.trend.length ? `<table><thead><tr><th>日期</th><th>订单数</th><th>成交额</th></tr></thead><tbody>${d.trend.map(t => `<tr><td>${E(t.day)}</td><td>${E(t.orders)}</td><td>¥${E(t.amount || 0)}</td></tr>`).join('')}</tbody></table>` : AdminUI.listState('empty', '当前时间范围暂无订单')}
          <div class="filters"><button data-go="orders">查看订单</button><button data-go="inquiries">处理询价</button><button data-go="products">管理商品</button></div></div>`
        box.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { page = b.dataset.go; render() })
        $('dashRange').onchange = e => { dashboardRange = e.target.value; render() }
        box.querySelectorAll('[data-act=export-dashboard]').forEach(b => b.onclick = () => {
          const escapeCsv = value => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'
          const rows = [['日期', '订单数', '成交额']].concat((d.trend || []).map(t => [t.day, t.orders, t.amount || 0]))
          const csv = '\ufeff' + rows.map(row => row.map(escapeCsv).join(',')).join('\n')
          const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
          const a = document.createElement('a')
          a.href = url; a.download = `dashboard-${d.range}.csv`; a.click()
          URL.revokeObjectURL(url)
          toast('看板数据已导出')
        })
      }
      if (page === 'products') {
        const [d, cats] = await Promise.all([api('GET', '/api/admin/products'), api('GET', '/api/categories?all=1')])
        const filtered = d.list.filter(p => productFilter === 'ALL' || (productFilter === 'ON' ? p.active : !p.active))
        const sorted = filtered.slice().sort((a, b) => {
          if (productSort === 'price') return Number(a.price) - Number(b.price)
          if (productSort === 'stock') return Number(b.stock) - Number(a.stock)
          return String(a.code).localeCompare(String(b.code))
        })
        const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
        if (productPage > totalPages) productPage = totalPages
        const visible = sorted.slice((productPage - 1) * PAGE_SIZE, productPage * PAGE_SIZE)
        box.innerHTML = `<div class="panel"><h3>商品列表（${filtered.length}）</h3>
          <div class="filters">
            <button data-act="batch-on" class="ui-btn ui-btn--ghost">批量上架</button>
            <button data-act="batch-off" class="ui-btn ui-btn--danger">批量下架</button>
            <button data-act="new-product" class="ui-btn ui-btn--primary">新增商品</button>
          </div>
          ${AdminUI.listToolbar([{ key: 'ALL', name: '全部' }, { key: 'ON', name: '在售' }, { key: 'OFF', name: '下架' }], productFilter, 'pfilter', [{ key: 'code', name: '按编号' }, { key: 'price', name: '按价格' }, { key: 'stock', name: '按库存' }], productSort)}
          ${visible.length ? `<table>
          <thead><tr><th></th><th>编号</th><th>名称</th><th>分类</th><th>价格</th><th>库存</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>${visible.map(p => `<tr><td><input type="checkbox" data-product-check value="${E(p.code)}" /></td><td>${E(p.code)}</td><td>${E(p.name)}</td><td>${E((cats.list.find(c => c.code === p.category_code) || {}).name || p.category_code)}</td><td>¥${E(p.price)}</td><td>${E(p.stock)}</td><td>${AdminUI.statusPill(p.active ? 'ACTIVE' : 'HIDDEN')}</td>
            <td><button data-code="${E(p.code)}" data-act="edit-product">编辑</button><button data-code="${E(p.code)}" data-act="toggle-product">${p.active ? '下架' : '上架'}</button></td></tr>`).join('')}</tbody></table>` : AdminUI.listState('empty', '暂无商品')}
          ${AdminUI.pager(productPage, totalPages, 'ppage')}</div>
          <div class="panel admin-form"><h3>商品编辑</h3>
            <input id="pCode" placeholder="商品编号" /><input id="pName" placeholder="商品名称" />
            <select id="pCat">${cats.list.map(c => `<option value="${E(c.code)}">${E(c.name)}</option>`).join('')}</select>
            <input id="pPrice" type="number" placeholder="价格" /><input id="pStock" type="number" placeholder="库存" />
            <input id="pMaterial" placeholder="材质" /><input id="pSize" placeholder="尺寸" />
            <input id="pChip" placeholder="筛选标签，如 橡木桌" /><input id="pTag" placeholder="角标，如 新品" />
            <input id="pSales" type="number" placeholder="销量" /><input id="pRating" placeholder="评分，如 4.9" />
            <input id="pImg" placeholder="图片路径 /assets/xxx.jpg" /><input id="pColor" placeholder="颜色" />
            <textarea id="pDesc" placeholder="商品描述"></textarea><textarea id="pDetail" placeholder="详情说明"></textarea>
            <button id="saveProduct" class="ui-btn ui-btn--primary">保存商品</button>
          </div>`
        async function batchProducts(active) {
          const codes = Array.from(document.querySelectorAll('[data-product-check]:checked')).map(x => x.value)
          if (!codes.length) return toast('请先选择商品')
          if (!active && !window.confirm(`确认下架选中的 ${codes.length} 个商品？`)) return
          for (const code of codes) await api('POST', `/api/admin/products/${code}/status`, { active })
          toast(active ? '已批量上架' : '已批量下架'); render()
        }
        box.querySelectorAll('[data-act=batch-on]').forEach(b => b.onclick = () => batchProducts(true))
        box.querySelectorAll('[data-act=batch-off]').forEach(b => b.onclick = () => batchProducts(false))
        box.querySelectorAll('[data-act=new-product]').forEach(b => b.onclick = () => {
          ['pCode','pName','pPrice','pStock','pMaterial','pSize','pChip','pTag','pSales','pRating','pImg','pColor','pDesc','pDetail'].forEach(id => $(id).value = '')
        })
        box.querySelectorAll('[data-pfilter]').forEach(b => b.onclick = () => { productFilter = b.dataset.pfilter; productPage = 1; render() })
        const productSortEl = box.querySelector('[data-sort-key=pfilter]')
        if (productSortEl) productSortEl.onchange = () => { productSort = productSortEl.value; productPage = 1; render() }
        box.querySelectorAll('[data-ppage]').forEach(b => b.onclick = () => {
          productPage = b.dataset.ppage === 'prev' ? Math.max(1, productPage - 1) : Math.min(totalPages, productPage + 1)
          render()
        })
        function fillProduct(p) {
          $('pCode').value = p.code; $('pName').value = p.name; $('pCat').value = p.category_code || 'desk'
          $('pPrice').value = p.price; $('pStock').value = p.stock; $('pMaterial').value = p.material || ''
          $('pSize').value = p.size || ''; $('pChip').value = p.chip || ''; $('pTag').value = p.tag || ''
          $('pSales').value = p.sales || 0; $('pRating').value = p.rating || '4.9'
          $('pImg').value = p.img || ''; $('pColor').value = p.color || ''
          $('pDesc').value = p.desc || ''; $('pDetail').value = p.detail || ''
        }
        box.querySelectorAll('[data-act=edit-product]').forEach(b => b.onclick = () => fillProduct(d.list.find(p => p.code === b.dataset.code)))
        box.querySelectorAll('[data-act=toggle-product]').forEach(b => b.onclick = async () => {
          const p = d.list.find(x => x.code === b.dataset.code)
          if (p.active && !window.confirm(`确认下架商品 ${p.code}？`)) return
          try { await api('POST', `/api/admin/products/${p.code}/status`, { active: !p.active }); toast('状态已更新'); render() } catch (e) { toast(e.message) }
        })
        $('saveProduct').onclick = async () => {
          const payload = {
            code: $('pCode').value.trim(), name: $('pName').value.trim(), categoryCode: $('pCat').value,
            price: Number($('pPrice').value), stock: Number($('pStock').value), material: $('pMaterial').value.trim(),
            size: $('pSize').value.trim(), chip: $('pChip').value.trim(), tag: $('pTag').value.trim(),
            sales: Number($('pSales').value) || 0, rating: $('pRating').value.trim() || '4.9',
            img: $('pImg').value.trim(), color: $('pColor').value.trim(), desc: $('pDesc').value.trim(),
            detail: $('pDetail').value.trim()
          }
          if (!payload.code || !payload.name || !payload.price) return toast('请填写编号、名称和价格')
          try { const p = await api('POST', '/api/admin/products', payload); fillProduct(p); toast('商品已保存'); render() } catch (e) { toast(e.message) }
        }
      }
      if (page === 'categories') {
        const d = await api('GET', '/api/categories?all=1')
        box.innerHTML = `<div class="panel"><h3>商品分类（${d.list.length}）</h3>
          <table><thead><tr><th>标识</th><th>名称</th><th>排序</th><th>状态</th><th>操作</th></tr></thead><tbody>
          ${d.list.map(c => `<tr><td>${E(c.code)}</td><td>${E(c.name)}</td><td>${E(c.sort)}</td><td>${AdminUI.statusPill(c.status)}</td>
            <td><button data-code="${E(c.code)}" data-act="edit-cat">编辑</button><button data-code="${E(c.code)}" data-status="${c.status === 'ACTIVE' ? 'HIDDEN' : 'ACTIVE'}">${c.status === 'ACTIVE' ? '停用' : '启用'}</button></td></tr>`).join('')}
          </tbody></table></div>
          <div class="panel admin-form"><h3>分类编辑</h3><input id="cCode" placeholder="分类标识 desk" /><input id="cName" placeholder="分类名称" /><input id="cIcon" placeholder="图标（可选）" /><input id="cSort" type="number" placeholder="排序" /><button id="saveCat" class="ui-btn ui-btn--primary">保存分类</button></div>`
        box.querySelectorAll('[data-act=edit-cat]').forEach(b => b.onclick = () => {
          const c = d.list.find(x => x.code === b.dataset.code)
          $('cCode').value = c.code; $('cName').value = c.name; $('cIcon').value = c.icon || ''; $('cSort').value = c.sort
        })
        box.querySelectorAll('button[data-status]').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/categories/${b.dataset.code}/status`, { status: b.dataset.status }); toast('状态已更新'); render() } catch (e) { toast(e.message) }
        })
        $('saveCat').onclick = async () => {
          try { await api('POST', '/api/categories', { code: $('cCode').value.trim(), name: $('cName').value.trim(), icon: $('cIcon').value.trim(), sort: Number($('cSort').value) || 0 }); toast('分类已保存'); render() } catch (e) { toast(e.message) }
        }
      }
      if (page === 'config') {
        const [defs, values] = await Promise.all([
          api('GET', '/api/admin/config/definitions'),
          api('GET', '/api/config')
        ])
        const groups = [...new Set(defs.map(d => d.group))]
        const field = d => {
          const v = values[d.key]
          if (d.type === 'switch') return `<label class="switch"><input type="checkbox" data-config-key="${E(d.key)}" ${v ? 'checked' : ''} /> ${E(d.label)}</label>`
          if (d.type === 'json') return `<div class="field"><label>${E(d.label)}</label><textarea rows="6" data-config-key="${E(d.key)}">${E(JSON.stringify(v, null, 2))}</textarea>${d.hint ? `<small>${E(d.hint)}</small>` : ''}</div>`
          if (d.type === 'textarea') return `<div class="field"><label>${E(d.label)}</label><textarea rows="3" data-config-key="${E(d.key)}">${E(v)}</textarea></div>`
          if (d.type === 'number') return `<div class="field"><label>${E(d.label)}</label><input type="number" data-config-key="${E(d.key)}" value="${E(v)}" /></div>`
          return `<div class="field"><label>${E(d.label)}</label><input data-config-key="${E(d.key)}" value="${E(v)}" />${d.hint ? `<small>${E(d.hint)}</small>` : ''}</div>`
        }
        box.innerHTML = `<div class="panel"><h3>运营配置</h3>
          <p class="muted">这里修改后，用户端小程序下次启动或重新进入页面生效。</p>
          ${groups.map(g => `<h4>${E(g)}</h4>${defs.filter(d => d.group === g).map(field).join('')}`).join('')}
          <button id="saveConfig" class="ui-btn ui-btn--primary">保存全部配置</button>
        </div>`
        $('saveConfig').onclick = async () => {
          try {
            const payload = {}
            box.querySelectorAll('[data-config-key]').forEach(el => {
              const key = el.dataset.configKey
              const def = defs.find(d => d.key === key)
              if (def.type === 'switch') payload[key] = el.checked
              else if (def.type === 'json') payload[key] = el.value
              else if (def.type === 'number') payload[key] = Number(el.value)
              else payload[key] = el.value
            })
            await api('POST', '/api/admin/config', payload)
            toast('运营配置已保存'); render()
          } catch (e) { toast(e.message || '保存失败') }
        }
      }
      if (page === 'homepage') {
        const [banners, notices] = await Promise.all([api('GET', '/api/content/banner?all=1'), api('GET', '/api/content/notice?all=1')])
        const hero = banners.list.find(x => x.item_key === 'home') || {}
        const heroLink = (hero.extra && hero.extra.link) || 'category'
        const links = [['category','家具列表'], ['cases','案例列表'], ['community','社区'], ['service','客服'], ['orders','订单'], ['messages','消息']]
        box.innerHTML = `<div class="panel admin-form"><h3>首页主视觉</h3>
          <input id="bTitle" value="${E(hero.title)}" placeholder="主标题" /><input id="bBody" value="${E(hero.body)}" placeholder="副标题" />
          <input id="bImg" value="${E(hero.img)}" placeholder="背景图 /assets/banner.jpg" /><input id="bCta" value="${E(hero.extra && hero.extra.cta)}" placeholder="按钮文案" />
          <select id="bLink">${links.map(l => `<option value="${l[0]}" ${heroLink === l[0] ? 'selected' : ''}>${l[1]}</option>`).join('')}</select>
          <button id="saveHome" class="ui-btn ui-btn--primary">保存首页配置</button></div>
          <div class="panel"><h3>公告列表（${notices.list.length}）</h3>
            ${notices.list.length ? notices.list.map(n => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${E(n.title)}</b> · ${E(n.item_key)} · ${AdminUI.statusPill(n.status)}
              <div style="margin-top:6px">${E(n.body)}</div>
              <div style="margin-top:8px"><button data-notice-key="${E(n.item_key)}">回填</button><button data-id="${E(n.id)}" data-status="${n.status === 'ACTIVE' ? 'HIDDEN' : 'ACTIVE'}">${n.status === 'ACTIVE' ? '隐藏' : '启用'}</button></div>
            </div>`).join('') : AdminUI.listState('empty', '暂无公告')}
            <div class="admin-form"><h4>新增 / 编辑公告</h4><input id="nKey" placeholder="公告标识，如 0" /><input id="nTitle" placeholder="公告标题" /><input id="nBody" placeholder="公告内容" /><button id="saveNotice" class="ui-btn ui-btn--primary">保存公告</button></div>
          </div>`
        $('saveHome').onclick = async () => {
          try {
            await api('POST', '/api/content/banner', { key: 'home', title: $('bTitle').value.trim(), body: $('bBody').value.trim(), img: $('bImg').value.trim(), extra: { cta: $('bCta').value.trim(), link: $('bLink').value } })
            toast('首页配置已保存'); render()
          } catch (e) { toast(e.message) }
        }
        box.querySelectorAll('[data-notice-key]').forEach(b => b.onclick = () => {
          const row = notices.list.find(n => n.item_key === b.dataset.noticeKey)
          if (!row) return
          $('nKey').value = row.item_key; $('nTitle').value = row.title; $('nBody').value = row.body || ''
        })
        box.querySelectorAll('button[data-status]').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/content/${b.dataset.id}/status`, { status: b.dataset.status }); toast('公告状态已更新'); render() } catch (e) { toast(e.message) }
        })
        $('saveNotice').onclick = async () => {
          try {
            await api('POST', '/api/content/notice', { key: $('nKey').value.trim(), title: $('nTitle').value.trim() || '公告与动态', body: $('nBody').value.trim() })
            toast('公告已保存'); render()
          } catch (e) { toast(e.message) }
        }
      }
      if (page === 'reviews') {
        const d = await api('GET', '/api/admin/reviews?status=ALL')
        box.innerHTML = `<div class="panel"><h3>评价审核（${d.list.length}）</h3>
          ${d.list.map(r => `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>${E(r.title)}</b> · ${E(r.code)} · ${E(r.author_name)} · ${AdminUI.statusPill(r.status)}
            <div style="margin-top:6px">${E(r.body)}</div>
            <div style="margin-top:8px"><button data-id="${E(r.id)}" data-status="${r.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED'}">${r.status === 'PUBLISHED' ? '隐藏' : '通过'}</button></div>
          </div>`).join('') || AdminUI.listState('empty', '暂无评价')}</div>`
        box.querySelectorAll('button[data-status]').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/admin/reviews/${b.dataset.id}/status`, { status: b.dataset.status }); toast('已更新'); render() } catch (e) { toast(e.message) }
        })
      }
      if (page === 'aftersales') {
        const d = await api('GET', '/api/aftersales')
        box.innerHTML = `<div class="panel"><h3>售后处理（${d.list.length}）</h3>
          ${d.list.map(a => `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>${E(a.order_no)}</b> · ${AdminUI.statusPill(a.status)}
            <div style="margin-top:6px">${E(a.reason || '客户申请售后')}</div>
            <div style="margin-top:8px"><select data-sel="${E(a.id)}">${['PENDING','PROCESSING','DONE','REJECTED'].map(s => `<option ${a.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><input data-reply="${E(a.id)}" value="${E(a.reply)}" placeholder="回复客户" /><button data-id="${E(a.id)}" data-act="save-after">更新</button></div>
          </div>`).join('') || AdminUI.listState('empty', '暂无售后单')}</div>`
        box.querySelectorAll('[data-act=save-after]').forEach(b => b.onclick = async () => {
          const id = b.dataset.id
          try {
            await api('POST', `/api/aftersales/${id}`, { status: box.querySelector(`[data-sel="${id}"]`).value, reply: box.querySelector(`[data-reply="${id}"]`).value.trim() })
            toast('售后已更新'); render()
          } catch (e) { toast(e.message) }
        })
      }
      if (page === 'coupons') {
        const d = await api('GET', '/api/admin/coupons')
        const expiresLocal = value => {
          if (!value) return ''
          const date = new Date(value)
          return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 16)
        }
        box.innerHTML = `<div class="panel"><h3>优惠券（${d.list.length}）</h3>
          ${d.list.length ? `<table><thead><tr><th>编号</th><th>名称</th><th>门槛</th><th>优惠</th><th>状态</th><th>发放对象</th><th>操作</th></tr></thead><tbody>
          ${d.list.map(c => `<tr><td>${E(c.code)}</td><td>${E(c.name)}</td><td>${E(c.threshold)}</td><td>${E(c.value)}</td><td>${AdminUI.statusPill(c.status)}</td><td>${E(c.account_id)}</td><td><button data-coupon-edit="${E(c.id)}">编辑</button><button data-coupon-id="${E(c.id)}" data-coupon-status="${c.status === 'CANCELED' ? 'UNUSED' : 'CANCELED'}">${c.status === 'CANCELED' ? '恢复' : '作废'}</button></td></tr>`).join('')}
          </tbody></table>` : AdminUI.listState('empty', '暂无优惠券')}</div>
          <div class="panel admin-form"><h3 id="couponFormTitle">${editingCouponId ? '编辑优惠券' : '发放优惠券'}</h3><input id="couponAccount" placeholder="客户编号（ALL=全站）" /><input id="couponCode" placeholder="券码（可选）" /><input id="couponName" placeholder="券名称" /><input id="couponThreshold" type="number" placeholder="使用门槛" /><input id="couponValue" type="number" placeholder="优惠金额" /><input id="couponExpires" type="datetime-local" placeholder="有效期（可选）" /><button id="issueCoupon" class="ui-btn ui-btn--primary">${editingCouponId ? '保存修改' : '发放'}</button><button id="cancelCouponEdit" class="ui-btn ui-btn--ghost" ${editingCouponId ? '' : 'hidden'}>取消编辑</button></div>`
        box.querySelectorAll('[data-coupon-id]').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/admin/coupons/${b.dataset.couponId}/status`, { status: b.dataset.couponStatus }); toast('优惠券状态已更新'); render() } catch (e) { toast(e.message) }
        })
        box.querySelectorAll('[data-coupon-edit]').forEach(b => b.onclick = () => {
          const c = d.list.find(x => String(x.id) === String(b.dataset.couponEdit))
          if (!c) return
          if (c.status === 'USED') return toast('已使用的优惠券不可编辑')
          editingCouponId = c.id
          $('couponAccount').value = c.account_id || 'ALL'
          $('couponCode').value = c.code || ''
          $('couponName').value = c.name || ''
          $('couponThreshold').value = c.threshold
          $('couponValue').value = c.value
          $('couponExpires').value = expiresLocal(c.expires_at)
          $('couponFormTitle').textContent = '编辑优惠券'
          $('issueCoupon').textContent = '保存修改'
          $('cancelCouponEdit').hidden = false
        })
        $('cancelCouponEdit').onclick = () => { editingCouponId = null; render() }
        $('issueCoupon').onclick = async () => {
          try {
            const payload = {
              accountId: $('couponAccount').value.trim() || 'ALL', code: $('couponCode').value.trim(),
              name: $('couponName').value.trim(), threshold: Number($('couponThreshold').value) || 0,
              value: Number($('couponValue').value), expiresAt: $('couponExpires').value
                ? new Date($('couponExpires').value).toISOString() : (editingCouponId ? '' : undefined)
            }
            if (!payload.name || !payload.value) return toast('请填写券名称和优惠金额')
            if (editingCouponId) {
              await api('POST', `/api/admin/coupons/${editingCouponId}`, payload)
              toast('优惠券已更新')
            } else {
              await api('POST', '/api/coupons', payload)
              toast('优惠券已发放')
            }
            editingCouponId = null
            render()
          } catch (e) { toast(e.message) }
        }
      }
      if (page === 'points') {
        const d = await api('GET', '/api/admin/points-rules')
        box.innerHTML = `<div class="panel admin-form"><h3>积分规则</h3>
          <label>每消费多少元得 1 分 <input id="earnDivisor" type="number" value="${d.rules.earnDivisor}" /></label>
          <label>多少积分抵 1 元 <input id="useDivisor" type="number" value="${d.rules.useDivisor}" /></label>
          <label>积分使用步长 <input id="pointStep" type="number" value="${d.rules.step}" /></label>
          <button id="savePointsRules" class="ui-btn ui-btn--primary">保存规则</button>
          <p class="muted">规则保存后立即作用于新订单结算。</p></div>`
        $('savePointsRules').onclick = async () => {
          try {
            await api('POST', '/api/admin/points-rules', {
              earnDivisor: Number($('earnDivisor').value),
              useDivisor: Number($('useDivisor').value),
              step: Number($('pointStep').value)
            })
            toast('积分规则已保存'); render()
          } catch (e) { toast(e.message) }
        }
      }
      if (page === 'orders') {
        const d = await api('GET', '/api/orders' + (orderFilter ? '?status=' + encodeURIComponent(orderFilter) : ''))
        const sorted = d.list.slice().sort((a, b) => {
          if (orderSort === 'amount') return Number(b.total) - Number(a.total)
          if (orderSort === 'status') return String(a.status).localeCompare(String(b.status))
          return String(b.created_at || '').localeCompare(String(a.created_at || ''))
        })
        const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
        if (orderPage > totalPages) orderPage = totalPages
        const visible = sorted.slice((orderPage - 1) * PAGE_SIZE, orderPage * PAGE_SIZE)
        box.innerHTML = `<div class="panel"><h3>订单管理（${d.total}）</h3>
          ${AdminUI.listToolbar([{ key: '', name: '全部' }, { key: '待支付', name: '待支付' }, { key: '待发货', name: '待发货' }, { key: '待收货', name: '待收货' }, { key: '已完成', name: '已完成' }, { key: '售后中', name: '售后中' }], orderFilter, 's', [{ key: 'newest', name: '最新优先' }, { key: 'amount', name: '金额优先' }, { key: 'status', name: '按状态' }], orderSort)}
          ${visible.length ? `<table><thead><tr><th>订单号</th><th>客户</th><th>金额</th><th>状态</th><th>商品</th><th>操作</th></tr></thead>
          <tbody>${visible.map(o => `<tr><td>${E(o.no)}</td><td>${E(o.address.name)}</td><td>¥${E(o.total)}</td><td>${AdminUI.statusPill(o.status)}</td>
            <td>${E(o.items.map(i => i.name + '×' + i.qty).join('、'))}</td>
            <td>${o.status === '待发货' ? `<button data-no="${E(o.no)}" data-act="ship">确认发货</button>` : ''}${o.status === '待收货' ? `<button data-no="${E(o.no)}" data-act="done">确认完成</button>` : ''}${o.paymentId && o.status !== '待支付' ? `<button data-pid="${E(o.paymentId)}" data-act="refund" class="danger">退款</button>` : ''}</td></tr>`).join('')}</tbody></table>` : AdminUI.listState('empty', '暂无订单')}
          ${AdminUI.pager(orderPage, totalPages, 'opage')}</div>`
        box.querySelectorAll('.filters button').forEach(b => b.onclick = () => { orderFilter = b.dataset.s; orderPage = 1; render() })
        const orderSortEl = box.querySelector('[data-sort-key=s]')
        if (orderSortEl) orderSortEl.onchange = () => { orderSort = orderSortEl.value; orderPage = 1; render() }
        box.querySelectorAll('[data-opage]').forEach(b => b.onclick = () => {
          orderPage = b.dataset.opage === 'prev' ? Math.max(1, orderPage - 1) : Math.min(totalPages, orderPage + 1)
          render()
        })
        box.querySelectorAll('td button').forEach(b => b.onclick = async () => {
          try {
            if (b.dataset.act === 'refund') {
              if (!window.confirm(`确认对支付单 ${b.dataset.pid} 发起退款？退款后订单将转入售后中`)) return
              await api('POST', `/api/payments/${b.dataset.pid}/refund`, {})
              toast('已退款，订单转售后中'); render(); return
            }
            const to = b.dataset.act === 'ship' ? '待收货' : '已完成'
            await api('POST', `/api/orders/${b.dataset.no}/advance`, { to })
            toast('状态已更新'); render()
          } catch (e) { toast(e.message) }
        })
      }
      if (page === 'inquiries') {
        const d = await api('GET', '/api/inquiries')
        box.innerHTML = `<div class="panel"><h3>询价与售后（${d.list.length}）</h3>
          ${d.list.length ? d.list.map(i => `<div style="padding:12px 0;border-bottom:1px solid var(--line)">
            <b>${E(i.source)}</b> · ${E(i.customer_id || '访客')} · ${E(i.created_at.slice(0, 16))} · ${AdminUI.statusPill(i.status || 'OPEN')}
            <div style="margin-top:6px">${E(i.text)}</div>
            ${i.reply ? `<div style="margin-top:6px;color:var(--accent)">回复：${E(i.reply)}</div>` : ''}
            <div style="margin-top:8px"><button data-id="${E(i.id)}" data-act="reply">回复</button><button data-id="${E(i.id)}" data-act="close" class="danger">关闭</button></div>
          </div>`).join('') : AdminUI.listState('empty', '暂无询价')}</div>`
        box.querySelectorAll('button').forEach(b => b.onclick = async () => {
          try {
            if (b.dataset.act === 'reply') {
              AdminUI.openDialog({
                title: '回复询价',
                placeholder: '输入回复内容',
                onConfirm(reply) {
                  if (!reply) return
                  api('POST', `/api/inquiries/${b.dataset.id}/reply`, { reply })
                    .then(() => { toast('已回复'); render() })
                    .catch(e => toast(e.message))
                }
              })
              return
            }
            await api('POST', `/api/inquiries/${b.dataset.id}/close`, {})
            toast('已关闭'); render()
          } catch (e) { toast(e.message) }
        })
      }
      if (page === 'chat') {
        const d = await api('GET', '/api/chat/sessions')
        if (!activeSession && d.list.length) activeSession = d.list[0].id
        const detail = activeSession ? await api('GET', `/api/chat/sessions/${activeSession}/messages`) : { list: [] }
        const current = d.list.find(s => s.id === activeSession) || {}
        const closed = current.status === 'CLOSED' || detail.status === 'CLOSED'
        box.innerHTML = `<div class="panel"><h3>客服会话</h3>
          <div class="filters">${d.list.map(s => `<button data-session="${E(s.id)}" class="${activeSession === s.id ? 'on' : ''}">${E(s.customer_name || s.customer_id)} · ${E(s.status)}</button>`).join('') || '<span class="muted">暂无会话</span>'}</div>
          ${activeSession ? `<div style="margin-top:10px;color:var(--muted);font-size:12px">当前会话：${E(current.customer_name || current.customer_id)} · ${closed ? '已关闭' : '进行中'}${detail.rating ? ` · 客户评分 ${E(detail.rating)} 星` : ''}</div>` : ''}
          <div style="margin-top:12px;padding:12px;background:var(--surface);border:1px solid var(--line);border-radius:8px;min-height:180px">
            ${detail.list.length ? detail.list.map(m => `<div style="margin:8px 0;text-align:${m.sender_role === 'merchant' ? 'right' : 'left'}"><span style="display:inline-block;padding:8px 12px;border-radius:12px;background:${m.sender_role === 'merchant' ? 'var(--accent)' : '#EFEAE0'};color:${m.sender_role === 'merchant' ? '#fff' : 'inherit'}">${E(m.content)}</span></div>`).join('') : AdminUI.listState('empty', '暂无消息')}
          </div>
          <div style="margin-top:12px;display:flex;gap:8px"><textarea id="chatReply" placeholder="${closed ? '会话已关闭' : '输入回复内容'}" style="flex:1;min-height:60px" ${activeSession && !closed ? '' : 'disabled'}></textarea><button id="sendReply" ${activeSession && !closed ? '' : 'disabled'}>发送回复</button><button id="closeChat" class="danger" ${activeSession && !closed ? '' : 'disabled'}>关闭会话</button></div>
        </div>`
        box.querySelectorAll('[data-session]').forEach(b => b.onclick = () => { activeSession = +b.dataset.session; render() })
        $('sendReply').onclick = async () => {
          if (!activeSession) return toast('暂无会话')
          const content = $('chatReply').value.trim()
          if (!content) return toast('请输入回复内容')
          try { await api('POST', `/api/chat/sessions/${activeSession}/reply`, { content }); toast('已回复'); render() } catch (e) { toast(e.message) }
        }
        $('closeChat').onclick = async () => {
          if (!activeSession) return toast('暂无会话')
          if (!window.confirm('确认关闭当前客服会话？关闭后商家将无法继续回复')) return
          try { await api('POST', `/api/chat/sessions/${activeSession}/close`, {}); toast('会话已关闭'); render() } catch (e) { toast(e.message) }
        }
      }
      if (page === 'posts') {
        const d = await api('GET', '/api/posts?all=1')
        box.innerHTML = `<div class="panel"><h3>社区话题审核（${d.list.length}）</h3>
          ${d.list.length ? d.list.map(p => `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>${E(p.title)}</b> · ${E(p.author_name)} · ${AdminUI.statusPill(p.status)}
            <div style="margin-top:6px">${E(p.body)}</div>
            <div style="margin-top:8px"><button data-id="${E(p.id)}" data-status="${p.status === 'PUBLISHED' ? 'HIDDEN' : 'PUBLISHED'}">${p.status === 'PUBLISHED' ? '隐藏' : '发布'}</button></div>
          </div>`).join('') : AdminUI.listState('empty', '暂无话题')}</div>`
        box.querySelectorAll('button').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/posts/${b.dataset.id}/status`, { status: b.dataset.status }); toast('已更新'); render() } catch (e) { toast(e.message) }
        })
      }
      if (page === 'contents') {
        const d = await api('GET', `/api/content/${contentKind}?all=1`)
        box.innerHTML = `<div class="panel"><h3>内容管理</h3>
          <div class="filters">${['case','notice','material','banner'].map(k => `<button data-kind="${k}" class="${contentKind === k ? 'on' : ''}">${{ case:'案例', notice:'公告', material:'材质', banner:'轮播' }[k]}</button>`).join('')}</div>
          <div style="margin-top:12px"><input id="ck" placeholder="标识 key" /><input id="ct" placeholder="标题" /><input id="cb" placeholder="内容" /><input id="ci" placeholder="图片路径（可选）" /><input id="cextra" placeholder="扩展 JSON，如 {&quot;place&quot;:&quot;客厅&quot;,&quot;material&quot;:&quot;白橡木&quot;,&quot;product&quot;:&quot;Z101&quot;}" /><button id="saveContent">新增/更新</button></div>
          ${d.list.length ? d.list.map(c => `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>${E(c.title)}</b> · ${E(c.item_key)} · ${AdminUI.statusPill(c.status)}
            <div style="margin-top:6px">${E(c.body)}</div>
            ${c.extra && Object.keys(c.extra).length ? `<div style="margin-top:6px;color:var(--muted);font-size:12px">${E(JSON.stringify(c.extra))}</div>` : ''}
            <div style="margin-top:8px"><button data-key="${E(c.item_key)}" data-act="edit">回填</button><button data-id="${E(c.id)}" data-status="${c.status === 'ACTIVE' ? 'HIDDEN' : 'ACTIVE'}">${c.status === 'ACTIVE' ? '隐藏' : '启用'}</button></div>
          </div>`).join('') : AdminUI.listState('empty', '暂无内容')}</div>`
        box.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { contentKind = b.dataset.kind; render() })
        $('saveContent').onclick = async () => {
          let extra = {}
          const raw = $('cextra').value.trim()
          if (raw) {
            try { extra = JSON.parse(raw) } catch (e) { return toast('扩展 JSON 格式错误') }
          }
          try {
            await api('POST', `/api/content/${contentKind}`, { key: $('ck').value.trim(), title: $('ct').value.trim(), body: $('cb').value.trim(), img: $('ci').value.trim(), extra })
            toast('已保存'); render()
          } catch (e) { toast(e.message) }
        }
        box.querySelectorAll('button[data-key]').forEach(b => b.onclick = () => {
          const row = d.list.find(x => x.item_key === b.dataset.key)
          if (!row) return
          $('ck').value = row.item_key; $('ct').value = row.title; $('cb').value = row.body || ''; $('ci').value = row.img || ''
          $('cextra').value = JSON.stringify(row.extra || {})
        })
        box.querySelectorAll('button[data-status]').forEach(b => b.onclick = async () => {
          try { await api('POST', `/api/content/${b.dataset.id}/status`, { status: b.dataset.status }); toast('已更新'); render() } catch (e) { toast(e.message) }
        })
      }
      if (page === 'messages') {
        const d = await api('GET', '/api/messages')
        box.innerHTML = `<div class="panel"><h3>消息中心（${d.list.length}）</h3>
          ${d.list.length ? `<div class="filters"><button data-act="read-all">全部标为已读</button><button data-act="clear-messages" class="danger">清空消息</button></div>` : ''}
          ${d.list.length ? d.list.map(m => `<div style="padding:12px 0;border-bottom:1px solid var(--line)"><b>${E(m.title)}</b> ${m.read ? '' : '<span class="pill">未读</span>'} <span style="color:var(--muted);font-size:12px">${E(m.time || m.created_at)}</span>
            <div style="margin-top:6px">${E(m.body)}</div>
            ${m.read ? '' : `<div style="margin-top:8px"><button data-id="${E(m.id)}" data-act="read-message">标为已读</button></div>`}</div>`).join('') : AdminUI.listState('empty', '暂无消息')}</div>`
        box.querySelectorAll('[data-act=read-message]').forEach(b => b.onclick = async () => {
          try { await api('POST', '/api/messages/read', { id: b.dataset.id }); toast('已标为已读'); render() } catch (e) { toast(e.message) }
        })
        box.querySelectorAll('[data-act=read-all]').forEach(b => b.onclick = async () => {
          try { await api('POST', '/api/messages/read-all', {}); toast('已全部标为已读'); render() } catch (e) { toast(e.message) }
        })
        box.querySelectorAll('[data-act=clear-messages]').forEach(b => b.onclick = async () => {
          if (!window.confirm('确认清空全部消息？此操作不可恢复')) return
          try { await api('DELETE', '/api/messages'); toast('已清空'); render() } catch (e) { toast(e.message) }
        })
      }
    } catch (e) {
      if (e.code && e.code.startsWith('auth.')) return logout()
      box.innerHTML = AdminUI.listState('error', e.message)
      const retry = box.querySelector('[data-act=retry]')
      if (retry) retry.onclick = render
    }
  }

  async function logout() {
    if (token) { try { await window.LBGateway.logout('merchant') } catch (e) {} }
    token = ''; sessionStorage.removeItem('lb-admin-token')
    $('app').style.display = 'none'; $('login').style.display = 'flex'
  }

  $('loginBtn').onclick = async () => {
    try {
      const d = await api('POST', '/api/auth/merchant', { phone: $('phone').value.trim(), password: $('password').value })
      token = d.token; role = d.role
      sessionStorage.setItem('lb-admin-token', token)
      $('login').style.display = 'none'; $('app').style.display = 'flex'
      $('who').textContent = d.name + ' · ' + d.role
      $('merchantBadge').textContent = d.name + ' · ' + d.role
      render()
    } catch (e) { $('loginErr').textContent = e.message }
  }
  $('logout').onclick = logout

  if (token) {
    Promise.all([api('GET', '/api/dashboard'), api('GET', '/api/me')]).then(([, me]) => {
      $('login').style.display = 'none'; $('app').style.display = 'flex'
      $('who').textContent = me.name + ' · ' + me.role
      $('merchantBadge').textContent = me.name + ' · ' + me.role
      render()
    }).catch(logout)
  }
})()

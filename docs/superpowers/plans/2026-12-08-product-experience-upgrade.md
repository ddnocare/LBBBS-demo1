# 产品化体验升级 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把当前“功能完整但像原型”的三端体验，升级为有明确品牌调性、桌面网页产品感、内容电商决策链路和精细化后台操作的成品体验。

**Architecture:** 保留现有 `server` 服务端和 `shared/contracts.js` 契约不动；网页端新增独立桌面渲染层 `web/desktop.js` + `web/desktop.css`，原手机壳预览通过 `?view=phone` 保留为回归基线；商家后台在现有 `admin.js` 上抽出 `admin/ui.js` 承载弹窗、抽屉、状态标签和筛选组件；小程序端保持页面结构，统一图标、卡片装饰和信息层级。所有业务数据继续通过 `LBGateway` / `utils/api.js` 读写服务端。

**Tech Stack:** Node 原生 HTTP + `node:sqlite`；原生 HTML/CSS/JavaScript；微信小程序原生 WXML/WXSS/JS；Node 内置测试运行器 `node --test`；无 npm 运行时依赖。

**Spec:** `三端系统设计方案.md`

## Global Constraints

- 三端共享同一服务端数据源，客户端本地状态只做缓存，不作为业务真相。
- 服务端权威角色、订单状态机、金额结算、错误码和分页契约保持冻结，不得在本计划中改动 `shared/contracts.js` 的对外字段。
- 沿用现有暖米色 tokens：`--bg: #F5F2EC`、`--surface: #FFFFFF`、`--surface-2: #EFEAE0`、`--ink: #2B2A26`、`--muted: #8D887C`、`--accent: #A6844F`、`--line: #E8E2D6`。
- 不新增 npm 依赖，不引入构建工具或前端框架。
- 不测视觉像素级一致性；用结构测试、类名契约和人工截图验收。
- 小程序 tabBar 已满 5 项，商家入口继续放在“我的”页，不新增 tab。
- 商品删除继续用下架代替物理删除，订单商品快照继续冻结。
- 不做部署、域名、HTTPS、灰度发布。
- 当前目录不是 Git 仓库；每个任务的 commit 步骤仅在已初始化 Git 后执行，否则记录变更文件清单作为检查点。

---

## File Structure

- `web/index.html`：页面入口，按 `?view=phone` 选择手机壳预览或桌面产品页。
- `web/desktop.js`：桌面端路由、状态、渲染和事件绑定。
- `web/desktop.css`：桌面端布局、首页、分类、详情、社区、购物车抽屉样式。
- `web/design.css`：跨页面共享按钮、状态标签、表单、弹窗和图标尺寸。
- `web/design.js`：输出统一 SVG 图标的辅助函数 `LBIcon(name, className)`。
- `web/icons.svg`：SVG symbol 图标精灵。
- `web/style.css`：仅保留手机壳预览样式和全局 tokens，不承载桌面布局。
- `web/app.js`：保持手机壳预览逻辑，不在本计划中重构。
- `web/admin/admin.js`：商家后台页面渲染和业务操作。
- `web/admin/ui.js`：后台通用 UI 组件：状态标签、弹窗确认、抽屉、筛选条。
- `web/admin/admin.css`：后台布局与组件样式。
- `utils/icons.js`：微信小程序图标 data URI 映射。
- `web/tests/ui.test.js`：UI 结构契约测试。

---

## Task 1: 统一设计 tokens、图标系统和 UI 契约测试

**Files:**
- Modify: `web/style.css:1-15`
- Create: `web/design.css`
- Create: `web/design.js`
- Create: `web/icons.svg`
- Modify: `web/index.html:1-28`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes: `web/style.css` 中的现有 CSS 变量。
- Produces:
  - `window.LBIcon(name, className = '') => string`
  - `.ui-btn`, `.ui-btn--primary`, `.ui-btn--ghost`, `.ui-btn--danger`
  - `.ui-pill`, `.ui-pill--success`, `.ui-pill--warning`, `.ui-pill--danger`
  - `icons.svg#i-home|i-search|i-cart|i-heart|i-user|i-service|i-message|i-arrow|i-close`

- [ ] **Step 1: Write the failing UI contract test**

Create `web/tests/ui.test.js`:

```js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const read = p => fs.readFileSync(path.join(root, p), 'utf8')

test('design.css exports shared buttons and status pills', () => {
  const css = read('web/design.css')
  assert.match(css, /\.ui-btn--primary/)
  assert.match(css, /\.ui-btn--ghost/)
  assert.match(css, /\.ui-btn--danger/)
  assert.match(css, /\.ui-pill--success/)
  assert.match(css, /\.ui-pill--warning/)
  assert.match(css, /\.ui-pill--danger/)
})

test('icons.svg contains the core icon set', () => {
  const svg = read('web/icons.svg')
  for (const name of ['home', 'search', 'cart', 'heart', 'user', 'service', 'message', 'arrow', 'close']) {
    assert.ok(svg.includes(`id="i-${name}"`), `missing icon ${name}`)
  }
})

test('index.html loads design.css and design.js', () => {
  const html = read('web/index.html')
  assert.match(html, /design\.css/)
  assert.match(html, /design\.js/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because `web/design.css`, `web/icons.svg`, `web/design.js` and `web/tests/ui.test.js` do not exist yet.

- [ ] **Step 3: Add design tokens and shared component CSS**

Modify `web/style.css` token block to add spacing and radius tokens:

```css
:root {
  --bg: #F5F2EC;
  --surface: #FFFFFF;
  --surface-2: #EFEAE0;
  --ink: #2B2A26;
  --muted: #8D887C;
  --accent: #A6844F;
  --accent-dark: #7C6238;
  --line: #E8E2D6;
  --shadow: 0 6px 18px rgba(70, 58, 38, .06);
  --radius: 14px;
  --radius-lg: 24px;
  --space-1: 8px;
  --space-2: 12px;
  --space-3: 18px;
  --space-4: 28px;
  --space-5: 48px;
}
```

Create `web/design.css`:

```css
.ui-btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:40px; padding:0 18px; border-radius:999px; border:1px solid transparent; font-size:14px; cursor:pointer; }
.ui-btn--primary { background:var(--accent); color:#fff; }
.ui-btn--primary:hover { background:var(--accent-dark); }
.ui-btn--ghost { background:var(--surface); color:var(--ink); border-color:var(--line); }
.ui-btn--ghost:hover { border-color:var(--accent); color:var(--accent-dark); }
.ui-btn--danger { background:#B25C4A; color:#fff; }
.ui-pill { display:inline-flex; align-items:center; padding:2px 10px; border-radius:999px; font-size:12px; background:var(--surface-2); color:var(--muted); }
.ui-pill--success { background:#E7F1E8; color:#3F7A4D; }
.ui-pill--warning { background:#F6EEDC; color:#9A6B20; }
.ui-pill--danger { background:#F6E3DF; color:#B25C4A; }
.ui-icon { width:20px; height:20px; display:inline-block; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
```

- [ ] **Step 4: Create SVG icon sprite**

Create `web/icons.svg` with one symbol per core icon:

```svg
<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
  <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></symbol>
  <symbol id="i-cart" viewBox="0 0 24 24"><path d="M3 5h2l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/></symbol>
  <symbol id="i-heart" viewBox="0 0 24 24"><path d="M12 20s-8-5-8-11a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11z"/></symbol>
  <symbol id="i-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-8 8-8s8 3 8 8"/></symbol>
  <symbol id="i-service" viewBox="0 0 24 24"><path d="M4 13v-2a8 8 0 0116 0v2"/><rect x="3" y="12" width="4" height="7" rx="2"/><rect x="17" y="12" width="4" height="7" rx="2"/></symbol>
  <symbol id="i-message" viewBox="0 0 24 24"><path d="M4 4h16v12H8l-4 4z"/></symbol>
  <symbol id="i-arrow" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></symbol>
</svg>
```

- [ ] **Step 5: Create icon helper**

Create `web/design.js`:

```js
(function () {
  function LBIcon(name, className) {
    return `<svg class="ui-icon ${className || ''}" aria-hidden="true"><use href="icons.svg#i-${name}"></use></svg>`
  }
  window.LBIcon = LBIcon
})()
```

- [ ] **Step 6: Load shared design files**

In `web/index.html`, add before existing `style.css`:

```html
<link rel="stylesheet" href="design.css" />
```

Add before `gateway.js`:

```html
<script src="design.js"></script>
```

- [ ] **Step 7: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 3 tests.

- [ ] **Step 8: Checkpoint**

Verify: `node --test web/tests/ui.test.js`

If Git is initialized:

```bash
git add web/style.css web/design.css web/design.js web/icons.svg web/index.html web/tests/ui.test.js
git commit -m "feat: add shared design tokens and icon system"
```

---

## Task 2: 桌面网页外壳、首页与分类页

**Files:**
- Modify: `web/index.html:1-40`
- Create: `web/desktop.js`
- Create: `web/desktop.css`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes:
  - `window.LBGateway.bootstrap()`, `LBGateway.products(filter)`, `LBGateway.search(q)`
  - `window.LBIcon(name, className)`
  - `LBData.PRODUCTS`, `LBData.CASES`, `LBData.POSTS`
- Produces:
  - `window.Desktop.bootstrap() => Promise<object>`
  - `window.Desktop.go(page, params) => void`
  - `window.Desktop.views.home() => string`
  - `window.Desktop.views.category() => string`

- [ ] **Step 1: Write the failing desktop shell test**

Append to `web/tests/ui.test.js`:

```js
test('index.html keeps phone preview behind ?view=phone', () => {
  const html = read('web/index.html')
  assert.match(html, /get\('view'\).*'phone'/)
  assert.match(html, /desktop\.js/)
  assert.match(html, /desktop\.css/)
})

test('desktop.js defines home and category views', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.home\s*=/)
  assert.match(js, /views\.category\s*=/)
  assert.match(js, /views\.cases\s*=/)
  assert.match(js, /window\.Desktop/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because `desktop.js` / `desktop.css` and the `view=phone` loader are not present.

- [ ] **Step 3: Replace static script tags with mode loader**

Replace the script section of `web/index.html` with:

```html
<link rel="stylesheet" href="design.css" />
<link rel="stylesheet" href="style.css" />
<link rel="stylesheet" href="desktop.css" />
<script>window.LB_API_BASE = window.LB_API_BASE || location.origin;</script>
<script src="data.js"></script>
<script src="store.js"></script>
<script src="services.js"></script>
<script src="gateway.js"></script>
<script src="design.js"></script>
<script>
(async function () {
  const phone = new URLSearchParams(location.search).get('view') === 'phone'
  const entry = phone ? 'app.js' : 'desktop.js'
  await new Promise(function (resolve, reject) {
    const s = document.createElement('script')
    s.src = entry
    s.onload = resolve
    s.onerror = reject
    document.body.appendChild(s)
  })
})()
</script>
```

- [ ] **Step 4: Create desktop renderer skeleton**

Create `web/desktop.js`:

```js
(function () {
  const root = document.getElementById('desktop-app')
  const state = { page: 'home', products: [], cases: [], posts: [], notices: [], wallet: null }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const icon = name => window.LBIcon ? window.LBIcon(name) : ''

  function header() {
    return `<header class="site-header">
      <div class="brand" data-page="home">萝卜BBS</div>
      <nav>
        <button data-page="home">首页</button>
        <button data-page="category">家具</button>
        <button data-page="community">社区</button>
      </nav>
      <div class="header-actions"></div>
    </header>`
  }

  const views = {}

  views.home = function () {
    const hot = state.products.slice(0, 8)
    return `<section class="scene-hero">
      <div><span class="eyebrow">SOLID WOOD LIVING</span>
      <h1>把木头的温度<br/>带回日常</h1>
      <p>原木家具、真实案例与生活方式内容，在这里一起被认真记录。</p>
      <button class="ui-btn ui-btn--primary" data-page="category">开始逛家具 ${icon('arrow')}</button></div>
      <img src="../assets/banner.jpg" alt="原木家具场景" />
    </section>
    <section class="desktop-section">
      <div class="section-title"><h2>本周精选</h2><button data-page="category">查看全部 ${icon('arrow')}</button></div>
      <div class="desktop-product-grid">${hot.map(productCard).join('')}</div>
    </section>
    <section class="desktop-section editorial">
      <div><span class="eyebrow">CASES</span><h2>真实空间里的家具</h2><p>从餐桌到书房，看它们如何进入生活。</p><button class="ui-btn ui-btn--ghost" data-page="cases">看全部案例</button></div>
      <img src="../assets/case1.jpg" alt="案例场景" />
    </section>`
  }

  views.category = function () {
    return `<section class="desktop-section">
      <div class="section-title"><h2>家具图册</h2><span>${state.products.length} 件</span></div>
      <div class="desktop-product-grid">${state.products.map(productCard).join('')}</div>
    </section>`
  }

  views.cases = function () {
    return `<section class="desktop-section">
      <div class="section-title"><h2>真实案例</h2><span>${state.cases.length} 个</span></div>
      <div class="desktop-product-grid">${state.cases.map(c => `<article class="desktop-product">
        <img src="../${esc(c.img)}" alt="${esc(c.title)}" />
        <div class="desktop-product-info"><b>${esc(c.title)}</b><span>${esc(c.place || '')}</span><strong>${esc(c.material || '')}</strong></div>
      </article>`).join('')}</div>
    </section>`
  }

  function productCard(p) {
    return `<article class="desktop-product" data-page="detail" data-code="${esc(p.code)}">
      <img src="../${esc(p.img)}" alt="${esc(p.name)}" />
      <div class="desktop-product-info"><b>${esc(p.code)}${esc(p.name)}</b><span>${esc(p.material)} · ${esc(p.size)}</span><strong>¥ ${p.price}</strong></div>
    </article>`
  }

  function render() {
    root.innerHTML = header() + `<main class="site-main">${(views[state.page] || views.home)()}</main>`
  }

  function go(page, params) {
    state.page = page
    state.params = params || {}
    render()
  }

  function bind() {
    document.addEventListener('click', function (e) {
      const el = e.target.closest('[data-page]')
      if (!el) return
      go(el.dataset.page, { code: el.dataset.code })
    })
  }

  async function bootstrap() {
    try {
      const snap = await window.LBGateway.bootstrap()
      state.products = snap.products || []
      state.cases = snap.cases || []
      state.posts = snap.posts || []
      state.notices = snap.notices || []
      state.wallet = snap.wallet || null
    } catch (e) {
      state.products = Object.values(LBData.PRODUCTS).flat()
      state.cases = LBData.CASES
      state.posts = LBData.POSTS
    }
    bind()
    render()
    return state
  }

  window.Desktop = { state, views, go, render, bootstrap }
  bootstrap()
})()
```

- [ ] **Step 5: Add desktop layout CSS**

Create `web/desktop.css`:

```css
#desktop-app { min-height:100vh; background:var(--bg); }
.site-header { height:72px; display:flex; align-items:center; gap:32px; padding:0 48px; background:rgba(255,255,255,.92); border-bottom:1px solid var(--line); position:sticky; top:0; z-index:20; backdrop-filter:blur(10px); }
.site-header .brand { font-size:20px; font-weight:600; letter-spacing:2px; cursor:pointer; }
.site-header nav { display:flex; gap:24px; flex:1; }
.site-header nav button { border:0; background:none; color:var(--muted); font-size:14px; cursor:pointer; }
.site-header nav button:hover { color:var(--accent-dark); }
.header-actions { display:flex; gap:10px; align-items:center; }
.site-main { max-width:1280px; margin:0 auto; padding:48px 32px 80px; }
.scene-hero { min-height:460px; display:grid; grid-template-columns:1fr 1.05fr; gap:48px; align-items:center; }
.scene-hero h1 { font-size:52px; line-height:1.25; letter-spacing:2px; margin:12px 0 18px; }
.scene-hero p { color:var(--muted); line-height:1.9; margin-bottom:28px; max-width:440px; }
.scene-hero img { width:100%; height:420px; object-fit:cover; border-radius:var(--radius-lg); box-shadow:var(--shadow); }
.eyebrow { font-size:12px; letter-spacing:3px; color:var(--accent); }
.desktop-section { margin-top:64px; }
.section-title { display:flex; align-items:center; justify-content:space-between; margin-bottom:22px; }
.section-title h2 { font-size:26px; font-weight:600; }
.section-title button { border:0; background:none; color:var(--accent-dark); cursor:pointer; }
.desktop-product-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:20px; }
.desktop-product { background:var(--surface); border:1px solid var(--line); border-radius:var(--radius); overflow:hidden; cursor:pointer; }
.desktop-product img { width:100%; height:230px; object-fit:cover; background:#FBFAF7; }
.desktop-product-info { padding:16px; display:flex; flex-direction:column; gap:6px; }
.desktop-product-info b { font-size:15px; }
.desktop-product-info span { font-size:12px; color:var(--muted); }
.desktop-product-info strong { color:var(--accent); font-size:17px; margin-top:4px; }
.editorial { display:grid; grid-template-columns:1fr 1.2fr; gap:48px; align-items:center; background:var(--surface); border:1px solid var(--line); border-radius:var(--radius-lg); padding:48px; }
.editorial h2 { font-size:34px; margin:12px 0 18px; }
.editorial p { color:var(--muted); line-height:1.9; margin-bottom:24px; }
.editorial img { width:100%; height:320px; object-fit:cover; border-radius:var(--radius); }
@media (max-width: 960px) { .desktop-product-grid { grid-template-columns:repeat(2,1fr); } .scene-hero,.editorial { grid-template-columns:1fr; } }
```

- [ ] **Step 6: Add desktop app root**

In `web/index.html`, add before scripts:

```html
<div id="desktop-app"></div>
```

Keep the existing `.stage` markup, but add `style="display:none"` when not in phone mode is handled by app.js only in `?view=phone`; desktop mode never loads `app.js`, so `.stage` must be removed from default HTML and restored by phone mode loader. Replace the `.stage` block with the single root above. Phone mode compatibility is preserved by `?view=phone` loading `app.js`, which will render into `#screen`; add those elements back in the loader when phone mode is active.

- [ ] **Step 7: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 5 tests.

- [ ] **Step 8: Checkpoint**

Verify in browser: `http://127.0.0.1:9124/web/index.html` shows desktop layout; `http://127.0.0.1:9124/web/index.html?view=phone` still shows the old phone shell.

If Git is initialized:

```bash
git add web/index.html web/desktop.js web/desktop.css web/tests/ui.test.js
git commit -m "feat: add desktop web shell and catalog"
```

---

## Task 3: 桌面商品详情页与购物车抽屉

**Files:**
- Modify: `web/desktop.js`
- Modify: `web/desktop.css`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes:
  - `Desktop.go('detail', { code })`
  - `LBGateway.addCart(code, qty, color)`, `LBGateway.cart()`
- Produces:
  - `Desktop.views.detail() => string`
  - `Desktop.openCartDrawer() => Promise<void>`
  - `Desktop.addToCart(code) => Promise<void>`

- [ ] **Step 1: Write the failing detail contract test**

Append to `web/tests/ui.test.js`:

```js
test('desktop detail renders decision modules', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.detail\s*=/)
  assert.match(js, /尺寸示意/)
  assert.match(js, /材质工艺/)
  assert.match(js, /配送与安装/)
  assert.match(js, /openCartDrawer/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because `views.detail` and `openCartDrawer` are absent.

- [ ] **Step 3: Implement desktop detail view**

Add to `web/desktop.js` before `function render()`:

```js
views.detail = function () {
  const code = state.params && state.params.code
  const p = state.products.find(x => x.code === code) || Object.values(LBData.PRODUCTS).flat().find(x => x.code === code)
  if (!p) return views.category()
  return `<section class="detail-layout">
    <div class="detail-gallery">
      <img src="../${esc(p.img)}" alt="${esc(p.name)}" />
      <img src="../assets/case1.jpg" alt="场景图" />
      <img src="../assets/material.jpg" alt="材质细节" />
    </div>
    <div class="detail-panel">
      <span class="eyebrow">${esc(p.tag)}</span>
      <h1>${esc(p.code)}${esc(p.name)}</h1>
      <p class="detail-price">¥ ${p.price}</p>
      <p class="detail-meta">${esc(p.material)} · ${esc(p.size)} · 评分 ${esc(p.rating)} · 已售 ${esc(p.sales)}</p>
      <div class="color-row"><span>颜色</span><button class="ui-btn ui-btn--ghost" data-act="color">${esc(p.color)}</button></div>
      <div class="detail-actions">
        <button class="ui-btn ui-btn--primary" data-act="add-cart" data-code="${esc(p.code)}">加入购物车</button>
        <button class="ui-btn ui-btn--ghost" data-act="inquiry">预约量尺 / 询价</button>
      </div>
      <div class="detail-modules">
        <article><h3>尺寸示意</h3><p>${esc(p.size)}。建议预留桌边 75cm 通行距离，搭配椅背高度 80-90cm。</p></article>
        <article><h3>材质工艺</h3><p>${esc(p.material)}，实木榫卯结构，手工打磨，木蜡油 / 哑光清漆可选。</p></article>
        <article><h3>配送与安装</h3><p>现货 3 天内发出，定制款 15-20 个工作日；同城免费上门安装。</p></article>
      </div>
    </div>
  </section>`
}
```

- [ ] **Step 4: Implement cart drawer and add-to-cart**

Add to `web/desktop.js`:

```js
async function openCartDrawer() {
  const list = await window.LBGateway.cart()
  const rows = (list || []).map(i => `<div class="drawer-row"><b>${esc(i.code)}</b><span>× ${i.qty}</span><strong>¥ ${i.price * i.qty}</strong></div>`).join('')
  const drawer = document.createElement('div')
  drawer.className = 'desktop-drawer'
  drawer.innerHTML = `<div class="drawer-mask" data-act="close-drawer"></div>
    <aside class="drawer-panel">
      <div class="drawer-head"><h3>购物车</h3><button class="ui-btn ui-btn--ghost" data-act="close-drawer">${icon('close')}</button></div>
      ${rows || '<p class="muted">购物车还是空的</p>'}
      <button class="ui-btn ui-btn--primary" data-act="close-drawer">继续挑选</button>
    </aside>`
  document.body.appendChild(drawer)
}

async function addToCart(code) {
  await window.LBGateway.addCart(code, 1, '原木色')
  await openCartDrawer()
}
```

Add the cart button to the header in Task 2's `header()` function:

```js
<div class="header-actions">
  <button class="ui-btn ui-btn--primary" data-act="open-cart">${icon('cart')} 购物车</button>
</div>
```

Update `bind()` click handler to include actions:

```js
document.addEventListener('click', function (e) {
  const pageEl = e.target.closest('[data-page]')
  if (pageEl) return go(pageEl.dataset.page, { code: pageEl.dataset.code })
  const actEl = e.target.closest('[data-act]')
  if (!actEl) return
  if (actEl.dataset.act === 'add-cart') addToCart(actEl.dataset.code)
  if (actEl.dataset.act === 'open-cart') openCartDrawer()
  if (actEl.dataset.act === 'close-drawer') {
    const d = document.querySelector('.desktop-drawer')
    if (d) d.remove()
  }
})
```

Update the exported object:

```js
window.Desktop = { state, views, go, render, bootstrap, openCartDrawer, addToCart }
```

- [ ] **Step 5: Add detail and drawer CSS**

Append to `web/desktop.css`:

```css
.detail-layout { display:grid; grid-template-columns:1.1fr .9fr; gap:56px; }
.detail-gallery { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
.detail-gallery img:first-child { grid-column:1/-1; height:520px; object-fit:cover; border-radius:var(--radius-lg); }
.detail-gallery img { width:100%; height:240px; object-fit:cover; border-radius:var(--radius); background:#FBFAF7; }
.detail-panel h1 { font-size:32px; margin:12px 0; }
.detail-price { font-size:30px; color:var(--accent); font-weight:600; margin:18px 0; }
.detail-meta { color:var(--muted); line-height:1.8; }
.detail-actions { display:flex; gap:12px; margin:24px 0 32px; }
.detail-modules article { border-top:1px solid var(--line); padding:18px 0; }
.detail-modules h3 { font-size:16px; margin-bottom:8px; }
.detail-modules p { color:var(--muted); line-height:1.8; font-size:14px; }
.desktop-drawer { position:fixed; inset:0; z-index:80; }
.drawer-mask { position:absolute; inset:0; background:rgba(30,29,26,.45); }
.drawer-panel { position:absolute; right:0; top:0; bottom:0; width:420px; background:var(--surface); padding:28px; box-shadow:-10px 0 40px rgba(0,0,0,.12); display:flex; flex-direction:column; gap:14px; }
.drawer-head { display:flex; align-items:center; justify-content:space-between; }
.drawer-row { display:flex; justify-content:space-between; padding:14px 0; border-bottom:1px solid var(--line); }
@media (max-width: 960px) { .detail-layout { grid-template-columns:1fr; } }
```

- [ ] **Step 6: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 6 tests.

- [ ] **Step 7: Checkpoint**

Manually open a product from desktop catalog, verify the detail modules and cart drawer appear.

If Git is initialized:

```bash
git add web/desktop.js web/desktop.css web/tests/ui.test.js
git commit -m "feat: add desktop product detail and cart drawer"
```

---

## Task 4: 桌面社区内容流与话题详情

**Files:**
- Modify: `web/desktop.js`
- Modify: `web/desktop.css`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes:
  - `Desktop.state.posts` from `LBGateway.bootstrap()`
- Produces:
  - `Desktop.views.community() => string`
  - `Desktop.views.post() => string`

- [ ] **Step 1: Write the failing community contract test**

Append to `web/tests/ui.test.js`:

```js
test('desktop community uses feed cards', () => {
  const js = read('web/desktop.js')
  assert.match(js, /views\.community\s*=/)
  assert.match(js, /views\.post\s*=/)
  assert.match(js, /feed-grid/)
  assert.match(js, /post-hero/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because community views are absent.

- [ ] **Step 3: Implement community feed and detail views**

Add to `web/desktop.js`:

```js
views.community = function () {
  return `<section class="desktop-section">
    <div class="section-title"><h2>萝卜社区</h2><span>真实入住经验与选购讨论</span></div>
    <div class="feed-grid">${state.posts.map(function (p) {
      return `<article class="feed-card" data-page="post" data-id="${p.id}">
        <img src="../assets/case${(p.id % 6) + 1}.jpg" alt="${esc(p.title)}" />
        <div class="feed-body"><span class="ui-pill">${esc(p.cat)}</span><h3>${esc(p.title)}</h3><p>${esc(p.body.slice(0, 50))}…</p>
        <div class="feed-meta">${esc(p.author || p.author_name)} · ${p.likes || 0} 赞 · ${p.comment_count || 0} 回复</div></div>
      </article>`
    }).join('')}</div>
  </section>`
}

views.post = function () {
  const id = state.params && state.params.id
  const p = state.posts.find(x => String(x.id) === String(id)) || {}
  return `<section class="post-hero">
    <img src="../assets/case${((Number(id) || 1) % 6) + 1}.jpg" alt="话题封面" />
    <div><span class="ui-pill">${esc(p.cat || '选购经验')}</span><h1>${esc(p.title || '')}</h1>
    <p>${esc(p.author || p.author_name || '')} · ${p.likes || 0} 赞</p></div>
  </section>
  <section class="desktop-section post-body"><p>${esc(p.body || '')}</p>
    <div class="detail-actions"><button class="ui-btn ui-btn--ghost">点赞 ${p.likes || 0}</button><button class="ui-btn ui-btn--primary">写回复</button></div>
  </section>`
}
```

- [ ] **Step 4: Add feed CSS**

Append to `web/desktop.css`:

```css
.feed-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:24px; }
.feed-card { background:var(--surface); border:1px solid var(--line); border-radius:var(--radius); overflow:hidden; cursor:pointer; }
.feed-card img { width:100%; height:220px; object-fit:cover; }
.feed-body { padding:20px; }
.feed-body h3 { font-size:18px; margin:12px 0 8px; }
.feed-body p { color:var(--muted); font-size:14px; line-height:1.7; }
.feed-meta { color:var(--muted); font-size:12px; margin-top:14px; }
.post-hero { display:grid; grid-template-columns:1.2fr 1fr; gap:40px; align-items:center; }
.post-hero img { width:100%; height:420px; object-fit:cover; border-radius:var(--radius-lg); }
.post-hero h1 { font-size:36px; margin:16px 0; line-height:1.3; }
.post-body { max-width:760px; margin-left:auto; margin-right:auto; font-size:16px; line-height:2; color:var(--ink); }
@media (max-width: 960px) { .feed-grid { grid-template-columns:1fr; } .post-hero { grid-template-columns:1fr; } }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 7 tests.

- [ ] **Step 6: Checkpoint**

Open community from desktop navigation, verify the feed cards and post detail images render without broken assets.

If Git is initialized:

```bash
git add web/desktop.js web/desktop.css web/tests/ui.test.js
git commit -m "feat: add desktop community feed"
```

---

## Task 5: 商家后台交互精细化

**Files:**
- Create: `web/admin/ui.js`
- Modify: `web/admin/admin.js`
- Modify: `web/admin/admin.css`
- Modify: `web/admin/index.html`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes:
  - existing `api(method, path, body)` in `admin.js`
  - existing routes `/api/inquiries/:id/reply`, `/api/posts/:id/status`, `/api/content/:id/status`
- Produces:
  - `window.AdminUI.statusPill(status) => string`
  - `window.AdminUI.openDialog(options) => void`
  - `window.AdminUI.openDrawer(html) => HTMLElement`
  - `window.AdminUI.filterBar(items, active, dataKey) => string`

- [ ] **Step 1: Write the failing admin UI test**

Append to `web/tests/ui.test.js`:

```js
test('admin ui exposes dialog, drawer and status pill helpers', () => {
  const js = read('web/admin/ui.js')
  assert.match(js, /statusPill/)
  assert.match(js, /openDialog/)
  assert.match(js, /openDrawer/)
  assert.match(js, /filterBar/)
})

test('admin.js does not use window.prompt', () => {
  const js = read('web/admin/admin.js')
  assert.doesNotMatch(js, /window\.prompt/)
})

test('products support batch update', () => {
  const js = read('web/admin/admin.js')
  assert.match(js, /data-act="batch/)
  assert.match(js, /products\/.*\/update/)
})

test('destructive clear actions require confirmation', () => {
  const web = read('web/app.js')
  const mini = read('pages/mine/mine.js')
  assert.match(web, /confirm\(/)
  assert.match(mini, /wx\.showModal/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because `web/admin/ui.js` does not exist and `admin.js` still contains `window.prompt`.

- [ ] **Step 3: Create admin UI helpers**

Create `web/admin/ui.js`:

```js
(function () {
  function statusPill(status) {
    const map = {
      PUBLISHED: ['ui-pill--success', '已发布'],
      HIDDEN: ['ui-pill--danger', '已隐藏'],
      ACTIVE: ['ui-pill--success', '启用'],
      REPLIED: ['ui-pill--success', '已回复'],
      CLOSED: ['ui-pill--warning', '已关闭'],
      OPEN: ['ui-pill--warning', '待处理']
    }
    const item = map[status] || ['ui-pill', status]
    return `<span class="ui-pill ${item[0]}">${item[1]}</span>`
  }

  function openDialog(options) {
    const wrap = document.createElement('div')
    wrap.className = 'admin-dialog'
    wrap.innerHTML = `<div class="admin-dialog-mask"></div>
      <div class="admin-dialog-card">
        <h3>${options.title}</h3>
        <textarea id="adminDialogInput" placeholder="${options.placeholder || ''}">${options.value || ''}</textarea>
        <div><button class="ui-btn ui-btn--ghost" data-act="cancel">取消</button><button class="ui-btn ui-btn--primary" data-act="ok">确认</button></div>
      </div>`
    document.body.appendChild(wrap)
    wrap.querySelector('[data-act=cancel]').onclick = () => wrap.remove()
    wrap.querySelector('[data-act=ok]').onclick = () => {
      const value = wrap.querySelector('#adminDialogInput').value.trim()
      wrap.remove()
      options.onConfirm(value)
    }
  }

  function openDrawer(html) {
    const wrap = document.createElement('div')
    wrap.className = 'admin-drawer'
    wrap.innerHTML = `<div class="admin-drawer-mask" data-act="close"></div><aside class="admin-drawer-panel">${html}</aside>`
    wrap.querySelector('[data-act=close]').onclick = () => wrap.remove()
    document.body.appendChild(wrap)
    return wrap
  }

  function filterBar(items, active, dataKey) {
    return `<div class="filters">${items.map(i => `<button data-${dataKey}="${i.key}" class="${active === i.key ? 'on' : ''}">${i.name}</button>`).join('')}</div>`
  }

  window.AdminUI = { statusPill, openDialog, openDrawer, filterBar }
})()
```

- [ ] **Step 4: Load AdminUI and replace prompt**

In `web/admin/index.html`, add before `admin.js`:

```html
<link rel="stylesheet" href="../design.css" />
<script src="../design.js"></script>
<script src="ui.js"></script>
```

In `web/admin/admin.js`, replace the inquiry reply handler:

```js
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
```

- [ ] **Step 5: Use status pills in orders, posts and content**

In `web/admin/admin.js`, replace raw status text with:

```js
${AdminUI.statusPill(i.status)}
```

in inquiry rows, post rows and content rows.

- [ ] **Step 6: Add batch product actions**

In the product table of `web/admin/admin.js`, add a checkbox in each row:

```js
<td><input type="checkbox" data-product-check value="${p.code}" /></td>
```

Add a batch bar above the table:

```js
<div class="filters">
  <button data-act="batch-on" class="ui-btn ui-btn--ghost">批量上架</button>
  <button data-act="batch-off" class="ui-btn ui-btn--danger">批量下架</button>
</div>
```

Add the handler:

```js
async function batchProducts(active) {
  const codes = Array.from(document.querySelectorAll('[data-product-check]:checked')).map(x => x.value)
  if (!codes.length) return toast('请先选择商品')
  for (const code of codes) {
    await api('POST', `/api/products/${code}/update`, { active })
  }
  toast(active ? '已批量上架' : '已批量下架')
  render()
}

box.querySelectorAll('[data-act=batch-on]').forEach(b => b.onclick = () => batchProducts(true))
box.querySelectorAll('[data-act=batch-off]').forEach(b => b.onclick = () => batchProducts(false))
```

- [ ] **Step 7: Add confirmation to destructive clear actions**

In `web/app.js`, at the start of `case 'clearData':`, add:

```js
if (!window.confirm('确认清空当前客户的购物车、收藏、地址、消息等数据？')) break
```

In `pages/mine/mine.js`, replace the `clear` branch with:

```js
if (key === 'clear') {
  wx.showModal({
    title: '清空数据',
    content: '将清空当前客户的购物车、收藏、足迹、搜索历史与询价记录，确认继续？',
    confirmText: '清空',
    confirmColor: '#B25C4A',
    success(r) {
      if (!r.confirm) return
      api.clearPersonalData().catch(() => {}).then(() => {
        const g = app.globalData
        g.cart = {}; g.favorites = []; g.inquiries = []; g.inquiryRows = []
        g.footprints = []; g.searchHistory = []; g.service = []; g.serviceRating = 0
        app.save()
        this.setData({ inquiries: [], points: g.points, couponsCount: (g.coupons || []).length })
        wx.showToast({ title: '已清空' })
      })
    }.bind(this)
  })
}
```

- [ ] **Step 8: Add admin dialog/drawer CSS**

Append to `web/admin/admin.css`:

```css
.admin-dialog,.admin-drawer { position:fixed; inset:0; z-index:90; }
.admin-dialog-mask,.admin-drawer-mask { position:absolute; inset:0; background:rgba(30,29,26,.45); }
.admin-dialog-card { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:420px; background:var(--surface); border-radius:var(--radius-lg); padding:28px; box-shadow:var(--shadow); }
.admin-dialog-card h3 { font-size:18px; margin-bottom:16px; }
.admin-dialog-card textarea { width:100%; min-height:100px; border:1px solid var(--line); border-radius:10px; padding:12px; margin-bottom:16px; }
.admin-dialog-card > div { display:flex; justify-content:flex-end; gap:10px; }
.admin-drawer-panel { position:absolute; right:0; top:0; bottom:0; width:480px; background:var(--surface); padding:28px; box-shadow:-10px 0 40px rgba(0,0,0,.12); overflow:auto; }
```

- [ ] **Step 9: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 11 tests.

- [ ] **Step 10: Checkpoint**

Manually reply to an inquiry in the admin and verify an in-page dialog appears instead of the browser prompt. Select two products and batch-off, then batch-on, and verify their visible state changes.

If Git is initialized:

```bash
git add web/admin/ui.js web/admin/admin.js web/admin/admin.css web/admin/index.html web/app.js pages/mine/mine.js web/tests/ui.test.js
git commit -m "feat: refine merchant admin interactions"
```

---

## Task 6: 小程序视觉对齐与图标统一

**Files:**
- Create: `utils/icons.js`
- Modify: `app.wxss`
- Modify: `pages/index/index.wxss`
- Modify: `pages/detail/detail.wxss`
- Modify: `pages/community/community.wxss`
- Modify: `pages/index/index.js`
- Modify: `pages/detail/detail.js`
- Test: `web/tests/ui.test.js`

**Interfaces:**
- Consumes: existing WXML data bindings in `pages/index/index.wxml`, `pages/detail/detail.wxml`, `pages/community/community.wxml`.
- Produces:
  - `module.exports.cart`, `.heart`, `.search`, `.service`, `.message`, `.home`, `.user`
  - each value is a string beginning with `data:image/svg+xml,`, usable as `<image src="{{icon.cart}}" />`

- [ ] **Step 1: Write the failing mini icon test**

Append to `web/tests/ui.test.js`:

```js
test('mini program icon map exports core icons', () => {
  const js = read('utils/icons.js')
  for (const name of ['cart', 'heart', 'search', 'service', 'message', 'home', 'user']) {
    assert.match(js, new RegExp(`${name}\\s*:`))
  }
  assert.match(js, /data:image\/svg\+xml/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/tests/ui.test.js`

Expected: FAIL because `utils/icons.js` does not exist.

- [ ] **Step 3: Create mini icon data URI map**

Create `utils/icons.js`:

```js
const svg = body => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8D887C" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`)

module.exports = {
  cart: svg('<path d="M3 5h2l3 12h11l3-9H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>'),
  heart: svg('<path d="M12 20s-8-5-8-11a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11z"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  service: svg('<path d="M4 13v-2a8 8 0 0116 0v2"/><rect x="3" y="12" width="4" height="7" rx="2"/><rect x="17" y="12" width="4" height="7" rx="2"/>'),
  message: svg('<path d="M4 4h16v12H8l-4 4z"/>'),
  home: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 4-8 8-8s8 3 8 8"/>')
}
```

- [ ] **Step 4: Inject icon map into pages**

In `pages/index/index.js`, `pages/detail/detail.js`, and `pages/community/community.js`, add:

```js
const ICONS = require('../../utils/icons.js')
```

and in `data` add:

```js
icons: ICONS,
```

- [ ] **Step 5: Add visual hierarchy styles**

Append to `app.wxss`:

```css
.section-title { font-size:34rpx; font-weight:600; letter-spacing:1rpx; }
.card-soft { background:#fff; border:1rpx solid var(--line); border-radius:24rpx; box-shadow:0 8rpx 24rpx rgba(70,58,38,.05); }
.icon-24 { width:48rpx; height:48rpx; }
.pill { display:inline-flex; align-items:center; padding:6rpx 18rpx; border-radius:999rpx; background:#EFEAE0; color:#7C6238; font-size:22rpx; }
```

Append to `pages/detail/detail.wxss`:

```css
.detail-section-title { font-size:30rpx; font-weight:600; margin:36rpx 0 16rpx; }
.detail-material-card { background:#fff; border:1rpx solid var(--line); border-radius:24rpx; padding:24rpx; margin-bottom:20rpx; }
.detail-size-note { color:#8D887C; font-size:24rpx; line-height:1.8; }
```

Append to `pages/community/community.wxss`:

```css
.feed-card { background:#fff; border:1rpx solid var(--line); border-radius:24rpx; overflow:hidden; margin-bottom:24rpx; }
.feed-cover { width:100%; height:320rpx; display:block; }
.feed-title { font-size:30rpx; font-weight:600; padding:20rpx 20rpx 8rpx; }
.feed-meta { color:#8D887C; font-size:22rpx; padding:0 20rpx 20rpx; }
```

- [ ] **Step 6: Run test to verify it passes**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 12 tests.

- [ ] **Step 7: Checkpoint**

Open the mini program in the WeChat developer tool and verify icons and card hierarchy improved without changing page registration.

If Git is initialized:

```bash
git add utils/icons.js app.wxss pages/index/index.js pages/index/index.wxss pages/detail/detail.js pages/detail/detail.wxss pages/community/community.js pages/community/community.wxss web/tests/ui.test.js
git commit -m "feat: align mini program icons and visual hierarchy"
```

---

## Task 7: 全量回归与演示验收

**Files:**
- Test: `server/tests/*.test.js`
- Test: `web/tests/ui.test.js`
- Manual: `http://127.0.0.1:9124/web/index.html`
- Manual: `http://127.0.0.1:9124/admin/index.html`
- Manual: WeChat DevTools project `D:/fongwell/Qorder/Mini-Program/LBBBS-demo1`

**Interfaces:**
- Consumes: all interfaces produced by Tasks 1–6.
- Produces: verification record in the task log.

- [ ] **Step 1: Run UI structure tests**

Run: `node --test web/tests/ui.test.js`

Expected: PASS with 12 tests.

- [ ] **Step 2: Run server API tests**

Run: `node --test server/tests/api.test.js`

Expected: PASS, including `/admin/index.html` and admin background CSS tests.

- [ ] **Step 3: Run business logic tests**

Run: `node --test server/tests/logic.test.js`

Expected: PASS with all customer, merchant, chat, inquiry, points and content tests.

- [ ] **Step 4: Run payment and contract tests**

Run: `node --test server/tests/payment.test.js && node --test server/tests/contracts.test.js`

Expected: all payment and contract tests pass.

- [ ] **Step 5: Run end-to-end demo chain**

Run: `node server/tests/e2e-demo.js`

Expected output ends with:

```text
=== 全链路通过 ===
```

- [ ] **Step 6: Manual visual acceptance**

Checklist:
- Desktop web default route shows the new desktop layout, not the phone shell.
- `?view=phone` still shows the old phone shell.
- Product detail shows 尺寸示意、材质工艺、配送与安装.
- Cart drawer opens after adding an item.
- Community feed shows image cards.
- Admin reply uses an in-page dialog, not `window.prompt`.
- Admin background is light beige, not black.
- Mini program icons are line icons, not Unicode characters.

- [ ] **Step 7: Checkpoint**

If Git is initialized:

```bash
git add -A
git commit -m "verify: product experience upgrade"
```

If Git is not initialized, write the changed file list and the passing test commands into the session handoff notes.

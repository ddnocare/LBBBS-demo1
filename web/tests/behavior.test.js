const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const { JSDOM } = require('jsdom')

const ROOT = path.join(__dirname, '..', '..')
const desktopSrc = fs.readFileSync(path.join(ROOT, 'web', 'desktop.js'), 'utf8')
const wait = ms => new Promise(r => setTimeout(r, ms))

const product = {
  code: 'T01', name: '测试沙发', price: 100, stock: 5, img: '/assets/x.svg',
  category_code: 'desk', material: '实木', size: '200cm', rating: '4.9', sales: 12,
  tag: '热销', active: true
}

function snapshot() {
  return {
    products: [product], orders: [], messages: [], cart: [], favorites: [], inquiries: [],
    posts: [], cases: [], notices: [], searchHistory: [],
    config: { mallName: '我的家具馆', customerServiceGreeting: '欢迎光临' }
  }
}

function gateway(overrides = {}) {
  const base = {
    bootstrap: async () => snapshot(),
    categories: async () => [],
    content: async () => [],
    afterSales: async () => [],
    reviews: async () => [],
    post: async () => ({}),
    comments: async () => [],
    chatMessages: async () => ({ list: [] }),
    messages: async () => ({ list: [] }),
    orders: async () => ({ list: [] }),
    order: async () => null,
    addresses: async () => [],
    favorites: async () => [],
    cart: async () => [],
    wallet: async () => ({ balance: 0, coupons: [], rules: { step: 100, useDivisor: 10 } }),
    myInquiries: async () => [],
    searchHistory: async () => [],
    profile: async () => ({ name: '测试用户' }),
    addInquiry: async () => ({}),
    createPost: async () => ({}),
    addFavorite: async () => ({}),
    removeFavorite: async () => ({}),
    search: async () => ({ products: [product], cases: [], posts: [] }),
    addSearchHistory: async () => ({}),
    clearSearchHistory: async () => ({}),
    loginBySms: async () => ({ name: '短信用户' }),
    logout: async () => ({})
  }
  return Object.assign(base, overrides)
}

function mount(gw) {
  const dom = new JSDOM('<!doctype html><html><body><div id="desktop-app"></div></body></html>', {
    runScripts: 'outside-only', url: 'http://localhost/'
  })
  const window = dom.window
  window.LBGateway = gw
  window.LBIcon = () => ''
  window.eval(desktopSrc)
  return window
}

async function ready(window) {
  for (let i = 0; i < 200; i++) {
    const html = window.document.getElementById('desktop-app').innerHTML
    if (html && !html.includes('正在加载数据')) return
    await wait(10)
  }
  throw new Error('desktop did not finish loading')
}

function setField(window, act, value) {
  const el = window.document.querySelector(`[data-act="${act}"]`)
  assert.ok(el, `missing field ${act}`)
  el.value = value
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}

test('desktop renders config-driven brand and gateway products', async () => {
  const window = mount(gateway())
  await ready(window)
  const brand = window.document.querySelector('.brand')
  assert.ok(brand)
  assert.equal(brand.textContent.trim(), '我的家具馆')
  assert.match(window.document.getElementById('desktop-app').innerHTML, /测试沙发/)
})

test('inquiry uses custom modal and submits typed text', async () => {
  const calls = []
  const gw = gateway({ addInquiry: async (...args) => { calls.push(args); return {} } })
  const window = mount(gw)
  await ready(window)
  await window.Desktop.go('detail', { code: 'T01' })

  const originalPrompt = window.prompt
  let promptCalled = false
  window.prompt = () => { promptCalled = true; return 'test' }
  const btn = window.document.querySelector('[data-act="inquiry"]')
  assert.ok(btn)
  btn.click()
  await wait(20)
  assert.equal(promptCalled, false)

  const modal = window.document.querySelector('.ui-modal')
  assert.ok(modal)
  modal.querySelector('input').value = '定制咨询'
  modal.querySelector('[data-v="ok"]').click()
  await wait(40)
  assert.deepEqual(calls[0], ['定制咨询', 'product'])
  window.prompt = originalPrompt
})

test('bootstrap failure shows retry state and retry recovers data', async () => {
  const base = gateway()
  let calls = 0
  const gw = Object.assign({}, base, {
    bootstrap: () => {
      calls++
      if (calls === 1) return Promise.reject(new Error('网络中断'))
      return base.bootstrap()
    }
  })
  const window = mount(gw)
  await ready(window)
  let error = window.document.querySelector('.desktop-notice--error')
  assert.ok(error)
  assert.match(error.textContent, /服务连接失败/)

  error.querySelector('[data-act="retry-load"]').click()
  await wait(80)
  assert.equal(window.document.querySelector('.desktop-notice--error'), null)
  assert.match(window.document.getElementById('desktop-app').innerHTML, /测试沙发/)
  assert.equal(calls, 2)
})

test('SMS login rejects 4-digit codes and accepts 6-digit codes', async () => {
  const calls = []
  const gw = gateway({ loginBySms: async (...args) => { calls.push(args); return { name: '短信用户' } } })
  const window = mount(gw)
  await ready(window)
  await window.Desktop.go('profile')

  setField(window, 'login-phone', '13800138000')
  setField(window, 'login-code', '1234')
  window.document.querySelector('[data-act="login-sms"]').click()
  await wait(30)
  assert.equal(calls.length, 0)
  assert.match(window.document.getElementById('desktop-toast').textContent, /6 位验证码/)

  setField(window, 'login-code', '123456')
  window.document.querySelector('[data-act="login-sms"]').click()
  await wait(50)
  assert.equal(calls.length, 1)
  assert.equal(calls[0][1], '123456')
})

test('search renders results returned by gateway', async () => {
  const searched = []
  const result = { code: 'S01', name: '搜索结果沙发', price: 200, stock: 3, img: '/assets/y.svg',
    category_code: 'desk', material: '实木', size: '180cm', rating: '4.8', sales: 5, tag: '新品' }
  const gw = gateway({ search: async q => { searched.push(q); return { products: [result], cases: [], posts: [] } } })
  const window = mount(gw)
  await ready(window)
  await window.Desktop.go('search')

  setField(window, 'search-input', '沙发')
  window.document.querySelector('[data-act="search"]').click()
  await wait(60)
  assert.deepEqual(searched, ['沙发'])
  assert.match(window.document.getElementById('desktop-app').innerHTML, /搜索结果沙发/)
})

test('malicious product fields are rendered as text and never as HTML', async () => {
  const malicious = {
    ...product,
    code: 'X<1',
    name: '<img src=x onerror=alert(1)>',
    img: '/assets/x.svg" onerror="alert(1)'
  }
  const base = gateway()
  const snapshotWithMalicious = { ...snapshot(), products: [malicious] }
  const window = mount(Object.assign({}, base, { bootstrap: async () => snapshotWithMalicious }))
  await ready(window)
  const html = window.document.documentElement.innerHTML
  assert.equal(window.document.querySelector('[onerror]'), null)
  assert.equal(html.includes('<img src=x onerror=alert(1)>'), false)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)
})

test('desktop logout calls server and clears client login state', async () => {
  const calls = []
  const gw = gateway({ logout: async () => { calls.push(1); return {} } })
  const window = mount(gw)
  await ready(window)
  window.Desktop.state.logged = true
  await window.Desktop.go('profile')
  const btn = window.document.querySelector('[data-act="logout-customer"]')
  assert.ok(btn)
  btn.click()
  await wait(60)
  assert.equal(calls.length, 1)
  assert.equal(window.Desktop.state.logged, false)
})

test('submit-order ignores repeated clicks while the first request is in flight', async () => {
  let calls = 0
  const base = gateway()
  const snap = { ...snapshot(), addresses: [{ id: 1, name: '测试', phone: '13800138000', detail: '地址' }] }
  const gw = Object.assign({}, base, {
    bootstrap: async () => snap,
    cart: async () => [{ code: 'T01', product, qty: 1, color: '原木色' }],
    submitOrder: async () => { calls++; await wait(30); return { no: 'N1' } }
  })
  const window = mount(gw)
  await ready(window)
  window.Desktop.state.cart = [{ code: 'T01', product, qty: 1, color: '原木色' }]
  window.Desktop.state.addressId = 1
  await window.Desktop.go('checkout')
  const btn = window.document.querySelector('[data-act="submit-order"]')
  assert.ok(btn)
  btn.click()
  btn.click()
  await wait(80)
  assert.equal(calls, 1)
})

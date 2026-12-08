(function () {
  const D = window.LBData

  function products(type) { return type ? (D.PRODUCTS[type] || []) : D.PRODUCTS }
  function findProduct(code) { return D.findProduct(code) }
  function cases(cat) { return cat ? D.CASES.filter(c => c.cat === cat) : D.CASES }
  function posts(cat) { return cat && cat !== '全部' ? D.POSTS.filter(p => p.cat === cat) : D.POSTS }
  function materials() { return D.MATERIALS }

  function filterProducts(opts) {
    const o = opts || {}
    let list = o.type ? products(o.type) : Object.values(D.PRODUCTS).flat()
    if (o.chip) list = list.filter(p => p.chip === o.chip)
    if (o.material && o.material !== '全部材质') list = list.filter(p => p.material === o.material)
    if (o.price === 'low') list = list.filter(p => p.price < 2000)
    if (o.price === 'mid') list = list.filter(p => p.price >= 2000 && p.price < 5000)
    if (o.price === 'high') list = list.filter(p => p.price >= 5000)
    if (o.keyword) list = list.filter(p => (p.code + p.name + p.material + p.tag).indexOf(o.keyword) >= 0)
    if (o.sort === 'up') list = list.slice().sort((a, b) => a.price - b.price)
    if (o.sort === 'down') list = list.slice().sort((a, b) => b.price - a.price)
    if (o.sort === 'sales') list = list.slice().sort((a, b) => b.sales - a.sales)
    return list
  }

  function related(code) {
    const p = findProduct(code)
    if (!p) return []
    return Object.values(D.PRODUCTS).flat().filter(x => x.code !== code && x.material === p.material).slice(0, 6)
  }

  function pushMessage(s, msg) {
    if (s.notify !== false) s.messages.unshift(Object.assign({ id: Date.now(), time: '刚刚', read: false }, msg))
    return s.messages
  }

  function submitOrder(order) {
    const s = window.LBStore.load() || window.LBStore.defaults
    s.orders.unshift(order)
    pushMessage(s, { title: '订单已提交', body: `订单 ${order.no} 已生成，我们会尽快安排发货。`, link: 'orders' })
    window.LBStore.save(s)
    return s.orders
  }

  function addMessage(title, body, link) {
    const s = window.LBStore.load() || window.LBStore.defaults
    pushMessage(s, { title, body, link: link || 'messages' })
    window.LBStore.save(s)
    return s.messages
  }

  window.LBService = { products, findProduct, cases, posts, materials, filterProducts, related, submitOrder, addMessage,
    reviews: D.reviews, caseByProduct: D.caseByProduct, postsByProduct: D.postsByProduct, byMaterial: D.byMaterial }
})()

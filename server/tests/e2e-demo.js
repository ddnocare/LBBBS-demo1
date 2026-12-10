const BASE = process.env.LB_E2E_BASE || process.env.LB_API_BASE || 'http://127.0.0.1:9124'
const DEMO_PHONE = process.env.LB_DEMO_MERCHANT_PHONE || '13800000000'
const DEMO_PASSWORD = process.env.LB_DEMO_MERCHANT_PASSWORD || '123456'
async function api(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const d = await res.json()
  if (!d.ok) throw new Error(`${method} ${path}: ${d.error.code}`)
  return d.data
}

async function main() {
  console.log('=== 萝卜BBS 三端演示链路 ===\n')

  const customer = await api('POST', '/api/auth/customer', { openid: 'demo-customer', name: '演示客户' })
  const merchant = await api('POST', '/api/auth/merchant', { phone: DEMO_PHONE, password: DEMO_PASSWORD })
  console.log('1. 客户微信授权 + 商家账号登录 ... OK')
  console.log(`   客户 role=${customer.role}, 商家 role=${merchant.role}\n`)

  const order = await api('POST', '/api/orders', {
    items: [{ p: { code: 'Z101', name: '橡木长桌', price: 3280, img: '/assets/product1.jpg' }, qty: 1, color: '原木色' }],
    address: { name: '演示客户', phone: '13800138000', detail: '上海市徐汇区演示路 1 号' },
    pay: 'wechat', remark: '请工作日送货'
  }, customer.token)
  console.log('2. 客户下单（待支付）... OK')
  console.log(`   订单 ${order.no} · ¥${order.total} · 状态 ${order.status}`)
  console.log(`   支付单 ${order.paymentId} · 地址脱敏 ${order.address.phone}\n`)

  const paid = await api('POST', `/api/payments/${order.paymentId}/pay`, {}, customer.token)
  console.log('3. 客户模拟支付（幂等回调）... OK')
  console.log(`   订单状态 ${paid.orderStatus}\n`)

  const mOrders = await api('GET', '/api/orders?status=待发货', null, merchant.token)
  console.log('4. 商家后台看单 ... OK')
  console.log(`   待处理订单 ${mOrders.total} 条，包含 ${order.no}: ${mOrders.list.some(o => o.no === order.no)}\n`)

  const shipped = await api('POST', `/api/orders/${order.no}/advance`, { to: '待收货' }, merchant.token)
  console.log('5. 商家小程序助手发货 ... OK')
  console.log(`   订单状态 ${shipped.status}\n`)

  const cMsgs = await api('GET', '/api/messages', null, customer.token)
  console.log('6. 客户小程序收消息 ... OK')
  console.log(`   客户消息: ${cMsgs.list.map(m => m.title).join(' / ')}\n`)

  const done = await api('POST', `/api/orders/${order.no}/advance`, { to: '已完成' }, customer.token)
  const mMsgs = await api('GET', '/api/messages', null, merchant.token)
  console.log('7. 客户确认收货 ... OK')
  console.log(`   订单状态 ${done.status}`)
  console.log(`   商家消息: ${mMsgs.list.map(m => m.title).join(' / ')}\n`)

  const refunded = await api('POST', `/api/payments/${order.paymentId}/refund`, {}, merchant.token)
  console.log('8. 商家发起退款 ... OK')
  console.log(`   订单状态 ${refunded.orderStatus}\n`)

  const dashboard = await api('GET', '/api/dashboard', null, merchant.token)
  console.log('9. 商家后台看板 ... OK')
  console.log(`   订单 ${dashboard.orders} · 成交 ${dashboard.done} · 待处理 ${dashboard.pending}\n`)

  console.log('=== 全链路通过 ===')
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })

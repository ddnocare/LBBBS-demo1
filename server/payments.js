const crypto = require('crypto')
const C = require('../shared/contracts.js')
const D = require('./db.js')
const config = require('./config.js')

const SECRET = config.paySecret

function sign(paymentId, orderNo, amount) {
  return crypto.createHash('sha256').update(`${paymentId}|${orderNo}|${amount}|${SECRET}`).digest('hex')
}

// 适配器 seam：真实微信支付时替换此实现，接口保持不变
const gateway = {
  name: 'mock',
  sign,
  verify(payment, input) {
    if (input.amount !== undefined && Number(input.amount) !== Math.round(payment.amount * 100)) return false
    // 服务端以自身密钥重算签名并与支付单持久化签名比对，不信任客户端传入的签名
    return payment.signature === sign(payment.payment_id, payment.order_no, payment.amount)
  },
  pay() { return { paid: true } },
  refund() { return { refunded: true } }
}

function createPayment(ctx, orderNo) {
  const order = D.get('SELECT * FROM orders WHERE no=? AND customer_id=?', orderNo, String(ctx.id))
  if (!order) throw C.error('auth.deny.data_scope')
  if (order.status !== C.ORDER_STATUS.UNPAID) throw C.error('pay.reject.state')
  const existing = D.get('SELECT * FROM payments WHERE order_no=? AND status=? ORDER BY created_at DESC LIMIT 1', orderNo, C.PAY_STATUS.PENDING)
  if (existing) return { paymentId: existing.payment_id, amount: Math.round(existing.amount * 100), channel: existing.channel, orderNo, signature: existing.signature }
  const paymentId = 'PAY' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()
  D.run('INSERT INTO payments (payment_id,order_no,amount,channel,status,signature,created_at) VALUES (?,?,?,?,?,?,?)',
    paymentId, orderNo, order.total, order.pay, C.PAY_STATUS.PENDING,
    sign(paymentId, orderNo, order.total), new Date().toISOString())
  return { paymentId, amount: Math.round(order.total * 100), channel: order.pay, orderNo,
    signature: sign(paymentId, orderNo, order.total) }
}

function getPayment(paymentId) {
  const p = D.get('SELECT * FROM payments WHERE payment_id=?', paymentId)
  if (!p) throw C.error('pay.reject.not_found')
  return p
}

function handlePayCallback(ctx, input) {
  const p = getPayment(input.paymentId)
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order) throw C.error('pay.reject.not_found')
  // 模拟支付由客户本人发起；真实回调由支付平台调用，走独立验签入口
  if (ctx && ctx.role === C.ROLE.CUSTOMER && order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (p.status === C.PAY_STATUS.PAID) return C.payCallbackResult(true, p.order_no, C.ORDER_STATUS.PENDING, null, true)
  if (p.status !== C.PAY_STATUS.PENDING) throw C.error('pay.reject.state')
  if (!gateway.verify(p, input)) throw C.error('pay.reject.callback')
  if (Math.round(order.total * 100) !== Math.round(p.amount * 100)) throw C.error('pay.reject.amount')

  D.tx(() => {
    D.run('UPDATE payments SET status=?, paid_at=? WHERE payment_id=?', C.PAY_STATUS.PAID, new Date().toISOString(), p.payment_id)
    D.run('UPDATE orders SET status=? WHERE no=?', C.ORDER_STATUS.PENDING, p.order_no)
    const items = D.all('SELECT * FROM order_items WHERE order_no=?', p.order_no)
    items.forEach(it => D.run('UPDATE products SET stock=stock-? WHERE code=?', it.qty, it.code))
    const saveMessage = require('./services.js').saveMessage
    saveMessage(C.buildMessage('支付成功', `订单 ${p.order_no} 支付成功，商家将尽快发货。`, 'orders', C.ROLE.CUSTOMER, order.customer_id))
    saveMessage(C.buildMessage('新订单待处理', `订单 ${p.order_no} 已支付，请尽快发货。`, 'merchant', C.ROLE.MERCHANT, order.merchant_id))
    require('./services.js').audit('payment', 'pay.callback', `${p.payment_id}: ${p.order_no}`)
  })
  return C.payCallbackResult(true, p.order_no, C.ORDER_STATUS.PENDING, null, false)
}

function cancelPayment(ctx, paymentId) {
  const p = getPayment(paymentId)
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order || order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (p.status !== C.PAY_STATUS.PENDING) throw C.error('pay.reject.state')
  D.run('UPDATE payments SET status=? WHERE payment_id=?', C.PAY_STATUS.CANCELLED, paymentId)
  return { paymentId, status: C.PAY_STATUS.CANCELLED }
}

function refund(ctx, paymentId) {
  const p = getPayment(paymentId)
  if (![C.ROLE.MERCHANT, C.ROLE.ADMIN].includes(ctx.role)) throw C.error('auth.deny.role')
  if (p.status !== C.PAY_STATUS.PAID) throw C.error('pay.reject.state')
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order) throw C.error('pay.reject.not_found')
  if (ctx.role === C.ROLE.MERCHANT && order.merchant_id !== ctx.merchantId) throw C.error('auth.deny.data_scope')
  D.tx(() => {
    D.run('UPDATE payments SET status=? WHERE payment_id=?', C.PAY_STATUS.REFUNDED, paymentId)
    D.run('UPDATE orders SET status=? WHERE no=?', C.ORDER_STATUS.AFTER_SALE, p.order_no)
    D.all('SELECT * FROM order_items WHERE order_no=?', p.order_no)
      .forEach(it => D.run('UPDATE products SET stock=stock+? WHERE code=?', it.qty, it.code))
    const saveMessage = require('./services.js').saveMessage
    saveMessage(C.buildMessage('退款已受理', `订单 ${p.order_no} 已退款，款项将原路退回。`, 'orders', C.ROLE.CUSTOMER, order.customer_id))
    saveMessage(C.buildMessage('退款待处理', `订单 ${p.order_no} 已发起退款。`, 'merchant', C.ROLE.MERCHANT, order.merchant_id))
    require('./services.js').audit(ctx.name, 'pay.refund', `${paymentId}: ${p.order_no}`)
  })
  return { paymentId, orderStatus: C.ORDER_STATUS.AFTER_SALE, refunded: true }
}

module.exports = { gateway, createPayment, handlePayCallback, cancelPayment, refund, getPayment }

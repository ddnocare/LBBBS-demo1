const crypto = require('crypto')
const C = require('../shared/contracts.js')
const D = require('./db.js')
const config = require('./config.js')
const Redis = require('./redis.js')
const adapters = require('./pay-gateways.js')

const gateway = adapters.gateway
const sign = adapters.localSign

function createPayment(ctx, orderNo) {
  const order = D.get('SELECT * FROM orders WHERE no=? AND customer_id=?', orderNo, String(ctx.id))
  if (!order) throw C.error('auth.deny.data_scope')
  if (order.status !== C.ORDER_STATUS.UNPAID) throw C.error('pay.reject.state')
  const existing = D.get('SELECT * FROM payments WHERE order_no=? AND status=? ORDER BY created_at DESC LIMIT 1', orderNo, C.PAY_STATUS.PENDING)
  if (existing) return { paymentId: existing.payment_id, amount: Math.round(existing.amount * 100), channel: existing.channel, orderNo }
  const paymentId = 'PAY' + crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase()
  try {
    D.run('INSERT INTO payments (payment_id,order_no,amount,channel,status,signature,created_at) VALUES (?,?,?,?,?,?,?)',
      paymentId, orderNo, order.total, order.pay, C.PAY_STATUS.PENDING,
      sign(paymentId, orderNo, order.total), new Date().toISOString())
  } catch (e) {
    const raced = D.get('SELECT * FROM payments WHERE order_no=? AND status=? ORDER BY created_at DESC LIMIT 1', orderNo, C.PAY_STATUS.PENDING)
    if (raced && /UNIQUE/i.test(e.message)) {
      return { paymentId: raced.payment_id, amount: Math.round(raced.amount * 100), channel: raced.channel, orderNo }
    }
    throw e
  }
  return { paymentId, amount: Math.round(order.total * 100), channel: order.pay, orderNo }
}

function getPayment(ctx, paymentId, includeSignature) {
  const fields = includeSignature ? '*' : 'payment_id,order_no,amount,channel,status,created_at,paid_at'
  const p = D.get(`SELECT ${fields} FROM payments WHERE payment_id=?`, paymentId)
  if (!p) throw C.error('pay.reject.not_found')
  const order = D.get('SELECT customer_id,merchant_id FROM orders WHERE no=?', p.order_no)
  if (!order) throw C.error('pay.reject.not_found')
  if (ctx && ctx.role === C.ROLE.CUSTOMER && order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (ctx && ctx.role === C.ROLE.MERCHANT && order.merchant_id !== ctx.merchantId) throw C.error('auth.deny.data_scope')
  return p
}

async function handlePayCallback(ctx, input) {
  D.releaseExpiredReservations()
  const lockToken = await Redis.acquireLock('pay:' + input.paymentId)
  if (!lockToken) return C.payCallbackResult(true, input.paymentId, C.ORDER_STATUS.PENDING, null, true)
  try {
  const p = getPayment(ctx, input.paymentId, true)
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order) throw C.error('pay.reject.not_found')
  // 模拟支付由客户本人发起；真实回调由支付平台调用，走独立验签入口
  if (ctx && ctx.role === C.ROLE.CUSTOMER && order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  if (p.status === C.PAY_STATUS.PAID) return C.payCallbackResult(true, p.order_no, C.ORDER_STATUS.PENDING, null, true)
  if (p.status !== C.PAY_STATUS.PENDING) throw C.error('pay.reject.state')
  if (order.status !== C.ORDER_STATUS.UNPAID) throw C.error('pay.reject.state')
  if (!gateway.verify(p, input)) throw C.error('pay.reject.callback')
  if (Math.round(order.total * 100) !== Math.round(p.amount * 100)) throw C.error('pay.reject.amount')

  let claimed = false
  D.tx(() => {
    // 条件更新保证并发回调只有一个能推进状态
    const claim = D.run('UPDATE payments SET status=?, paid_at=? WHERE payment_id=? AND status=?',
      C.PAY_STATUS.PAID, new Date().toISOString(), p.payment_id, C.PAY_STATUS.PENDING)
    if (!claim.changes) return
    claimed = true
    D.run('UPDATE orders SET status=? WHERE no=? AND status=?', C.ORDER_STATUS.PENDING, p.order_no, C.ORDER_STATUS.UNPAID)
    const items = D.all('SELECT * FROM order_items WHERE order_no=?', p.order_no)
    for (const it of items) {
      const reserved = D.get('SELECT qty FROM stock_reservations WHERE order_no=? AND code=? AND released=0', p.order_no, it.code)
      const r = reserved
        ? D.run('UPDATE products SET stock=stock-?,reserved=MAX(0,reserved-?) WHERE code=? AND stock>=? AND reserved>=?', it.qty, it.qty, it.code, it.qty, it.qty)
        : D.run('UPDATE products SET stock=stock-? WHERE code=? AND stock>=?', it.qty, it.code, it.qty)
      if (!r.changes) throw C.error('order.reject.stock')
      if (reserved) D.run('UPDATE stock_reservations SET released=1 WHERE order_no=? AND code=? AND released=0', p.order_no, it.code)
    }
    const saveMessage = require('./services.js').saveMessage
    saveMessage(C.buildMessage('支付成功', `订单 ${p.order_no} 支付成功，商家将尽快发货。`, 'orders', C.ROLE.CUSTOMER, order.customer_id))
    saveMessage(C.buildMessage('新订单待处理', `订单 ${p.order_no} 已支付，请尽快发货。`, 'merchant', C.ROLE.MERCHANT, order.merchant_id))
    require('./services.js').audit('payment', 'pay.callback', `${p.payment_id}: ${p.order_no}`)
  })
  if (!claimed) return C.payCallbackResult(true, p.order_no, C.ORDER_STATUS.PENDING, null, true)
  return C.payCallbackResult(true, p.order_no, C.ORDER_STATUS.PENDING, null, false)
  } finally {
    await Redis.releaseLock('pay:' + input.paymentId, lockToken)
  }
}

function cancelPayment(ctx, paymentId) {
  const p = getPayment(ctx, paymentId)
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order || order.customer_id !== String(ctx.id)) throw C.error('auth.deny.data_scope')
  const r = D.run('UPDATE payments SET status=? WHERE payment_id=? AND status=?', C.PAY_STATUS.CANCELLED, paymentId, C.PAY_STATUS.PENDING)
  if (!r.changes) throw C.error('pay.reject.state')
  D.releaseReservations(p.order_no)
  return { paymentId, status: C.PAY_STATUS.CANCELLED }
}

async function refund(ctx, paymentId) {
  const lockToken = await Redis.acquireLock('refund:' + paymentId)
  if (!lockToken) throw C.error('pay.reject.state')
  try {
  const p = getPayment(ctx, paymentId)
  if (![C.ROLE.MERCHANT, C.ROLE.ADMIN].includes(ctx.role)) throw C.error('auth.deny.role')
  if (p.status !== C.PAY_STATUS.PAID) throw C.error('pay.reject.state')
  const order = D.get('SELECT * FROM orders WHERE no=?', p.order_no)
  if (!order) throw C.error('pay.reject.not_found')
  if (ctx.role === C.ROLE.MERCHANT && order.merchant_id !== ctx.merchantId) throw C.error('auth.deny.data_scope')
  if (typeof gateway.refund !== 'function') throw C.error('pay.reject.callback')
  const gatewayRefund = await gateway.refund(p, order)
  if (!gatewayRefund || !gatewayRefund.refunded) throw C.error('pay.reject.callback')
  let refunded = false
  D.tx(() => {
    const claim = D.run('UPDATE payments SET status=? WHERE payment_id=? AND status=?', C.PAY_STATUS.REFUNDED, paymentId, C.PAY_STATUS.PAID)
    if (!claim.changes) return
    refunded = true
    D.run('UPDATE orders SET status=? WHERE no=?', C.ORDER_STATUS.AFTER_SALE, p.order_no)
    D.all('SELECT * FROM order_items WHERE order_no=?', p.order_no)
      .forEach(it => D.run('UPDATE products SET stock=stock+? WHERE code=?', it.qty, it.code))
    // 冲回积分：退还抵扣消耗，追回已完成订单发放的奖励
    const pointsBack = Number(order.points_used || 0) + (order.points_awarded ? Number(order.points_earned || 0) : 0)
    if (pointsBack > 0) {
      D.run('UPDATE point_accounts SET balance=balance-?,version=version+1 WHERE account_id=? AND balance>=?', pointsBack, order.customer_id, pointsBack)
      D.run(`INSERT INTO point_ledger (account_id,delta,reason,biz_no,created_at) VALUES (?,?,'退款积分冲回',?,?)`,
        order.customer_id, -pointsBack, p.order_no, new Date().toISOString())
      D.run('UPDATE orders SET points_awarded=0 WHERE no=?', p.order_no)
    }
    const nowAt = new Date().toISOString()
    D.run(`INSERT INTO after_sales (order_no,customer_id,merchant_id,reason,status,created_at,updated_at)
      VALUES (?,?,?,?,'REFUNDED',?,?)`, p.order_no, order.customer_id, order.merchant_id, '订单退款', nowAt, nowAt)
    const saveMessage = require('./services.js').saveMessage
    saveMessage(C.buildMessage('退款已受理', `订单 ${p.order_no} 已退款，款项将原路退回。`, 'orders', C.ROLE.CUSTOMER, order.customer_id))
    saveMessage(C.buildMessage('退款待处理', `订单 ${p.order_no} 已发起退款。`, 'merchant', C.ROLE.MERCHANT, order.merchant_id))
    require('./services.js').audit(ctx.name, 'pay.refund', `${paymentId}: ${p.order_no}`)
  })
  if (!refunded) throw C.error('pay.reject.state')
  return { paymentId, orderStatus: C.ORDER_STATUS.AFTER_SALE, refunded: true }
  } finally {
    await Redis.releaseLock('refund:' + paymentId, lockToken)
  }
}

async function verifyGatewayCallback(headers, rawBody) {
  if (typeof gateway.verifyCallback !== 'function') return { ok: false }
  const result = await gateway.verifyCallback(headers, rawBody)
  return result && result.ok === true ? result : { ok: false }
}

module.exports = { gateway, createPayment, handlePayCallback, cancelPayment, refund, getPayment, verifyGatewayCallback }

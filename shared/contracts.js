(function (root, factory) {
  const api = factory()
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.LBContracts = api
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ROLE = { CUSTOMER: 'customer', MERCHANT: 'merchant', ADMIN: 'admin' }
  const ORDER_STATUS = { UNPAID: '待支付', PENDING: '待发货', SHIPPED: '待收货', DONE: '已完成', AFTER_SALE: '售后中' }
  const PAY_STATUS = { PENDING: '待支付', PAID: '已支付', FAILED: '失败', REFUNDED: '已退款', CANCELLED: '已取消' }
  const MESSAGE_LINK = ['orders', 'service', 'messages', 'merchant']

  const ERRORS = {
    'message.invalid_link': '消息链接不合法',
    'rate.limit': '操作过于频繁，请稍后再试',
    'order.reject.empty': '订单商品不能为空',
    'order.reject.qty': '商品数量必须大于 0',
    'auth.token.expired': '登录已过期，请重新登录',
    'auth.token.revoked': '账号已变更，请重新登录',
    'auth.oauth.cancelled': '授权已取消',
    'auth.oauth.failed': '授权失败，请重试',
    'auth.refresh.invalid': '登录状态失效，请重新登录',
    'auth.deny.role': '无权限访问',
    'auth.deny.data_scope': '无权查看该数据',
    'data.stale.reject': '数据已更新，请刷新后重试',
    'order.reject.unauth': '请先登录',
    'order.reject.no_address': '请先添加收货地址',
    'order.reject.stock': '库存不足，请调整数量',
    'order.reject.transition': '当前状态不可操作',
    'cart.reject.stock': '暂时缺货',
    'aftersale.duplicate': '该订单已在售后中',
    'pay.reject.callback': '支付校验失败',
    'pay.reject.amount': '支付金额与订单不符',
    'pay.reject.state': '当前支付状态不可操作',
    'pay.reject.not_found': '支付单不存在',
    'validation.required': '请填写必填信息',
    'validation.invalid': '提交的信息不合法',
    'auth.phone.invalid': '请输入正确手机号',
    'auth.sms.invalid': '验证码不正确',
    'auth.sms.expired': '验证码已过期，请重新获取',
    'address.name': '请填写收货人',
    'address.phone': '请填写正确手机号',
    'address.detail': '请填写详细地址',
    'address.not_found': '地址不存在',
    'message.not_found': '消息不存在',
    'inquiry.not_found': '询价单不存在',
    'inquiry.reply.empty': '请填写回复内容',
    'favorite.duplicate': '已收藏该商品',
    'favorite.not_found': '收藏记录不存在',
    'cart.not_found': '商品不存在或已下架',
    'points.insufficient': '积分不足',
    'coupon.not_found': '优惠券不存在',
    'coupon.not_owned': '你没有这张优惠券',
    'coupon.threshold': '订单金额未达到优惠券门槛',
    'coupon.expired': '优惠券已过期',
    'coupon.used': '优惠券已使用',
    'chat.session.not_found': '会话不存在',
    'chat.session.closed': '会话已关闭',
    'chat.message.empty': '请输入咨询内容',
    'post.not_found': '话题不存在',
    'post.title.empty': '请填写话题标题',
    'post.comment.empty': '请填写回复内容',
    'post.like.duplicate': '你已经点赞过该话题',
    'review.title.empty': '请填写评价标题',
    'review.body.empty': '请填写评价内容',
    'content.kind.invalid': '内容类型不合法',
    'content.status.invalid': '内容状态不合法',
    'content.not_found': '内容不存在',
    'category.duplicate': '分类标识已存在',
    'category.not_found': '分类不存在',
    'product.duplicate': '商品编号已存在',
    'product.not_found': '商品不存在',
    'review.not_found': '评价不存在',
    'aftersale.not_found': '售后单不存在',
    'aftersale.status.invalid': '售后状态不合法',
    'coupon.invalid': '优惠券信息不合法'
  }

  function error(code) {
    const e = new Error(ERRORS[code] || code)
    e.code = code
    return e
  }

  // 兼容 Web(p) 与小程序(product) 的历史订单项，统一为快照契约
  function normalizeOrderItem(raw) {
    const p = raw.p || raw.product || raw
    return {
      code: p.code,
      name: p.name,
      qty: raw.qty === undefined ? 1 : (Number(raw.qty) > 0 ? Math.floor(Number(raw.qty)) : (function () { throw error('order.reject.qty') })()),
      color: raw.color || p.color || '原木色',
      price: Number(p.price) || 0,
      img: p.img || ''
    }
  }

  function buildMessage(title, body, link, recipientRole, recipientId) {
    if (link && MESSAGE_LINK.indexOf(link) < 0) throw error('message.invalid_link')
    return { id: Date.now(), title, body, time: '刚刚', read: false,
      link: link || 'messages', recipientRole: recipientRole || ROLE.CUSTOMER,
      recipientId: recipientId == null ? String(recipientRole) : String(recipientId) }
  }

  // 状态机：非法流转返回 null，调用方抛 order.reject.transition
  function nextStatus(current) {
    if (current === ORDER_STATUS.UNPAID) return ORDER_STATUS.PENDING  // 支付回调
    if (current === ORDER_STATUS.PENDING) return ORDER_STATUS.SHIPPED // 商家发货
    if (current === ORDER_STATUS.SHIPPED) return ORDER_STATUS.DONE    // 确认收货
    // 售后中的订单不再通过普通流转重新完成，避免退款后重复发积分
    return null
  }

  function canAfterSale(status) { return status === ORDER_STATUS.PENDING || status === ORDER_STATUS.SHIPPED || status === ORDER_STATUS.DONE }

  // 支付回调契约：amount 单位为分；signature 由服务端密钥生成与校验
  function payCallbackResult(accepted, orderNo, newStatus, reason, duplicate) {
    const r = { accepted, orderNo, newStatus }
    if (reason) r.reason = reason
    if (duplicate) r.duplicate = true
    return r
  }

  function calcTotals(items, couponValue, usePoints, points, rules) {
    const subtotal = items.reduce((s, i) => s + normalizeOrderItem(i).qty * normalizeOrderItem(i).price, 0)
    const couponOff = couponValue || 0
    const useDivisor = Number(rules && rules.useDivisor) || 10
    const step = Number(rules && rules.step) || 100
    const pointsOff = usePoints ? Math.min(Math.floor((points || 0) / step) * (step / useDivisor), Math.max(0, subtotal - couponOff)) : 0
    const discount = couponOff + pointsOff
    return { subtotal, discount, total: Math.max(0, subtotal - discount) }
  }

  return { ROLE, ORDER_STATUS, PAY_STATUS, MESSAGE_LINK, ERRORS, error,
    normalizeOrderItem, buildMessage, nextStatus, canAfterSale, calcTotals, payCallbackResult }
})

const crypto = require('node:crypto')
const config = require('./config.js')

function localSign(paymentId, orderNo, amount) {
  return crypto.createHash('sha256')
    .update(`${paymentId}|${orderNo}|${amount}|${config.paySecret}`).digest('hex')
}

// 演示网关：本地签名校验，客户本人可推进支付。仅用于本地/演示环境。
const mock = {
  name: 'mock',
  sign: localSign,
  verify(payment, input) {
    if (input.amount !== undefined && Number(input.amount) !== Math.round(payment.amount * 100)) return false
    return payment.signature === localSign(payment.payment_id, payment.order_no, payment.amount)
  },
  async create() { return {} },
  async query() { return { paid: true } },
  async refund() { return { refunded: true } }
}

// 微信支付 V3 适配器骨架：签名/验签实现完整，下单与退款需接入商户 API。
// 启用条件：LB_PAY_GATEWAY=wechat 且配置商户号、私钥、证书序列号、回调地址。
function rsaSign(message, privateKeyPem) {
  return crypto.sign('RSA-SHA256', Buffer.from(message), privateKeyPem).toString('base64')
}

function buildAuthToken(method, url, body, timestamp, nonce) {
  const parts = [method, url, String(timestamp), nonce, body || '', '']
  return parts.join('\n')
}

function buildAuthorization(method, url, body) {
  const timestamp = Math.floor(Date.now() / 1000)
  const nonce = crypto.randomBytes(8).toString('hex').toUpperCase()
  const signature = rsaSign(buildAuthToken(method, url, body, timestamp, nonce), config.pay.privateKey)
  return `WECHATPAY2-SHA256-RSA2048 mchid="${config.pay.mchId}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${config.pay.certSerial}",signature="${signature}"`
}

async function decryptResource(resource) {
  if (!resource || resource.algorithm !== 'AEAD_AES_256_GCM') throw new Error('不支持的回调加密算法')
  const key = Buffer.from(config.pay.apiV3Key, 'utf8')
  if (key.length !== 32) throw new Error('APIv3 密钥必须为 32 字节')
  const nonce = Buffer.from(resource.nonce, 'utf8')
  const aad = Buffer.from(resource.associated_data || '', 'utf8')
  const raw = Buffer.from(resource.ciphertext, 'base64')
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce)
  decipher.setAuthTag(raw.subarray(raw.length - 16))
  decipher.setAAD(aad)
  return Buffer.concat([decipher.update(raw.subarray(0, raw.length - 16)), decipher.final()]).toString('utf8')
}

const wechat = {
  name: 'wechat',
  sign(paymentId, orderNo, amount) {
    // 本地持久化签名沿用统一格式；渠道侧签名由 create 生成
    return localSign(paymentId, orderNo, amount)
  },
  verify(payment, input) {
    // 真实回调必须携带平台签名头，由 verifyCallback 校验；此处仅做金额一致性校验
    return input.amount === undefined || Number(input.amount) === Math.round(payment.amount * 100)
  },
  async verifyCallback(headers, rawBody) {
    const serial = headers['wechatpay-serial']
    const signature = headers['wechatpay-signature']
    const timestamp = headers['wechatpay-timestamp']
    const nonce = headers['wechatpay-nonce']
    if (!serial || !signature || !timestamp || !nonce) return { ok: false }
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return { ok: false }
    const platformCert = config.pay.wechatPayCert
    if (!platformCert) return { ok: false }
    const message = `${timestamp}\n${nonce}\n${rawBody}\n`
    let verified = false
    try {
      verified = crypto.verify('RSA-SHA256', Buffer.from(message), platformCert, Buffer.from(signature, 'base64'))
    } catch (e) { return { ok: false } }
    if (!verified) return { ok: false }
    let body
    try { body = JSON.parse(rawBody) } catch (e) { return { ok: false } }
    if (body.event_type !== 'TRANSACTION.SUCCESS' || !body.resource) return { ok: false }
    let transaction
    try { transaction = JSON.parse(await decryptResource(body.resource)) } catch (e) { return { ok: false } }
    if (transaction.trade_state !== 'SUCCESS') return { ok: false }
    if (transaction.mchid && transaction.mchid !== config.pay.mchId) return { ok: false }
    const paymentId = transaction.out_trade_no
    const amount = transaction.amount && transaction.amount.total
    if (!paymentId || !amount) return { ok: false }
    return { ok: true, paymentId, amount: Number(amount), transaction }
  },
  async create(payment, order) {
    if (!config.pay.mchId || !config.pay.privateKey || !config.pay.certSerial || !config.pay.wechatAppId || !config.pay.notifyUrl) {
      throw new Error('微信支付参数未配置完整')
    }
    const url = '/v3/pay/transactions/jsapi'
    const body = JSON.stringify({
      appid: config.pay.wechatAppId,
      mchid: config.pay.mchId,
      description: `订单 ${order.no}`,
      out_trade_no: order.no,
      notify_url: config.pay.notifyUrl,
      amount: { total: Math.round(payment.amount * 100), currency: 'CNY' }
    })
    const res = await fetch('https://api.mch.weixin.qq.com' + url, {
      method: 'POST',
      headers: { Authorization: buildAuthorization('POST', url, body), 'Content-Type': 'application/json', Accept: 'application/json' },
      body
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.prepay_id) throw new Error(data.message || '微信支付下单失败')
    return { mode: 'wechat', url, prepayId: data.prepay_id, data }
  },
  async query(payment) {
    const url = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(payment.order_no)}?mchid=${encodeURIComponent(config.pay.mchId)}`
    const res = await fetch('https://api.mch.weixin.qq.com' + url, {
      method: 'GET',
      headers: { Authorization: buildAuthorization('GET', url, ''), Accept: 'application/json' }
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.message || '微信支付查询失败')
    return { mode: 'wechat', paymentId: payment.payment_id, paid: data.trade_state === 'SUCCESS', tradeState: data.trade_state, data }
  },
  async refund(payment, order) {
    const url = '/v3/refund/domestic/refunds'
    const total = Math.round(payment.amount * 100)
    const body = JSON.stringify({
      out_trade_no: order.no,
      out_refund_no: 'RFD' + crypto.randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase(),
      reason: '订单退款',
      amount: { refund: total, total, currency: 'CNY' }
    })
    const res = await fetch('https://api.mch.weixin.qq.com' + url, {
      method: 'POST',
      headers: { Authorization: buildAuthorization('POST', url, body), 'Content-Type': 'application/json', Accept: 'application/json' },
      body
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.message || '微信支付退款失败')
    return { mode: 'wechat', paymentId: payment.payment_id, refunded: true, data }
  }
}

const GATEWAYS = { mock, wechat }
const gateway = GATEWAYS[config.pay.gateway] || mock

module.exports = { gateway, GATEWAYS, localSign, rsaSign }

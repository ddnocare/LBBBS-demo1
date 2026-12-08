const { test } = require('node:test')
const assert = require('node:assert/strict')
const C = require('../../shared/contracts.js')

// Seam 1: shared/contracts.js 的公共导出（方案 1.10c 已确认）
// 测试通过公共接口观察行为，不触碰实现细节

test('订单项兼容 Web(p) 与小程序(product) 两种历史字段', () => {
  const web = C.normalizeOrderItem({ p: { code: 'Z101', name: '橡木长桌', price: 3280 }, qty: 2, color: '原木色' })
  const mini = C.normalizeOrderItem({ product: { code: 'Z101', name: '橡木长桌', price: 3280 }, qty: 2, color: '原木色' })
  assert.deepEqual(web, mini)
  assert.equal(web.code, 'Z101')
  assert.equal(web.qty, 2)
  assert.equal(web.price, 3280)
})

test('订单项缺颜色时回退默认，数量非法时拒绝', () => {
  const item = C.normalizeOrderItem({ code: 'C101', name: '橡木餐椅', price: 880 })
  assert.equal(item.color, '原木色')
  assert.equal(item.qty, 1)
  assert.throws(() => C.normalizeOrderItem({ code: 'C101', name: '椅', price: 880, qty: 0 }), /数量必须大于 0/)
})

test('订单状态机合法流转：待发货→待收货→已完成，售后中→已完成', () => {
  assert.equal(C.nextStatus(C.ORDER_STATUS.PENDING), C.ORDER_STATUS.SHIPPED)
  assert.equal(C.nextStatus(C.ORDER_STATUS.SHIPPED), C.ORDER_STATUS.DONE)
  assert.equal(C.nextStatus(C.ORDER_STATUS.AFTER_SALE), C.ORDER_STATUS.DONE)
})

test('订单状态机非法流转返回 null：已完成不可再推进', () => {
  assert.equal(C.nextStatus(C.ORDER_STATUS.DONE), null)
})

test('售后中订单禁止重复申请，其他状态允许', () => {
  assert.equal(C.canAfterSale(C.ORDER_STATUS.AFTER_SALE), false)
  assert.equal(C.canAfterSale(C.ORDER_STATUS.PENDING), true)
  assert.equal(C.canAfterSale(C.ORDER_STATUS.DONE), true)
})

test('金额计算：积分抵扣上限不超过小计减券减，总额不为负', () => {
  const items = [{ code: 'Z101', name: '桌', price: 3280, qty: 1, color: '原木色' }]
  const r = C.calcTotals(items, 200, true, 500)
  assert.equal(r.subtotal, 3280)
  assert.equal(r.discount, 250) // 券 200 + 积分 50，5 个 100 积分抵 50
  assert.equal(r.total, 3030)
  const r2 = C.calcTotals(items, 4000, true, 50000)
  assert.equal(r2.total, 0)
})

test('消息 link 白名单校验拒绝非法值', () => {
  assert.doesNotThrow(() => C.buildMessage('t', 'b', 'orders', C.ROLE.CUSTOMER))
  assert.throws(() => C.buildMessage('t', 'b', 'hack', C.ROLE.CUSTOMER), /消息链接不合法/)
})

test('每个错误码有独立对外文案', () => {
  assert.equal(C.ERRORS['auth.token.expired'], '登录已过期，请重新登录')
  assert.equal(C.ERRORS['auth.token.revoked'], '账号已变更，请重新登录')
  assert.notEqual(C.ERRORS['auth.token.expired'], C.ERRORS['auth.token.revoked'])
})

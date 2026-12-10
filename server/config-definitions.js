const TYPES = ['text', 'textarea', 'switch', 'number', 'json']

// 只登记"三端真实消费"的配置项；新增配置时必须同时接上前端消费，避免空壳
const DEFINITIONS = [
  { key: 'mallName', label: '商城名称', group: '基础信息', type: 'text', default: '萝卜BBS' },
  { key: 'hotSearchWords', label: '热门搜索词', group: '基础信息', type: 'text', default: '沙发,床垫,衣柜,餐桌,书桌', hint: '英文逗号分隔' },
  { key: 'customerServiceGreeting', label: '客服欢迎语', group: '基础信息', type: 'textarea', default: '你好，我是萝卜BBS 家具顾问，想了解哪款家具呢？' },

  { key: 'homeSections', label: '首页板块', group: '首页运营', type: 'json',
    hint: '标题、顺序与开关', default: [
      { key: 'banner', title: '为你精选', enabled: true },
      { key: 'category', title: '按空间选购', enabled: true },
      { key: 'cases', title: '真实案例', enabled: true },
      { key: 'community', title: '社区精选', enabled: true },
      { key: 'recommend', title: '为你推荐', enabled: true }
    ] },
  { key: 'noticeBarEnabled', label: '公告栏显示', group: '首页运营', type: 'switch', default: true },
  { key: 'adPositions', label: '首页广告条', group: '首页运营', type: 'json',
    hint: '[{title,url}]，留空则不显示', default: [] },

  { key: 'points_earn_divisor', label: '消费返积分比例（每 N 元 1 分）', group: '商品与交易', type: 'number', default: 10 },
  { key: 'points_use_divisor', label: '积分抵扣比例（每 N 分 1 元）', group: '商品与交易', type: 'number', default: 10 },
  { key: 'points_step', label: '积分使用步长', group: '商品与交易', type: 'number', default: 100 },

  { key: 'memberLevels', label: '会员等级名称', group: '会员与内容', type: 'json', default: {
    1: '普通会员', 2: '银卡会员', 3: '金卡会员', 4: '钻石会员', 5: '至尊会员'
  } },
  { key: 'aboutContent', label: '关于我们正文', group: '会员与内容', type: 'textarea', default: '' }
]

const MAP = new Map(DEFINITIONS.map(d => [d.key, d]))

function definitions() {
  return DEFINITIONS.map(({ key, label, group, type, hint }) => ({ key, label, group, type, hint }))
}

function serialize(def, value) {
  if (!TYPES.includes(def.type)) throw new Error('unsupported config type')
  if (def.type === 'json') {
    if (value === undefined || value === null || value === '') throw new Error(`${def.key} 不能为空`)
    const normalized = typeof value === 'string' ? value : JSON.stringify(value)
    try { JSON.parse(normalized) } catch (e) { throw new Error(`${def.key} 必须是合法 JSON`) }
    return normalized
  }
  if (def.type === 'switch') return String(value === true || value === 'true')
  if (def.type === 'number') {
    const n = Number(value)
    if (!Number.isFinite(n)) throw new Error(`${def.key} 必须是数字`)
    return String(n)
  }
  if (typeof value !== 'string' && value !== undefined && value !== null) throw new Error(`${def.key} 必须是文本`)
  return String(value ?? '')
}

function deserialize(def, raw) {
  if (raw === undefined || raw === null) return def.default
  if (def.type === 'json') {
    try { const v = JSON.parse(raw); return v === null || v === '' ? def.default : v } catch (e) { return def.default }
  }
  if (def.type === 'switch') return raw === 'true'
  if (def.type === 'number') return Number(raw)
  return String(raw)
}

function all(db) {
  const rows = db.all ? db.all('SELECT key,value FROM settings') : db.prepare('SELECT key,value FROM settings').all()
  const stored = new Map(rows.map(r => [r.key, r.value]))
  const result = {}
  for (const def of DEFINITIONS) result[def.key] = deserialize(def, stored.get(def.key))
  return result
}

function save(db, entries) {
  const prepared = []
  for (const [key, value] of Object.entries(entries)) {
    const def = MAP.get(key)
    if (!def) throw Object.assign(new Error('未知配置项'), { code: 'config.unknown_key' })
    prepared.push([key, serialize(def, value)])
  }
  const stmt = db.prepare ? db.prepare('INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at')
    : null
  const now = new Date().toISOString()
  const exec = stmt
    ? pairs => pairs.forEach(([key, value]) => stmt.run(key, value, now))
    : pairs => pairs.forEach(([key, value]) => db.run('INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', key, value, now))
  if (db.transaction) db.transaction(exec)(prepared)
  else exec(prepared)
  return prepared.length
}

module.exports = { DEFINITIONS, MAP, definitions, serialize, deserialize, all, save }

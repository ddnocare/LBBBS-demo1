const path = require('path')

const ROOT = path.join(__dirname, '..')
const env = process.env.NODE_ENV || 'development'
const isProd = env === 'production'

function number(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}
function bool(value, fallback) {
  if (value === undefined || value === '') return fallback
  return ['1', 'true', 'yes', 'on'].indexOf(String(value).toLowerCase()) >= 0
}

const redisUrl = process.env.REDIS_URL || ''
const redisDbMatch = redisUrl.match(/\/(\d+)(?:\?|$)/)
const paySecret = process.env.LB_PAY_SECRET || (isProd ? '' : 'lbbbs-dev-secret')
const corsOrigin = process.env.LB_CORS_ORIGIN || (isProd ? 'http://localhost:9124' : '*')

module.exports = {
  env,
  isProd,
  root: ROOT,
  host: process.env.HOST || '0.0.0.0',
  port: number(process.env.PORT, 9124),
  corsOrigin,
  bodyLimit: number(process.env.LB_BODY_LIMIT, 1024 * 1024),
  sessionTtlMs: number(process.env.LB_SESSION_TTL_MS, 7 * 24 * 3600 * 1000),
  dbPath: process.env.LB_DB_PATH || path.join(ROOT, 'data', 'lbbbs.sqlite'),
  backupDir: process.env.LB_BACKUP_DIR || path.join(ROOT, 'data', 'backups'),
  backupRetention: number(process.env.LB_BACKUP_RETENTION, 7),
  paySecret,
  opsToken: process.env.LB_OPS_TOKEN || '',
  pay: {
    gateway: process.env.LB_PAY_GATEWAY || (isProd ? 'wechat' : 'mock'),
    wechatAppId: process.env.LB_WECHAT_APPID || '',
    mchId: process.env.LB_WECHAT_MCH_ID || '',
    privateKey: process.env.LB_WECHAT_PRIVATE_KEY || '',
    certSerial: process.env.LB_WECHAT_CERT_SERIAL || '',
    wechatPayCert: process.env.LB_WECHAT_PAY_CERT || '',
    apiV3Key: process.env.LB_WECHAT_API_V3_KEY || '',
    notifyUrl: process.env.LB_WECHAT_NOTIFY_URL || ''
  },
  reservationTtlMs: number(process.env.LB_RESERVATION_TTL_MS, 30 * 60 * 1000),
  redis: {
    enabled: !!redisUrl,
    url: redisUrl,
    prefix: process.env.LB_REDIS_PREFIX || 'lbbbs:',
    db: redisDbMatch ? Number(redisDbMatch[1]) : 0
  },
  rateLimit: {
    enabled: bool(process.env.LB_RATE_LIMIT_ENABLED, isProd && !!redisUrl),
    windowMs: number(process.env.LB_RATE_LIMIT_WINDOW_MS, 5 * 60 * 1000),
    max: number(process.env.LB_RATE_LIMIT_MAX, 10)
  },
  loginLimit: {
    windowMs: number(process.env.LB_LOGIN_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    max: number(process.env.LB_LOGIN_LIMIT_MAX, 5)
  },
  accessLog: bool(process.env.LB_ACCESS_LOG, isProd),
  shutdownTimeoutMs: number(process.env.LB_SHUTDOWN_TIMEOUT_MS, 15000),
  rateLimitFailOpen: bool(process.env.LB_RATE_LIMIT_FAIL_OPEN, !isProd),
  metricsEnabled: bool(process.env.LB_METRICS_ENABLED, true)
}

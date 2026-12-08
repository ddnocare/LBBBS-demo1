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

module.exports = {
  env,
  isProd,
  root: ROOT,
  host: process.env.HOST || '0.0.0.0',
  port: number(process.env.PORT, 9124),
  corsOrigin: process.env.LB_CORS_ORIGIN || '*',
  bodyLimit: number(process.env.LB_BODY_LIMIT, 1024 * 1024),
  sessionTtlMs: number(process.env.LB_SESSION_TTL_MS, 7 * 24 * 3600 * 1000),
  dbPath: process.env.LB_DB_PATH || path.join(ROOT, 'data', 'lbbbs.sqlite'),
  backupDir: process.env.LB_BACKUP_DIR || path.join(ROOT, 'data', 'backups'),
  paySecret: process.env.LB_PAY_SECRET || 'lbbbs-demo-secret',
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
  }
}

const { DatabaseSync } = require('node:sqlite')
const path = require('path')
const fs = require('fs')
const DATA = require('../data/data.js')
const config = require('./config.js')
const { hashPassword, isHashed } = require('./password.js')

const DB_PATH = config.dbPath
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
fs.mkdirSync(config.backupDir, { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column)
}
function ensureColumn(table, column, definition) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
}

const MIGRATIONS = [
  {
    version: 1,
    name: 'legacy-columns',
    up() {
      ensureColumn('orders', 'coupon_id', 'INTEGER')
      ensureColumn('orders', 'coupon_discount', 'REAL NOT NULL DEFAULT 0')
      ensureColumn('orders', 'points_used', 'INTEGER NOT NULL DEFAULT 0')
      ensureColumn('orders', 'points_discount', 'REAL NOT NULL DEFAULT 0')
      ensureColumn('orders', 'points_earned', 'INTEGER NOT NULL DEFAULT 0')
      ensureColumn('orders', 'points_awarded', 'INTEGER NOT NULL DEFAULT 0')
      ensureColumn('products', 'category_code', "TEXT NOT NULL DEFAULT 'desk'")
      ensureColumn('products', 'detail', 'TEXT')
      ensureColumn('products', 'images', 'TEXT')
      ensureColumn('reviews', 'status', "TEXT NOT NULL DEFAULT 'PUBLISHED'")
      ensureColumn('messages', 'kind', "TEXT NOT NULL DEFAULT 'system'")
      ensureColumn('messages', 'deleted_at', 'TEXT')
      ensureColumn('inquiries', 'reply', 'TEXT')
      ensureColumn('inquiries', 'reply_by', 'TEXT')
      ensureColumn('inquiries', 'replied_at', 'TEXT')
      ensureColumn('inquiries', 'status', "TEXT NOT NULL DEFAULT 'OPEN'")
      ensureColumn('sms_codes', 'attempts', 'INTEGER NOT NULL DEFAULT 0')
      ensureColumn('inquiries', 'merchant_id', "TEXT NOT NULL DEFAULT 'M001'")
    }
  },
  {
    version: 2,
    name: 'query-indexes',
    up() {
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id,created_at);
        CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
        CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages(recipient_role,recipient_id,read,deleted_at);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
        CREATE INDEX IF NOT EXISTS idx_reviews_code ON reviews(code,status);
        CREATE INDEX IF NOT EXISTS idx_content_kind ON content_items(kind,status);
        CREATE INDEX IF NOT EXISTS idx_after_sales_customer ON after_sales(customer_id,status);
        CREATE INDEX IF NOT EXISTS idx_after_sales_merchant ON after_sales(merchant_id,status);
        CREATE INDEX IF NOT EXISTS idx_order_items_no ON order_items(order_no);
        CREATE INDEX IF NOT EXISTS idx_order_items_code ON order_items(code);
        CREATE INDEX IF NOT EXISTS idx_cart_account ON cart_items(account_id);
        CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_no,status);
        CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id,id);
        CREATE INDEX IF NOT EXISTS idx_chat_sessions_merchant ON chat_sessions(merchant_id,status);
        CREATE INDEX IF NOT EXISTS idx_coupons_account_status ON coupons(account_id,status);
        CREATE INDEX IF NOT EXISTS idx_point_ledger_account ON point_ledger(account_id);
        CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id,status);
        CREATE INDEX IF NOT EXISTS idx_inquiries_merchant ON inquiries(merchant_id,status);
        CREATE INDEX IF NOT EXISTS idx_orders_merchant ON orders(merchant_id,created_at);
      `)
    }
  },
  {
    version: 3,
    name: 'stock-reservations-and-payment-uniqueness',
    up() {
      ensureColumn('products', 'reserved', 'INTEGER NOT NULL DEFAULT 0')
      db.exec(`
        CREATE TABLE IF NOT EXISTS stock_reservations (
          order_no TEXT NOT NULL, code TEXT NOT NULL, qty INTEGER NOT NULL,
          expires_at TEXT NOT NULL, released INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (order_no, code)
        );
        CREATE INDEX IF NOT EXISTS idx_stock_reservations_expiry ON stock_reservations(expires_at,released);
        CREATE INDEX IF NOT EXISTS idx_stock_reservations_order ON stock_reservations(order_no,released);
      `)
      db.exec(`DELETE FROM payments WHERE status='待支付' AND payment_id NOT IN
        (SELECT MAX(payment_id) FROM payments WHERE status='待支付' GROUP BY order_no)`)
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_pending_unique ON payments(order_no) WHERE status='待支付'`)
    }
  },
  {
    version: 4,
    name: 'fix-pending-payment-unique-index',
    up() {
      db.exec('DROP INDEX IF EXISTS idx_payments_pending_unique')
      db.exec(`DELETE FROM payments WHERE status='待支付' AND payment_id NOT IN
        (SELECT MAX(payment_id) FROM payments WHERE status='待支付' GROUP BY order_no)`)
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_pending_unique ON payments(order_no) WHERE status='待支付'`)
    }
  },
  {
    version: 5,
    name: 'hash-sms-codes',
    up() {
      ensureColumn('sms_codes', 'code_hash', 'TEXT')
      db.exec("UPDATE sms_codes SET code='' WHERE code_hash IS NOT NULL AND code_hash<>''")
    }
  }
]

function schemaVersion() {
  return db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM schema_migrations').get().v
}

function migrationList() {
  return db.prepare('SELECT version,name,applied_at FROM schema_migrations ORDER BY version').all()
}

function migrate() {
  const current = schemaVersion()
  for (const migration of MIGRATIONS.filter(m => m.version > current)) {
    db.exec('BEGIN')
    try {
      migration.up()
      db.prepare('INSERT INTO schema_migrations (version,name,applied_at) VALUES (?,?,?)')
        .run(migration.version, migration.name, new Date().toISOString())
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
}

function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      code TEXT PRIMARY KEY, name TEXT NOT NULL, price REAL NOT NULL, material TEXT,
      size TEXT, chip TEXT, tag TEXT, img TEXT, color TEXT, stock INTEGER NOT NULL,
      sales INTEGER NOT NULL, rating TEXT, desc TEXT, active INTEGER NOT NULL DEFAULT 1,
      category_code TEXT NOT NULL DEFAULT 'desk', detail TEXT, images TEXT
    );
    CREATE TABLE IF NOT EXISTS categories (
      code TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE',
      sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS after_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT NOT NULL, customer_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL, reason TEXT, status TEXT NOT NULL DEFAULT 'PENDING',
      reply TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, phone TEXT UNIQUE,
      openid TEXT UNIQUE, name TEXT NOT NULL, role TEXT NOT NULL, merchant_id TEXT,
      password TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, account_id INTEGER NOT NULL, role TEXT NOT NULL,
      merchant_id TEXT, expires_at TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS orders (
      no TEXT PRIMARY KEY, customer_id TEXT NOT NULL, merchant_id TEXT NOT NULL,
      subtotal REAL NOT NULL, discount REAL NOT NULL, total REAL NOT NULL,
      status TEXT NOT NULL, address TEXT NOT NULL, pay TEXT NOT NULL, remark TEXT,
      coupon TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, order_no TEXT NOT NULL,
      code TEXT NOT NULL, name TEXT NOT NULL, qty INTEGER NOT NULL,
      color TEXT NOT NULL, price REAL NOT NULL, img TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_role TEXT NOT NULL,
      recipient_id TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      link TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'system', deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id TEXT, text TEXT NOT NULL,
      source TEXT NOT NULL, handled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      reply TEXT, reply_by TEXT, replied_at TEXT, status TEXT NOT NULL DEFAULT 'OPEN',
      merchant_id TEXT NOT NULL DEFAULT 'M001'
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL,
      detail TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (
      payment_id TEXT PRIMARY KEY, order_no TEXT NOT NULL, amount REAL NOT NULL,
      channel TEXT NOT NULL, status TEXT NOT NULL, signature TEXT NOT NULL,
      paid_at TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS addresses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, name TEXT NOT NULL,
      phone TEXT NOT NULL, detail TEXT NOT NULL, is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, code TEXT NOT NULL,
      created_at TEXT NOT NULL, UNIQUE(account_id, code)
    );
    CREATE TABLE IF NOT EXISTS footprints (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, code TEXT NOT NULL,
      viewed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, keyword TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, code TEXT NOT NULL,
      qty INTEGER NOT NULL, color TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, UNIQUE(account_id, code)
    );
    CREATE TABLE IF NOT EXISTS point_accounts (
      account_id TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0,
      total_earned INTEGER NOT NULL DEFAULT 0, total_spent INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS point_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, delta INTEGER NOT NULL,
      reason TEXT NOT NULL, biz_no TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT NOT NULL, code TEXT NOT NULL,
      name TEXT NOT NULL, threshold REAL NOT NULL, value REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'UNUSED', expires_at TEXT, used_order_no TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS chat_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id TEXT NOT NULL, merchant_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN', last_message_at TEXT NOT NULL,
      created_at TEXT NOT NULL, closed_at TEXT, rating INTEGER
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL,
      sender_role TEXT NOT NULL, sender_id TEXT NOT NULL, content TEXT NOT NULL,
      product_code TEXT, read_at TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, author_id TEXT, author_name TEXT NOT NULL,
      cat TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, product_code TEXT,
      status TEXT NOT NULL DEFAULT 'PUBLISHED', likes INTEGER NOT NULL DEFAULT 0,
      comment_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, author_id TEXT,
      author_name TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PUBLISHED',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS post_likes (
      post_id INTEGER NOT NULL, account_id TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, account_id)
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT, code TEXT NOT NULL,
      author_name TEXT NOT NULL, rating INTEGER NOT NULL, title TEXT NOT NULL,
      body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'PUBLISHED', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS content_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_key TEXT NOT NULL,
      title TEXT NOT NULL, body TEXT, img TEXT, extra TEXT, status TEXT NOT NULL DEFAULT 'ACTIVE',
      sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE(kind, item_key)
    );
    CREATE TABLE IF NOT EXISTS sms_codes (
      phone TEXT PRIMARY KEY, code TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
      attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL
    );
  `)

  migrate()

  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get()
  if (count.n === 0) {
    const ins = db.prepare(`INSERT INTO products
      (code,name,price,material,size,chip,tag,img,color,stock,sales,rating,desc)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    const all = Object.values(DATA.PRODUCTS).flat()
    db.exec('BEGIN')
    all.forEach(p => ins.run(p.code, p.name, p.price, p.material, p.size, p.chip, p.tag,
      p.img, p.color, p.stock, p.sales, p.rating, p.desc))
    db.exec('COMMIT')
  }

  const merchants = db.prepare("SELECT COUNT(*) AS n FROM accounts WHERE role='merchant'").get()
  if (merchants.n === 0) {
    db.prepare(`INSERT INTO accounts (kind,phone,name,role,merchant_id,password,created_at)
      VALUES ('merchant','13800000000','萝卜家居','merchant','M001',?,?)`)
      .run(hashPassword('123456'), new Date().toISOString())
  }
  const legacyPasswords = db.prepare("SELECT id,phone,password FROM accounts WHERE role='merchant' AND password IS NOT NULL").all()
  legacyPasswords.forEach(a => {
    if (!isHashed(a.password)) {
      const source = a.phone === '13800000000' ? '123456' : a.password
      db.prepare('UPDATE accounts SET password=? WHERE id=?').run(hashPassword(source), a.id)
    }
  })

  const contentCount = db.prepare('SELECT COUNT(*) AS n FROM content_items').get()
  if (contentCount.n === 0) {
    const now = new Date().toISOString()
    const ins = db.prepare(`INSERT INTO content_items
      (kind,item_key,title,body,img,extra,status,sort,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`)
    db.exec('BEGIN')
    DATA.CASES.forEach((c, i) => ins.run('case', String(i), c.title, c.desc, c.img,
      JSON.stringify({ place: c.place, cat: c.cat, material: c.material, product: c.product }), 'ACTIVE', i, now, now))
    ;[
      '萝卜BBS 家具图册持续更新，新增 12 款原木设计',
      '本周社区话题榜：实木餐桌选购避坑指南',
      '预约上门量尺服务已开放，提交后 24 小时内联系'
    ].forEach((n, i) => ins.run('notice', String(i), '公告与动态', n, '', '{}', 'ACTIVE', i, now, now))
    Object.keys(DATA.MATERIALS).forEach((k, i) => {
      const m = DATA.MATERIALS[k]
      ins.run('material', k, k, m.en, '/assets/material.jpg', JSON.stringify(m.faqs), 'ACTIVE', i, now, now)
    })
    db.exec('COMMIT')
  }

  const categoryCount = db.prepare('SELECT COUNT(*) AS n FROM categories').get()
  if (categoryCount.n === 0) {
    const nowAt = new Date().toISOString()
    const ins = db.prepare(`INSERT INTO categories (code,name,icon,status,sort,created_at,updated_at)
      VALUES (?,?,?,'ACTIVE',?,?,?)`)
    ;['desk', 'round', 'chair', 'cabinet', 'bed'].forEach((k, i) => {
      ins.run(k, DATA.TITLES[k] || k, '', i, nowAt, nowAt)
    })
    db.prepare("UPDATE products SET category_code='desk' WHERE substr(code,1,1)='Z'").run()
    db.prepare("UPDATE products SET category_code='round' WHERE substr(code,1,1)='Y'").run()
    db.prepare("UPDATE products SET category_code='chair' WHERE substr(code,1,1)='C'").run()
    db.prepare("UPDATE products SET category_code='cabinet' WHERE substr(code,1,1)='G'").run()
    db.prepare("UPDATE products SET category_code='bed' WHERE substr(code,1,1)='B'").run()
  }
  const bannerCount = db.prepare("SELECT COUNT(*) AS n FROM content_items WHERE kind='banner'").get()
  if (bannerCount.n === 0) {
    const nowAt = new Date().toISOString()
    db.prepare(`INSERT INTO content_items (kind,item_key,title,body,img,extra,status,sort,created_at,updated_at)
      VALUES ('banner','home','把木头的温度带回日常','原木家具、真实案例与生活方式内容，在这里一起被认真记录。','/assets/banner.jpg',?,'ACTIVE',0,?,?)`)
      .run(JSON.stringify({ cta: '开始逛家具', link: 'category' }), nowAt, nowAt)
  }

  const settingIns = db.prepare('INSERT OR IGNORE INTO settings (key,value,updated_at) VALUES (?,?,?)')
  const settingNow = new Date().toISOString()
  settingIns.run('points_earn_divisor', '10', settingNow)
  settingIns.run('points_use_divisor', '10', settingNow)
  settingIns.run('points_step', '100', settingNow)

  const postCount = db.prepare('SELECT COUNT(*) AS n FROM posts').get()
  if (postCount.n === 0) {
    const now = new Date().toISOString()
    const ins = db.prepare(`INSERT INTO posts
      (author_id,author_name,cat,title,body,product_code,status,likes,comment_count,created_at,updated_at)
      VALUES (?,?,?,?,?,?,'PUBLISHED',?,?,?,?)`)
    db.exec('BEGIN')
    DATA.POSTS.forEach(p => ins.run(null, p.author, p.cat, p.title, p.body, p.product, p.likes, p.comments, now, now))
    db.exec('COMMIT')
  }

  const reviewCount = db.prepare('SELECT COUNT(*) AS n FROM reviews').get()
  if (reviewCount.n === 0) {
    const now = new Date().toISOString()
    const ins = db.prepare(`INSERT INTO reviews
      (account_id,code,author_name,rating,title,body,status,created_at)
      VALUES (NULL,?,?,?,?,?,'PUBLISHED',?)`)
    const seeded = DATA.reviews('')
    db.exec('BEGIN')
    Object.values(DATA.PRODUCTS).flat().forEach(p => {
      seeded.forEach(r => ins.run(p.code, r.author, r.rating, r.title, r.body, now))
    })
    db.exec('COMMIT')
  }
}

function all(sql, ...args) { return db.prepare(sql).all(...args) }
function get(sql, ...args) { return db.prepare(sql).get(...args) }
function run(sql, ...args) { return db.prepare(sql).run(...args) }
function tx(fn) {
  db.exec('BEGIN')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
function releaseReservations(orderNo) {
  const rows = all('SELECT code,qty FROM stock_reservations WHERE order_no=? AND released=0', orderNo)
  rows.forEach(r => {
    run('UPDATE products SET reserved=MAX(0,reserved-?) WHERE code=?', r.qty, r.code)
    run('UPDATE stock_reservations SET released=1 WHERE order_no=? AND code=? AND released=0', orderNo, r.code)
  })
  return rows.length
}
function releaseExpiredReservations() {
  const rows = all('SELECT order_no FROM stock_reservations WHERE released=0 AND expires_at<=?', new Date().toISOString())
  const orders = [...new Set(rows.map(r => r.order_no))]
  orders.forEach(orderNo => {
    tx(() => {
      releaseReservations(orderNo)
      run("UPDATE orders SET status='CANCELED' WHERE no=? AND status='UNPAID'", orderNo)
    })
  })
  return orders.length
}
function health() {
  const check = db.prepare('PRAGMA quick_check').get()
  const ok = !check || Object.values(check)[0] === 'ok'
  return {
    ok,
    tables: db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n,
    size: fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0,
    schema: { version: schemaVersion(), applied: migrationList().length }
  }
}
function backup(name) {
  fs.mkdirSync(config.backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = path.join(config.backupDir, `${String(name || 'lbbbs').replace(/[^a-zA-Z0-9_-]/g, '')}-${stamp}.sqlite`)
  const escaped = file.replace(/'/g, "''")
  try { db.exec(`VACUUM INTO '${escaped}'`) } catch (e) {
    const tmp = file + '.tmp'
    fs.copyFileSync(DB_PATH, tmp)
    fs.renameSync(tmp, file)
  }
  const backups = fs.readdirSync(config.backupDir)
    .filter(f => f.endsWith('.sqlite') && !f.endsWith('.tmp'))
    .sort()
  while (backups.length > config.backupRetention) {
    try { fs.unlinkSync(path.join(config.backupDir, backups.shift())) } catch (e) {}
  }
  return path.basename(file)
}
let closed = false
function close() { if (!closed) { db.close(); closed = true } }

module.exports = { db, init, migrate, schemaVersion, migrationList, all, get, run, tx, releaseReservations, releaseExpiredReservations, health, backup, close, DB_PATH }

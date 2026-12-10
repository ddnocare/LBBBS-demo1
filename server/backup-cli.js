const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const config = require('./config.js')

function fail(message) {
  console.error('[backup] ' + message)
  process.exitCode = 1
  throw new Error(message)
}

function integrity(file) {
  if (!fs.existsSync(file)) fail('文件不存在: ' + file)
  const db = new DatabaseSync(file)
  try {
    const row = db.prepare('PRAGMA integrity_check').get()
    const value = row && Object.values(row)[0]
    if (value !== 'ok') fail('文件完整性校验失败: ' + file + ' -> ' + value)
  } finally {
    try { db.close() } catch (e) {}
  }
}

function vacuumTo(dbPath, file) {
  const db = new DatabaseSync(dbPath)
  try {
    const escaped = file.replace(/'/g, "''")
    db.exec(`VACUUM INTO '${escaped}'`)
  } finally {
    try { db.close() } catch (e) {}
  }
  integrity(file)
}

function rotate(backupDir, retention) {
  const files = fs.readdirSync(backupDir)
    .filter(f => f.endsWith('.sqlite') && !f.endsWith('.tmp') && !f.startsWith('.drill-'))
    .sort()
  while (files.length > retention) {
    try { fs.unlinkSync(path.join(backupDir, files.shift())) } catch (e) {}
  }
}

function createBackup(dbPath, backupDir, name, retention) {
  if (!fs.existsSync(dbPath)) fail('数据库不存在: ' + dbPath)
  fs.mkdirSync(backupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const safeName = String(name || 'lbbbs').replace(/[^a-zA-Z0-9_-]/g, '') || 'lbbbs'
  const file = path.join(backupDir, `${safeName}-${stamp}.sqlite`)
  vacuumTo(dbPath, file)
  rotate(backupDir, retention)
  return file
}

function resolveBackup(file, backupDir) {
  const candidate = path.isAbsolute(file) ? path.resolve(file) : path.resolve(backupDir, path.basename(file))
  const base = path.resolve(backupDir)
  if (candidate !== base && !candidate.startsWith(base + path.sep)) fail('备份文件必须位于备份目录内')
  if (!fs.existsSync(candidate)) fail('备份文件不存在: ' + candidate)
  return candidate
}

function restoreBackup(file, dbPath, backupDir) {
  const source = resolveBackup(file, backupDir)
  integrity(source)
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  if (fs.existsSync(dbPath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const safety = path.join(backupDir, path.basename(dbPath) + '.pre-restore-' + stamp)
    fs.mkdirSync(path.dirname(safety), { recursive: true })
    fs.copyFileSync(dbPath, safety)
    console.log('[backup] 已保留恢复前快照: ' + path.basename(safety))
  }
  const tmp = dbPath + '.restore-tmp'
  fs.copyFileSync(source, tmp)
  fs.renameSync(tmp, dbPath)
  for (const suffix of ['-wal', '-shm']) {
    try { fs.unlinkSync(dbPath + suffix) } catch (e) {}
  }
  integrity(dbPath)
  console.log('[backup] 恢复完成: ' + dbPath)
}

function drill() {
  const root = path.join(config.backupDir, '.drill-' + Date.now())
  const dbPath = path.join(root, 'drill.sqlite')
  const backupDir = path.join(root, 'backups')
  fs.mkdirSync(backupDir, { recursive: true })
  try {
    const db = new DatabaseSync(dbPath)
    db.exec('CREATE TABLE drill_marker (id INTEGER PRIMARY KEY, value TEXT NOT NULL)')
    db.prepare('INSERT INTO drill_marker (id,value) VALUES (1,?)').run('restore-drill-ok')
    const backupFile = createBackup(dbPath, backupDir, 'drill', 3)
    db.prepare("UPDATE drill_marker SET value='broken' WHERE id=1").run()
    db.prepare("INSERT INTO drill_marker (id,value) VALUES (2,'extra')").run()
    db.close()
    restoreBackup(backupFile, dbPath, backupDir)
    const verify = new DatabaseSync(dbPath)
    const row = verify.prepare('SELECT value FROM drill_marker WHERE id=1').get()
    const count = verify.prepare('SELECT COUNT(*) AS n FROM drill_marker').get().n
    verify.close()
    if (!row || row.value !== 'restore-drill-ok' || count !== 1) fail('恢复演练数据校验失败')
    console.log('restore-drill-ok')
  } finally {
    try { fs.rmSync(root, { recursive: true, force: true }) } catch (e) {}
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  const dbPath = process.env.LB_DB_PATH || config.dbPath
  const backupDir = process.env.LB_BACKUP_DIR || config.backupDir
  if (command === 'create') {
    const file = createBackup(dbPath, backupDir, args[0], config.backupRetention)
    console.log(path.basename(file))
  } else if (command === 'restore') {
    if (!args[0]) fail('用法: node server/backup-cli.js restore <备份文件名>')
    restoreBackup(args[0], dbPath, backupDir)
  } else if (command === 'verify') {
    if (!args[0]) fail('用法: node server/backup-cli.js verify <备份文件名>')
    const file = resolveBackup(args[0], backupDir)
    integrity(file)
    console.log('backup-ok')
  } else if (command === 'drill') {
    drill()
  } else {
    fail('用法: node server/backup-cli.js <create|restore|verify|drill>')
  }
}

main().catch(() => { process.exitCode = 1 })

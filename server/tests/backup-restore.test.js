const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('child_process')
const path = require('path')
const fs = require('fs')

const ROOT = path.join(__dirname, '..', '..')
const DRILL_TMP = path.join(__dirname, 'backup-drill-tmp')
const RESTORE_TMP = path.join(__dirname, 'backup-restore-tmp')

function run(args, tmp) {
  return spawnSync(process.execPath, ['--experimental-sqlite', 'server/backup-cli.js', ...args], {
    cwd: ROOT,
    env: { ...process.env, LB_DB_PATH: path.join(tmp, 'app.sqlite'), LB_BACKUP_DIR: path.join(tmp, 'backups') },
    encoding: 'utf8', timeout: 15000
  })
}

test('backup restore drill verifies data can be restored', () => {
  try { fs.rmSync(DRILL_TMP, { recursive: true, force: true }) } catch (e) {}
  const r = run(['drill'], DRILL_TMP)
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /restore-drill-ok/)
  try { fs.rmSync(DRILL_TMP, { recursive: true, force: true }) } catch (e) {}
})

test('restore refuses backup files outside the backup directory', () => {
  try { fs.rmSync(RESTORE_TMP, { recursive: true, force: true }) } catch (e) {}
  fs.mkdirSync(RESTORE_TMP, { recursive: true })
  const outside = path.join(RESTORE_TMP, 'outside.sqlite')
  fs.writeFileSync(outside, '')
  const r = run(['restore', outside], RESTORE_TMP)
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stderr, /备份文件必须位于备份目录内/)
  try { fs.rmSync(RESTORE_TMP, { recursive: true, force: true }) } catch (e) {}
})

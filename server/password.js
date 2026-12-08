const crypto = require('node:crypto')

const PREFIX = 'pbkdf2'
const ITERATIONS = 20000
const KEY_LENGTH = 32

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.pbkdf2Sync(String(password || ''), salt, ITERATIONS, KEY_LENGTH, 'sha256').toString('hex')
  return `${PREFIX}$${salt}$${hash}`
}

function isHashed(value) {
  return typeof value === 'string' && value.startsWith(PREFIX + '$')
}

function verifyPassword(password, stored) {
  if (!stored) return false
  if (!isHashed(stored)) return String(password || '') === String(stored)
  const parts = String(stored).split('$')
  if (parts.length !== 3) return false
  const expected = Buffer.from(parts[2], 'hex')
  const actual = crypto.pbkdf2Sync(String(password || ''), parts[1], ITERATIONS, expected.length, 'sha256')
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}

module.exports = { hashPassword, isHashed, verifyPassword }

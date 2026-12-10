const KEY = 'lb-config'

function all() {
  try {
    const app = getApp()
    if (app && app.globalData && app.globalData.config) return app.globalData.config
  } catch (e) {}
  try { return wx.getStorageSync(KEY) || {} } catch (e) { return {} }
}

function get(key, fallback) {
  const config = all()
  return Object.prototype.hasOwnProperty.call(config, key) ? config[key] : fallback
}

module.exports = { all, get }

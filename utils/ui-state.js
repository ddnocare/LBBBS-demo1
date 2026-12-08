const TEXT = {
  loading: '加载中…',
  error: '加载失败，请重试',
  empty: '暂无数据',
  ready: ''
}

function setStatus(page, status, message) {
  page.setData({ status, statusText: message || TEXT[status] || '' })
}

function retry(page) {
  if (typeof page.refresh === 'function') return page.refresh()
  if (typeof page.load === 'function') return page.load()
  if (typeof page.loadServer === 'function') return page.loadServer()
  if (typeof page.onShow === 'function') return page.onShow()
}

module.exports = { TEXT, setStatus, retry }

(function () {
  function esc(value) {
    return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c])
  }

  function statusPill(status) {
    const map = {
      PUBLISHED: ['ui-pill--success', '已发布'],
      HIDDEN: ['ui-pill--danger', '已隐藏'],
      ACTIVE: ['ui-pill--success', '启用'],
      REPLIED: ['ui-pill--success', '已回复'],
      CLOSED: ['ui-pill--warning', '已关闭'],
      CANCELED: ['ui-pill--warning', '已作废'],
      PROCESSING: ['ui-pill--warning', '处理中'],
      DONE: ['ui-pill--success', '已完成'],
      REJECTED: ['ui-pill--danger', '已拒绝'],
      OPEN: ['ui-pill--warning', '待处理']
    }
    const item = map[status] || ['ui-pill', esc(status)]
    return `<span class="ui-pill ${item[0]}">${item[1]}</span>`
  }

  function openDialog(options) {
    const wrap = document.createElement('div')
    wrap.className = 'admin-dialog'
    wrap.innerHTML = `<div class="admin-dialog-mask"></div>
      <div class="admin-dialog-card">
        <h3>${esc(options.title)}</h3>
        <textarea id="adminDialogInput" placeholder="${esc(options.placeholder)}">${esc(options.value)}</textarea>
        <div><button class="ui-btn ui-btn--ghost" data-act="cancel">取消</button><button class="ui-btn ui-btn--primary" data-act="ok">确认</button></div>
      </div>`
    document.body.appendChild(wrap)
    wrap.querySelector('[data-act=cancel]').onclick = () => wrap.remove()
    wrap.querySelector('[data-act=ok]').onclick = () => {
      const value = wrap.querySelector('#adminDialogInput').value.trim()
      wrap.remove()
      options.onConfirm(value)
    }
  }

  function openDrawer(html) {
    const wrap = document.createElement('div')
    wrap.className = 'admin-drawer'
    wrap.innerHTML = `<div class="admin-drawer-mask" data-act="close"></div><aside class="admin-drawer-panel">${html}</aside>`
    wrap.querySelector('[data-act=close]').onclick = () => wrap.remove()
    document.body.appendChild(wrap)
    return wrap
  }

  function filterBar(items, active, dataKey) {
    return `<div class="filters">${items.map(i => `<button data-${dataKey}="${esc(i.key)}" class="${active === i.key ? 'on' : ''}">${esc(i.name)}</button>`).join('')}</div>`
  }

  function listToolbar(filters, active, dataKey, sorts, activeSort) {
    const buttons = (filters || []).map(i => `<button data-${dataKey}="${esc(i.key)}" class="${active === i.key ? 'on' : ''}">${esc(i.name)}</button>`).join('')
    const select = sorts && sorts.length ? `<select data-sort-key="${dataKey}">${sorts.map(s => `<option value="${esc(s.key)}" ${activeSort === s.key ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''
    return `<div class="filters">${buttons}${select}</div>`
  }

  function listState(type, message) {
    if (type === 'loading') return '<div class="empty">加载中…</div>'
    if (type === 'error') return `<div class="empty">加载失败：${esc(message || '请稍后重试')}<br/><button data-act="retry">重试</button></div>`
    return `<div class="empty">${esc(message || '暂无数据')}</div>`
  }

  function pager(current, total, dataKey) {
    if (total <= 1) return ''
    return `<div class="pager"><span>第 ${current} / ${total} 页</span><button data-${dataKey}="prev" ${current <= 1 ? 'disabled' : ''}>上一页</button><button data-${dataKey}="next" ${current >= total ? 'disabled' : ''}>下一页</button></div>`
  }

  window.AdminUI = { esc, statusPill, openDialog, openDrawer, filterBar, listToolbar, listState, pager }
})()

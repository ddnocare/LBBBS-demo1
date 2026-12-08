(function () {
  function LBIcon(name, className) {
    return `<svg class="ui-icon ${className || ''}" aria-hidden="true"><use href="icons.svg#i-${name}"></use></svg>`
  }
  window.LBIcon = LBIcon
})()

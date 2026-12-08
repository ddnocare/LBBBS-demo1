(function () {
  const KEY = 'luobo-bbs-v1'

  const defaults = {
    cart: {},
    favorites: [],
    inquiries: [],
    comments: {}, reviews: {},
    orders: [],
    addresses: [],
    messages: [
      { id: 1, title: '欢迎来到萝卜BBS', body: '你的询价和订单状态会在这里通知你。', time: '刚刚', read: false }
    ],
    service: [], searchHistory: [], footprints: [],
    coupons: [{ id:'C1', name:'满3000减200', threshold:3000, value:200 }, { id:'C2', name:'满1000减80', threshold:1000, value:80 }],
    points: 0, serviceRating: 0,
    posts: null,
    user: null,
    logged: false,
    nickname: '萝卜用户',
    notify: true
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY)
      if (!raw) return null
      return Object.assign({}, defaults, JSON.parse(raw))
    } catch (e) { return null }
  }

  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, defaults, data))) } catch (e) {}
  }

  function clear() { localStorage.removeItem(KEY) }

  window.LBStore = { defaults, load, save, clear, KEY }
})()

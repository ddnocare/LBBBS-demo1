(function () {
  const TITLES = { desk: '桌子类', round: '圆桌类', chair: '椅类', cabinet: '柜类', bed: '床类' }
  const CHIPS = ['橡木桌', '其他定制类桌', '黑胡桃桌', '洞石桌']
  const MATERIAL_LIST = ['全部材质', '白橡木', '北美胡桃', '缅甸柚木', '红橡木']

  const IMG = ['table-oak.jpg', 'table-round.jpg', 'chair.jpg', 'cabinet.jpg', 'bed.jpg', 'stool.jpg', 'coffee.jpg']
  const LIFE = ['case1.jpg', 'case2.jpg', 'case3.jpg', 'case4.jpg', 'case5.jpg', 'case6.jpg']
  const CATEGORY_IMG = {
    desk: ['table-oak.jpg', 'table-oak.jpg', 'table-round.jpg', 'table-oak.jpg', 'coffee.jpg', 'table-oak.jpg', 'table-oak.jpg', 'table-oak.jpg', 'table-oak.jpg', 'table-round.jpg', 'table-oak.jpg', 'table-oak.jpg'],
    round: ['table-round.jpg', 'table-round.jpg', 'table-round.jpg', 'table-round.jpg', 'coffee.jpg', 'table-round.jpg', 'table-round.jpg', 'table-round.jpg', 'table-round.jpg', 'table-round.jpg', 'stool.jpg', 'table-round.jpg'],
    chair: ['chair.jpg', 'chair.jpg', 'stool.jpg', 'chair.jpg', 'chair.jpg', 'stool.jpg', 'chair.jpg', 'chair.jpg', 'chair.jpg', 'chair.jpg', 'stool.jpg', 'chair.jpg'],
    cabinet: ['cabinet.jpg', 'cabinet.jpg', 'cabinet.jpg', 'coffee.jpg', 'cabinet.jpg', 'cabinet.jpg', 'cabinet.jpg', 'cabinet.jpg', 'cabinet.jpg', 'cabinet.jpg', 'coffee.jpg', 'cabinet.jpg'],
    bed: ['bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg', 'bed.jpg']
  }

  function make(category, prefix, defs) {
    return defs.map((d, i) => {
      const code = prefix + String(101 + i)
      const [name, price, material, size, chip, tag] = d
      const primary = (CATEGORY_IMG[category] && CATEGORY_IMG[category][i]) || IMG[i % IMG.length]
      return {
        code, name, price, material, size, chip, tag,
        img: primary,
        gallery: [primary, IMG[(i + 1) % IMG.length], LIFE[i % LIFE.length]],
        color: ['原木色', '浅胡桃', '深胡桃', '哑光黑'][i % 4],
        stock: 3 + (i * 7) % 26,
        sales: 18 + (i * 13) % 160,
        rating: (4.4 + ((i * 3) % 6) / 10).toFixed(1),
        desc: `${name}选用${material}制作，保留天然木纹与触感。${tag}设计，适合现代简约、侘寂与自然风格空间。支持尺寸与涂装定制，具体方案以客服确认为准。`
      }
    })
  }

  const PRODUCTS = {
    desk: make('desk', 'Z', [
      ['橡木长桌', 3280, '白橡木', '160×80×75cm', '橡木桌', '经典直边'],
      ['胡桃木长桌', 4280, '北美胡桃', '180×90×75cm', '黑胡桃桌', '整板拼接'],
      ['柚木伸缩长桌', 3980, '缅甸柚木', '160×80×75cm', '洞石桌', '可伸缩'],
      ['红橡工作桌', 2680, '红橡木', '150×75×75cm', '其他定制类桌', '工作友好'],
      ['窄边餐桌', 2880, '白橡木', '140×70×75cm', '橡木桌', '小户型'],
      ['岛台一体桌', 5680, '北美胡桃', '200×90×75cm', '黑胡桃桌', '岛台一体'],
      ['圆角长桌', 3580, '白橡木', '170×85×75cm', '橡木桌', '圆角安全'],
      ['大师样板桌', 6280, '缅甸柚木', '220×100×75cm', '洞石桌', '限量款'],
      ['折叠长桌', 2280, '红橡木', '140×75×75cm', '其他定制类桌', '可折叠'],
      ['榫卯餐桌', 4680, '北美胡桃', '190×90×75cm', '黑胡桃桌', '传统榫卯'],
      ['儿童学习桌', 1680, '白橡木', '120×60×75cm', '橡木桌', '成长型'],
      ['户外柚木桌', 3180, '缅甸柚木', '160×80×75cm', '洞石桌', '户外耐候']
    ]),
    round: make('round', 'Y', [
      ['橡木圆桌', 2580, '白橡木', 'Φ120×75cm', '橡木桌', '围坐友好'],
      ['胡桃圆桌', 3680, '北美胡桃', 'Φ135×75cm', '黑胡桃桌', '整板拼接'],
      ['柚木圆桌', 3280, '缅甸柚木', 'Φ120×75cm', '洞石桌', '温润耐用'],
      ['小户型圆桌', 1980, '红橡木', 'Φ90×75cm', '其他定制类桌', '小户型'],
      ['可伸缩圆桌', 4280, '白橡木', 'Φ120-150cm', '橡木桌', '可伸缩'],
      ['轻奢圆桌', 4980, '北美胡桃', 'Φ150×75cm', '黑胡桃桌', '轻奢款'],
      ['吧台圆桌', 1880, '红橡木', 'Φ80×105cm', '其他定制类桌', '吧台高度'],
      ['户外圆桌', 2880, '缅甸柚木', 'Φ110×75cm', '洞石桌', '户外耐候']
    ]),
    chair: make('chair', 'C', [
      ['橡木餐椅', 880, '白橡木', '45×50×80cm', '橡木桌', '经典款'],
      ['胡桃木餐椅', 1180, '北美胡桃', '46×52×80cm', '黑胡桃桌', '软包可选'],
      ['柚木休闲椅', 1380, '缅甸柚木', '52×55×78cm', '洞石桌', '休闲款'],
      ['红橡扶手椅', 980, '红橡木', '55×55×82cm', '其他定制类桌', '扶手设计'],
      ['藤编餐椅', 1080, '白橡木', '46×50×80cm', '橡木桌', '藤编靠背'],
      ['曲木椅', 1280, '北美胡桃', '48×52×78cm', '黑胡桃桌', '一体弯曲'],
      ['儿童椅', 680, '白橡木', '36×38×68cm', '橡木桌', '成长型'],
      ['吧台椅', 1180, '红橡木', '42×45×105cm', '其他定制类桌', '吧台高度']
    ]),
    cabinet: make('cabinet', 'G', [
      ['橡木餐边柜', 4680, '白橡木', '120×40×85cm', '橡木桌', '大容量'],
      ['胡桃木书架', 5280, '北美胡桃', '90×35×180cm', '黑胡桃桌', '开放式'],
      ['柚木斗柜', 4380, '缅甸柚木', '100×45×80cm', '洞石桌', '六抽屉'],
      ['红橡边柜', 3280, '红橡木', '80×40×80cm', '其他定制类桌', '小空间'],
      ['玻璃门书柜', 5880, '白橡木', '100×40×190cm', '橡木桌', '玻璃门'],
      ['胡桃木电视柜', 4980, '北美胡桃', '180×40×50cm', '黑胡桃桌', '极简款'],
      ['玄关柜', 2680, '白橡木', '80×35×110cm', '橡木桌', '玄关收纳'],
      ['柚木酒柜', 6280, '缅甸柚木', '120×40×180cm', '洞石桌', '酒格设计']
    ]),
    bed: make('bed', 'B', [
      ['橡木实木床', 4880, '白橡木', '180×200×95cm', '橡木桌', '低床身'],
      ['胡桃木软包床', 6880, '北美胡桃', '180×200×100cm', '黑胡桃桌', '软包靠背'],
      ['柚木矮床', 5680, '缅甸柚木', '150×200×80cm', '洞石桌', '矮床设计'],
      ['红橡儿童床', 3280, '红橡木', '120×190×90cm', '其他定制类桌', '儿童款'],
      ['悬浮床', 6280, '白橡木', '180×200×85cm', '橡木桌', '悬浮结构'],
      ['箱体储物床', 7280, '北美胡桃', '180×200×95cm', '黑胡桃桌', '储物箱体'],
      ['榻榻米床', 4580, '缅甸柚木', '150×200×70cm', '洞石桌', '榻榻米'],
      ['双人儿童床', 3980, '红橡木', '150×190×90cm', '其他定制类桌', '双人儿童']
    ])
  }

  const MATERIALS = {
    '缅甸柚木': { en: 'BURMESE TEAK', faqs: [
      ['Q01 | 你们用的是什么柚木？是真正的缅甸柚木吗？','A：我们目前使用的是真正的缅甸柚木。市面上叫“柚木”的木材非常多，价格差距也很大，有些商家所说的“柚木咖啡”，实际可能是印尼柚木、非洲柚木、南美柚木。'],
      ['Q02 | 为什么有直纹和山纹？可以指定纹理吗？','A：柚木直纹和山纹都是自然的纹理，一般会做分开处理。如果客户没有特别指定，我们正常选料时不会刻意分开。'],
      ['Q03 | 柚木家具日常如何保养？','A：避免暴晒与潮湿，定期用干布轻拭，每半年可用天然木蜡油护理一次。']
    ]},
    '白橡木': { en: 'WHITE OAK', faqs: [
      ['Q01 | 白橡木与红橡木有什么区别？','A：白橡木纹理更细腻，稳定性与耐腐性更好，适合制作长桌、柜体等大件家具。'],
      ['Q02 | 白橡木家具如何保养？','A：避免阳光长时间直射，保持室内湿度稳定，日常用柔软干布擦拭即可。']
    ]},
    '北美胡桃': { en: 'BLACK WALNUT', faqs: [
      ['Q01 | 北美黑胡桃木为什么价格较高？','A：黑胡桃木生长周期长、出材率低，深色心材纹理独特，属于高档家具用材。'],
      ['Q02 | 黑胡桃木会褪色吗？','A：随着使用时间增加，表面颜色会逐渐氧化变深，这是天然木材的正常变化。']
    ]},
    '红橡木': { en: 'RED OAK', faqs: [
      ['Q01 | 红橡木适合做什么家具？','A：红橡木纹理粗犷、硬度高，适合餐桌、椅子和各类定制家具。'],
      ['Q02 | 红橡木如何搭配空间？','A：可通过深色或浅色涂装，搭配现代简约、侘寂或美式空间。']
    ]}
  }

  const CASES = [
    { title:'贵州 · 双山湖', place:'贵州', img:'case1.jpg', cat:'家装', material:'北美胡桃', product:'Z102', desc:'整屋以胡桃木长桌为核心，搭配低饱和布艺与暖光，营造安静的就餐氛围。' },
    { title:'香港 · 大平层', place:'香港', img:'case2.jpg', cat:'家装', material:'缅甸柚木', product:'Z103', desc:'小空间大收纳，用柚木家具串联起客厅与餐厅的视觉节奏。' },
    { title:'浙江 · 金华别墅', place:'浙江-托斯卡纳风', img:'case3.jpg', cat:'家装', material:'白橡木', product:'Z101', desc:'粗犷石墙与原木家具碰撞，呈现自然松弛的度假感。' },
    { title:'郑州 · 大平层', place:'郑州-法式自然风', img:'case4.jpg', cat:'家装', material:'白橡木', product:'Y101', desc:'浅色木作与柔和线条，让日常用餐也有仪式感。' },
    { title:'北京 · 大平层', place:'北京', img:'case5.jpg', cat:'商业空间', material:'北美胡桃', product:'G102', desc:'样板间项目，用统一木色建立空间秩序。' },
    { title:'美国 · 芝加哥', place:'美国-芝加哥', img:'case6.jpg', cat:'工厂实拍', material:'红橡木', product:'C101', desc:'从开料到组装，记录一件家具的诞生过程。' }
  ]

  const POSTS = [
    { id:1, cat:'选购经验', title:'第一次买实木餐桌，我踩过的 5 个坑', body:'看木材名称、看拼板方式、看含水率、看边角处理、看售后条款。简单记录下来，给准备入手的朋友参考。', author:'萝卜君', likes:128, comments:24, product:'Z101' },
    { id:2, cat:'搭配灵感', title:'白橡木 + 侘寂风，真的越住越舒服', body:'墙面用微水泥，家具选白橡木，布艺用亚麻色。整体不抢戏，但每个角落都有细节。', author:'小鹿', likes:96, comments:18, product:'Z101' },
    { id:3, cat:'保养 DIY', title:'木蜡油自己涂，效果比想象中好', body:'打磨、清洁、薄涂、等待、再薄涂。整个过程一个下午，桌面质感提升明显。', author:'木木', likes:74, comments:11, product:'Z103' },
    { id:4, cat:'选购经验', title:'圆桌还是长桌？我家最后选了圆桌', body:'家里经常有朋友聚餐，圆桌的交流感更好。如果空间够，圆桌真的很香。', author:'阿萝', likes:63, comments:9, product:'Y101' }
  ]

  const REVIEW_POOL = [
    ['木头质感很好','实物比图片更有质感，木纹清晰，边角处理得很细致。'],
    ['送货很及时','包装很仔细，师傅帮忙摆好才走，体验不错。'],
    ['尺寸刚刚好','小户型选的窄边款，摆放之后空间宽敞了很多。'],
    ['会推荐朋友','已经推荐给两个朋友了，客服对材质问题的回答很专业。']
  ]

  function findProduct(code) {
    for (const k in PRODUCTS) { const p = PRODUCTS[k].find(x => x.code === code); if (p) return p }
    return null
  }
  function reviews(code) {
    return REVIEW_POOL.slice(0, 3).map((r, i) => ({
      author: ['木木', '小鹿', '萝卜君'][i], rating: 5 - (i === 2 ? 0 : 0),
      title: r[0], body: r[1], date: `2026-12-0${3 - i}`
    }))
  }
  function caseByProduct(code) { return CASES.find(c => c.product === code) || null }
  function postsByProduct(code) { return POSTS.filter(p => p.product === code) }
  function byMaterial(material) {
    const all = Object.values(PRODUCTS).flat()
    return material === '全部材质' ? all : all.filter(p => p.material === material)
  }

  window.LBData = { TITLES, CHIPS, MATERIAL_LIST, PRODUCTS, MATERIALS, CASES, POSTS, findProduct, reviews, caseByProduct, postsByProduct, byMaterial }
})()

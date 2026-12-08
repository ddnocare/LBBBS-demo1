const TITLES = { desk: '桌子类', round: '圆桌类', chair: '椅类', cabinet: '柜类', bed: '床类' }
const CHIPS = ['橡木桌', '其他定制类桌', '黑胡桃桌', '洞石桌']
const MATERIAL_LIST = ['全部材质', '白橡木', '北美胡桃', '缅甸柚木', '红橡木']

const IMG = ['/assets/table-oak.jpg', '/assets/table-round.jpg', '/assets/chair.jpg', '/assets/cabinet.jpg', '/assets/bed.jpg']
const LIFE = ['/assets/case1.jpg', '/assets/case2.jpg', '/assets/case3.jpg', '/assets/case4.jpg', '/assets/case5.jpg', '/assets/case6.jpg']
const PREFIX_IMG = {
  Z: ['/assets/table-oak.jpg', '/assets/table-round.jpg', '/assets/coffee.jpg'],
  Y: ['/assets/table-round.jpg', '/assets/coffee.jpg', '/assets/stool.jpg'],
  C: ['/assets/chair.jpg', '/assets/stool.jpg'],
  G: ['/assets/cabinet.jpg', '/assets/coffee.jpg'],
  B: ['/assets/bed.jpg']
}

function make(prefix, defs) {
  return defs.map((d, i) => {
    const code = prefix + String(101 + i)
    const [name, price, material, size, chip, tag] = d
    const set = PREFIX_IMG[prefix] || IMG
    const primary = set[i % set.length]
    return {
      code, name, price, material, size, chip, tag,
      img: primary,
      gallery: [primary, set[(i + 1) % set.length], LIFE[i % LIFE.length]],
      color: ['原木色', '浅胡桃', '深胡桃', '哑光黑'][i % 4],
      stock: 3 + (i * 7) % 26,
      sales: 18 + (i * 13) % 160,
      rating: (4.4 + ((i * 3) % 6) / 10).toFixed(1),
      desc: `${name}选用${material}制作，保留天然木纹与触感。${tag}设计，适合现代简约、侘寂与自然风格空间。支持尺寸与涂装定制。`
    }
  })
}

const PRODUCTS = {
  desk: make('Z', [
    ['橡木长桌',3280,'白橡木','160×80×75cm','橡木桌','经典直边'],['胡桃木长桌',4280,'北美胡桃','180×90×75cm','黑胡桃桌','整板拼接'],
    ['柚木伸缩长桌',3980,'缅甸柚木','160×80×75cm','洞石桌','可伸缩'],['红橡工作桌',2680,'红橡木','150×75×75cm','其他定制类桌','工作友好'],
    ['窄边餐桌',2880,'白橡木','140×70×75cm','橡木桌','小户型'],['岛台一体桌',5680,'北美胡桃','200×90×75cm','黑胡桃桌','岛台一体'],
    ['圆角长桌',3580,'白橡木','170×85×75cm','橡木桌','圆角安全'],['大师样板桌',6280,'缅甸柚木','220×100×75cm','洞石桌','限量款'],
    ['折叠长桌',2280,'红橡木','140×75×75cm','其他定制类桌','可折叠'],['榫卯餐桌',4680,'北美胡桃','190×90×75cm','黑胡桃桌','传统榫卯'],
    ['儿童学习桌',1680,'白橡木','120×60×75cm','橡木桌','成长型'],['户外柚木桌',3180,'缅甸柚木','160×80×75cm','洞石桌','户外耐候']
  ]),
  round: make('Y', [
    ['橡木圆桌',2580,'白橡木','Φ120×75cm','橡木桌','围坐友好'],['胡桃圆桌',3680,'北美胡桃','Φ135×75cm','黑胡桃桌','整板拼接'],
    ['柚木圆桌',3280,'缅甸柚木','Φ120×75cm','洞石桌','温润耐用'],['小户型圆桌',1980,'红橡木','Φ90×75cm','其他定制类桌','小户型'],
    ['可伸缩圆桌',4280,'白橡木','Φ120-150cm','橡木桌','可伸缩'],['轻奢圆桌',4980,'北美胡桃','Φ150×75cm','黑胡桃桌','轻奢款'],
    ['吧台圆桌',1880,'红橡木','Φ80×105cm','其他定制类桌','吧台高度'],['户外圆桌',2880,'缅甸柚木','Φ110×75cm','洞石桌','户外耐候']
  ]),
  chair: make('C', [
    ['橡木餐椅',880,'白橡木','45×50×80cm','橡木桌','经典款'],['胡桃木餐椅',1180,'北美胡桃','46×52×80cm','黑胡桃桌','软包可选'],
    ['柚木休闲椅',1380,'缅甸柚木','52×55×78cm','洞石桌','休闲款'],['红橡扶手椅',980,'红橡木','55×55×82cm','其他定制类桌','扶手设计'],
    ['藤编餐椅',1080,'白橡木','46×50×80cm','橡木桌','藤编靠背'],['曲木椅',1280,'北美胡桃','48×52×78cm','黑胡桃桌','一体弯曲'],
    ['儿童椅',680,'白橡木','36×38×68cm','橡木桌','成长型'],['吧台椅',1180,'红橡木','42×45×105cm','其他定制类桌','吧台高度']
  ]),
  cabinet: make('G', [
    ['橡木餐边柜',4680,'白橡木','120×40×85cm','橡木桌','大容量'],['胡桃木书架',5280,'北美胡桃','90×35×180cm','黑胡桃桌','开放式'],
    ['柚木斗柜',4380,'缅甸柚木','100×45×80cm','洞石桌','六抽屉'],['红橡边柜',3280,'红橡木','80×40×80cm','其他定制类桌','小空间'],
    ['玻璃门书柜',5880,'白橡木','100×40×190cm','橡木桌','玻璃门'],['胡桃木电视柜',4980,'北美胡桃','180×40×50cm','黑胡桃桌','极简款'],
    ['玄关柜',2680,'白橡木','80×35×110cm','橡木桌','玄关收纳'],['柚木酒柜',6280,'缅甸柚木','120×40×180cm','洞石桌','酒格设计']
  ]),
  bed: make('B', [
    ['橡木实木床',4880,'白橡木','180×200×95cm','橡木桌','低床身'],['胡桃木软包床',6880,'北美胡桃','180×200×100cm','黑胡桃桌','软包靠背'],
    ['柚木矮床',5680,'缅甸柚木','150×200×80cm','洞石桌','矮床设计'],['红橡儿童床',3280,'红橡木','120×190×90cm','其他定制类桌','儿童款'],
    ['悬浮床',6280,'白橡木','180×200×85cm','橡木桌','悬浮结构'],['箱体储物床',7280,'北美胡桃','180×200×95cm','黑胡桃桌','储物箱体'],
    ['榻榻米床',4580,'缅甸柚木','150×200×70cm','洞石桌','榻榻米'],['双人儿童床',3980,'红橡木','150×190×90cm','其他定制类桌','双人儿童']
  ])
}

const MATERIALS = {
  '缅甸柚木': { en:'BURMESE TEAK', faqs:[['Q01 | 你们用的是什么柚木？','A：我们目前使用的是真正的缅甸柚木。市面上叫“柚木”的木材非常多，价格差距也很大。'],['Q02 | 为什么有直纹和山纹？','A：柚木直纹和山纹都是自然的纹理，一般会做分开处理。'],['Q03 | 柚木家具日常如何保养？','A：避免暴晒与潮湿，定期用干布轻拭，每半年可用天然木蜡油护理一次。']]},
  '白橡木': { en:'WHITE OAK', faqs:[['Q01 | 白橡木与红橡木有什么区别？','A：白橡木纹理更细腻，稳定性与耐腐性更好。'],['Q02 | 白橡木家具如何保养？','A：避免阳光长时间直射，保持室内湿度稳定。']]},
  '北美胡桃': { en:'BLACK WALNUT', faqs:[['Q01 | 北美黑胡桃木为什么价格较高？','A：黑胡桃木生长周期长、出材率低，深色心材纹理独特。'],['Q02 | 黑胡桃木会褪色吗？','A：随着使用时间增加，表面颜色会逐渐氧化变深。']]},
  '红橡木': { en:'RED OAK', faqs:[['Q01 | 红橡木适合做什么家具？','A：红橡木纹理粗犷、硬度高，适合餐桌、椅子和定制家具。'],['Q02 | 红橡木如何搭配空间？','A：可通过深色或浅色涂装，搭配现代简约、侘寂或美式空间。']]}
}

const CASES = [
  { title:'贵州 · 双山湖', place:'贵州', img:'/assets/case1.jpg', cat:'家装', material:'北美胡桃', product:'Z102', desc:'整屋以胡桃木长桌为核心，搭配低饱和布艺与暖光。' },
  { title:'香港 · 大平层', place:'香港', img:'/assets/case2.jpg', cat:'家装', material:'缅甸柚木', product:'Z103', desc:'小空间大收纳，用柚木家具串联起客厅与餐厅。' },
  { title:'浙江 · 金华别墅', place:'浙江-托斯卡纳风', img:'/assets/case3.jpg', cat:'家装', material:'白橡木', product:'Z101', desc:'粗犷石墙与原木家具碰撞，呈现自然松弛的度假感。' },
  { title:'郑州 · 大平层', place:'郑州-法式自然风', img:'/assets/case4.jpg', cat:'家装', material:'白橡木', product:'Y101', desc:'浅色木作与柔和线条，让日常用餐也有仪式感。' },
  { title:'北京 · 大平层', place:'北京', img:'/assets/case5.jpg', cat:'商业空间', material:'北美胡桃', product:'G102', desc:'样板间项目，用统一木色建立空间秩序。' },
  { title:'美国 · 芝加哥', place:'美国-芝加哥', img:'/assets/case6.jpg', cat:'工厂实拍', material:'红橡木', product:'C101', desc:'从开料到组装，记录一件家具的诞生过程。' }
]

const POSTS = [
  { id:1, cat:'选购经验', title:'第一次买实木餐桌，我踩过的 5 个坑', body:'看木材名称、看拼板方式、看含水率、看边角处理、看售后条款。', author:'萝卜君', likes:128, comments:24, product:'Z101' },
  { id:2, cat:'搭配灵感', title:'白橡木 + 侘寂风，真的越住越舒服', body:'墙面用微水泥，家具选白橡木，布艺用亚麻色。', author:'小鹿', likes:96, comments:18, product:'Z101' },
  { id:3, cat:'保养 DIY', title:'木蜡油自己涂，效果比想象中好', body:'打磨、清洁、薄涂、等待、再薄涂。', author:'木木', likes:74, comments:11, product:'Z103' },
  { id:4, cat:'选购经验', title:'圆桌还是长桌？我家最后选了圆桌', body:'家里经常有朋友聚餐，圆桌的交流感更好。', author:'阿萝', likes:63, comments:9, product:'Y101' }
]

function findProduct(code) {
  for (const k in PRODUCTS) { const p = PRODUCTS[k].find(x => x.code === code); if (p) return p }
  return null
}
function reviews(code) {
  return [
    { author:'木木', rating:5, title:'木头质感很好', body:'实物比图片更有质感，木纹清晰。', date:'2026-12-03' },
    { author:'小鹿', rating:5, title:'送货很及时', body:'包装很仔细，师傅帮忙摆好才走。', date:'2026-12-02' }
  ]
}
function caseByProduct(code) { return CASES.find(c => c.product === code) || null }
function postsByProduct(code) { return POSTS.filter(p => p.product === code) }
function filterProducts(o) {
  o = o || {}
  let list = o.type ? PRODUCTS[o.type] : Object.values(PRODUCTS).flat()
  if (o.chip) list = list.filter(p => p.chip === o.chip)
  if (o.material && o.material !== '全部材质') list = list.filter(p => p.material === o.material)
  if (o.price === 'low') list = list.filter(p => p.price < 2000)
  if (o.price === 'mid') list = list.filter(p => p.price >= 2000 && p.price < 5000)
  if (o.price === 'high') list = list.filter(p => p.price >= 5000)
  if (o.keyword) list = list.filter(p => (p.code + p.name + p.material + p.tag).indexOf(o.keyword) >= 0)
  if (o.sort === 'up') list = list.slice().sort((a,b) => a.price - b.price)
  if (o.sort === 'down') list = list.slice().sort((a,b) => b.price - a.price)
  if (o.sort === 'sales') list = list.slice().sort((a,b) => b.sales - a.sales)
  return list
}

module.exports = { PRODUCTS, TITLES, CHIPS, MATERIAL_LIST, MATERIALS, CASES, POSTS, findProduct, reviews, caseByProduct, postsByProduct, filterProducts }

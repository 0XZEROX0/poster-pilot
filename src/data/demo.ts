import { addDays, buildCaption, cairoNow, marketKey } from './logic'
import type { CaptionTemplate, Data, MarketItem, PhotoChoiceItem, PhotoChoices, Post, PostItem, Product, Results } from './types'

// Sample data for demo mode (no Firebase configured). The products, prices and caption templates are
// a small copy of the real Posts sheet; the states are spread out so every screen has something to show.

const FOOTER = 'مول البستان - الدور العاشر - static📌\nلمعرفة جميع الأسعار وطلب المنتجات:-\nwww.static-eg.com 🌐\nشحن لجميع أنحاء مصر\nللمبيعات وأونلاين☎️:01223311744\nللصيانة و الدعم الفني☎️:01289488111\nرقم فرع البستان☎️:01272222829'

export const demoTemplates: CaptionTemplate[] = [
  { name: 'Default', text: `🔵 {name}\n🟠 {price} EGP\n${FOOTER}` },
  { name: 'black friday', text: `🔥STATIC FRIDAY🔥\n\n🔵 {name}\n❌ قبل: {before} EGP\n✅ دلوقتي: {price} EGP\nمول البستان - الدور العاشر - static📌\nلطلب المنتج: www.static-eg.com 🌐\nشحن لجميع أنحاء مصر\nللمبيعات وأونلاين☎️:01223311744\nhttps://wa.me/201223311744` },
  { name: 'Short', text: '🔵 {name}\n🟠 {price} EGP\nwww.static-eg.com 🌐\n☎️ 01223311744' },
]

export const demoStyles = ['Static', 'Static BlackFriday']

const P = (category: string, name: string, price: string, company: string): Product => ({ category, name, price, company })
export const demoProducts: Product[] = [
  P('MB', 'ASUS PRIME B550M-A', '4900', 'Asus Prime'),
  P('MB', 'ASUS PRIME B550M-K ARGB', '4200', 'Asus Prime'),
  P('MB', 'Asus Prime B550M-A Wi Fi II', '5500', 'Asus Prime'),
  P('MB', 'Asus Prime B850M-F', '5700', 'Asus Prime'),
  P('MB', 'ASUS PRIME B850M-F WIFI', '6600', 'Asus Prime'),
  P('MB', 'Asus Prime B650M-A II CSM', '6500', 'Asus Prime'),
  P('MB', 'ASUS PRIME H810M-A-CSM', '5000', 'Asus Prime'),
  P('MB', 'Gigabyte B860M D3HP', '6500', 'Gigabyte'),
  P('MB', 'Gigabyte B550 Gaming X V2', '6000', 'Gigabyte'),
  P('MB', 'ASUS TUF GAMING B850-E WIFI', '11500', 'Asus Tuf'),
  P('CPU', 'AMD Ryzen 5 7500F Tray', '7500', 'AMD'),
  P('CPU', 'AMD Ryzen 7 7800X3D tray', '18000', 'AMD'),
  P('CPU', 'Intel Core I5-14400F tray', '8000', 'Intel'),
  P('CPU', 'Intel Core I5-12400F Box', '7400', 'Intel'),
  P('CPU', 'Intel Core I7-14700KF Box', '19500', 'Intel'),
  P('VGA', 'ASUS Dual RTX 5060 OC Edition 8GB', '30000', 'Asus'),
  P('VGA', 'ASUS Dual RX 7600 8GB OC', '21000', 'Asus'),
  P('VGA', 'ASUS PRIME RTX 5070 Ti 16GB', '78000', 'Asus'),
  P('VGA', 'MSI RTX 5050 8G Shadow 2X', '22000', 'MSI'),
  P('Monitor', 'Lenovo Legion 25-1P 25″ FHD IPS 320Hz 0.5ms', '7500', 'Lenovo'),
  P('Monitor', 'ASUS TUF Gaming VG27AQL5A 27" QHD Fast IPS 210Hz 0.3ms', '11900', 'Asus'),
  P('Monitor', 'MSI PRO MP276E18 27″ FHD IPS 180Hz 1ms', '6000', 'MSI'),
  P('Monitor', 'MSI MAG 276QE27 27" WQHD IPS 275Hz 0.5MS', '11500', 'MSI'),
  P('Monitor', 'ASUS TUF Gaming VG249QM5A 24″ FHD Fast IPS 240Hz 0.3ms', '6900', 'Asus'),
  P('Case', 'Asus Tuf Gaming GT502 Horizon TG ARGB White', '8500', 'Asus'),
  P('Case', 'ASUS TUF Gaming GT302 ARGB BLACK', '7000', 'Asus'),
  P('Case', 'Xigmatek Amun 3 Fan ARGB PWM Micro Tower Case', '1300', 'Xigmatek'),
  P('Case', 'Xigmatek Sun 5 Fan Argb PWM Super Tower Case', '3300', 'Xigmatek'),
  P('PSU', 'Asus Tuf Gaming 1200W 80+ Gold Full Modular ATX 3.1 PCIe 5.1', '8900', 'Asus Tuf'),
  P('PSU', 'Xigmatek Thor T850M V3 850W 80 Plus Bronze ATX 3.1 PCI E 5.1 Full Modular', '3100', 'Xigmatek'),
  P('PSU', 'Lian Li RS1000G 1000W 80 Plus Gold ATX 3.1 Full Modular White', '7300', 'Lian Li'),
  P('Cooler', 'Cooler Master Master Liquid 360L Core White', '3500', 'Cooler Master'),
  P('Case Fans', 'Xigmatek Starlink Ultra II', '1300', 'Xigmatek'),
  P('Acc', 'Fantech GP13 II gamepad', '950', 'Fantech'),
  P('Acc', 'Metaphyuni Metapanda Mouse Pad', '350', 'MetaPanda'),
  P('Acc', 'Metaphyuni Metapanda WristPad', '250', 'MetaPanda'),
  P('Acc', 'MAZE M252 Monitor Arm', '1500', 'MAZE'),
  P('Acc', 'Jedel WKL-68 RGB 60% Wired Magnetic Hall Effect', '2000', 'Jedel'),
  P('Acc', 'Jedel WD155 7D Dual-Mode Wireless Charging Mouse', '600', 'Jedel'),
  P('Acc', 'Metal Laptop Stand 7 Height Levels', '199', ''),
]

const item = (category: string, name: string): PostItem => ({ category, name, manualPhoto: '', nextPhoto: false })

/** Marks a poster link as a drawn sample: the app shows a placeholder poster for it. */
export const DEMO_POSTER = 'demo:poster'

/** Pretend website photos for the photo picker: a few plain shapes per item, none for an item with "no photo" in its name. */
export function demoPhotoChoices(p: Post, asked: number): PhotoChoices {
  const shape = (hue: number, n: number) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#fff"/><rect x="${20 + n * 6}" y="${30 - n * 4}" width="${80 - n * 12}" height="${60 + n * 8}" rx="10" fill="hsl(${hue} 60% ${45 + n * 8}%)"/></svg>`)
  return {
    checkedAt: Date.now(), asked,
    items: p.items.map((it, i) => /no photo/i.test(it.name)
      ? { name: it.name, product: '', page: '', photos: [] }
      : { name: it.name, product: it.name, page: '', photos: Array.from({ length: 4 - (i % 2) }, (_, n) => { const src = shape(i * 90 + 210, n); return { src, thumb: src } }) }),
  }
}

/** Demo: a product with four coloured versions, two of them named like website options. */
export function demoVersionPhotos(name: string): PhotoChoiceItem {
  const shape = (hue: number) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="#fff"/><rect x="14" y="40" width="92" height="40" rx="8" fill="hsl(${hue} 60% 50%)"/></svg>`)
  const photos = [[140, 'Jungle'], [30, 'Hurricane'], [210, ''], [300, '']].map(([h, label]) => { const src = shape(Number(h)); return { src, thumb: src, ...(label ? { label: String(label) } : {}) } })
  return { name, product: name, page: '', photos }
}

export function demoPosts(): Post[] {
  const today = cairoNow().date
  const d = (n: number) => addDays(today, n)
  let n = 0
  const post = (items: PostItem[], company: string, before: string, after: string, style: string, over: Partial<Post> = {}): Post => ({
    id: `demo-${++n}`, order: n, items, company, priceBefore: before, priceAfter: after, style, details: '', posterUrl: DEMO_POSTER, photoStatus: 'OK',
    feedback: '', postDate: '', postTime: '', scheduledFor: '', caption: '', captionStyle: style.includes('Friday') ? 'black friday' : '', fbStatus: '', igStatus: '', fbPostId: '', createdAt: Date.now() - n * 60000, ...over,
  })
  const posted = (date: string, time: string): Partial<Post> => ({ feedback: 'Done', postDate: date, postTime: time, scheduledFor: `${date} ${time}`, fbStatus: 'Published', igStatus: `Published ${date} ${time}`, fbPostId: '242283423247894_0' })
  const scheduled = (date: string, time: string, auto = false): Partial<Post> => ({ feedback: 'Done', postDate: auto ? '' : date, postTime: auto ? '' : time, scheduledFor: `${date} ${time}`, fbStatus: 'Scheduled' })
  // Offers waiting for approval, with competitor prices as the engine writes them.
  const hit = (shop: string, price: number, inStock: boolean | null, title: string) => ({ shop, price, inStock, title, url: 'https://example.com/' })
  const withMarket = (p: Post, items: Omit<MarketItem, 'name'>[]): Post =>
    ({ ...p, market: { checkedAt: Date.now() - 4 * 60000, key: marketKey(p), shops: ['Compumarts', 'Elnekhely', 'Elbadr', 'Sigma'], items: items.map((it, i) => ({ name: p.items[i].name, ...it })) } })
  const offer: Partial<Post> = { posterUrl: '', photoStatus: '', offer: '', createdByName: 'Demo' }
  const offers = [
    withMarket(post([item('CPU', 'Intel Core I5-14400F tray'), item('VGA', 'ASUS Dual RTX 5060 OC Edition 8GB')], 'Intel + Asus', '38,000', '37,499', 'Static BlackFriday', { ...offer, offerType: 'hardware' }), [
      { best: hit('Elnekhely', 7850, true, 'Intel Core i5-14400F Processor (MPK)'), others: [hit('Elbadr', 7500, null, 'Intel Core i5-14400F'), hit('Sigma', 8050, true, 'INTEL Core i5-14400F Tray'), hit('Compumarts', 8050, false, 'CPU INTEL CORE i5-14400F')], similar: [] },
      { best: hit('Sigma', 29000, true, 'ASUS Dual GeForce RTX 5060 8GB GDDR7'), others: [hit('Elnekhely', 29499, true, 'ASUS Dual GeForce RTX 5060 8GB GDDR7 OC Edition')], similar: [hit('Compumarts', 27270, true, 'ASUS PRIME GeForce RTX 5060 8GB GDDR7')] },
    ]),
    withMarket(post([item('Monitor', 'Asus TUF Gaming VG27AQL5A 27 QHD Fast IPS 210Hz')], 'Asus', '11,900', '11,499', 'Static', { ...offer, offerType: 'single' }), [
      { best: hit('Elnekhely', 11899, true, 'ASUS TUF Gaming VG27AQL5A 27-Inch QHD 210Hz'), others: [hit('Elbadr', 11899, null, 'ASUS TUF Gaming VG27AQL5A'), hit('Compumarts', 11899, false, 'ASUS TUF Gaming VG27AQL5A')], similar: [] },
    ]),
  ]
  return [
    ...offers,
    // Accepted offers: they stay on the Offers page until someone finishes them
    post([item('Acc', 'Jedel WKL-68 RGB 60% Wired Magnetic Hall Effect'), item('Acc', 'Jedel WD155 7D Dual-Mode Wireless Charging Mouse')], 'Jedel', '2,600', '1,999', 'Static', { offer: 'Approved', offerBy: 'Demo', offerType: 'accessories', createdByName: 'Demo', feedback: 'Done', fbStatus: 'Waiting for Post date and Post time' }),
    post([item('PSU', 'Lian Li RS1000G 1000W 80 Plus Gold ATX 3.1 Full Modular White'), item('Case', 'Xigmatek Sun 5 Fan Argb PWM Super Tower Case')], 'Lian Li + Xigmatek', '10,600', '9,999', 'Static', { offer: 'Approved', offerBy: 'Demo', offerType: 'hardware', createdByName: 'Demo', webAdd: 'scheduled', webProductId: 1, webLink: 'https://static-eg.com/product-category/pcs/bundles/', webAt: `${d(1)} 18:00`, feedback: 'Done', postDate: d(1), postTime: '18:00', scheduledFor: `${d(1)} 18:00`, fbStatus: 'Scheduled', fbPostId: 'demo' }),
    post([item('CPU', 'AMD Ryzen 5 7500F Tray'), item('MB', 'Asus Prime B650M-A II CSM')], 'AMD + Asus Prime', '14,000', '12,999', 'Static', { offer: 'Approved', offerBy: 'Demo', offerType: 'hardware', createdByName: 'Demo' }),
    post([item('Acc', 'Metaphyuni Metapanda Mouse Pad')], 'MetaPanda', '350', '', 'Static', { offer: 'Approved', offerBy: 'Demo', offerType: 'gift', giftMin: 5000, createdByName: 'Demo', offerEnded: Date.now() - 86400000, offerEndedBy: 'Demo', ...posted(d(-4), '17:00') }),
    // Needs fixing
    post([item('Monitor', 'MSI MAG 276QE27 27" WQHD IPS 275Hz 0.5MS'), { ...item('Acc', 'MAZE M252 Monitor Arm'), photoMissing: true }], 'MSI + MAZE', '13,000', '', 'Static', { posterUrl: '', photoStatus: 'MISSING' }),
    post([item('MB', 'Gigabyte B860M D3HP'), item('CPU', 'Intel Core I5-14400F tray')], 'Gigabyte + Intel', '14,500', '13,499', 'Static BlackFriday', { posterUrl: '', photoStatus: 'AI ERROR' }),
    post([item('Case', 'Xigmatek Sun 5 Fan Argb PWM Super Tower Case')], 'Xigmatek', '3,300', '', 'Static', { feedback: 'Done', postDate: today, postTime: '09:00', fbStatus: 'Post time must be at least 15 minutes ahead' }),
    // Being built
    post([item('VGA', 'ASUS Dual RTX 5060 OC Edition 8GB')], 'Asus', '30,000', '28,999', 'Static BlackFriday', { posterUrl: '', photoStatus: '' }),
    // Waiting for review
    post([item('Monitor', 'Lenovo Legion 25-1P 25″ FHD IPS 320Hz 0.5ms')], 'Lenovo', '7,500', '', 'Static'),
    post([item('MB', 'ASUS PRIME H810M-A-CSM')], 'Asus Prime', '5,000', '4,799', 'Static'),
    post([item('PSU', 'Lian Li RS1000G 1000W 80 Plus Gold ATX 3.1 Full Modular White')], 'Lian Li', '7,300', '', 'Static'),
    post([item('MB', 'ASUS TUF GAMING B850-E WIFI'), item('CPU', 'AMD Ryzen 7 7800X3D tray')], 'Asus Tuf + AMD', '29,500', '27,499', 'Static BlackFriday'),
    post([item('Acc', 'Jedel WD155 7D Dual-Mode Wireless Charging Mouse')], 'Jedel', '600', '', 'Static'),
    // Scheduled
    post([item('Case', 'Asus Tuf Gaming GT502 Horizon TG ARGB White')], 'Asus', '8,500', '', 'Static', scheduled(today, '17:00', true)),
    post([item('MB', 'Asus Prime B650M-A II CSM')], 'Asus Prime', '6,500', '5,899', 'Static', scheduled(today, '17:15', true)),
    post([item('PSU', 'Asus Tuf Gaming 1200W 80+ Gold Full Modular ATX 3.1 PCIe 5.1')], 'Asus Tuf', '8,900', '', 'Static', scheduled(d(1), '12:00')),
    post([item('Monitor', 'MSI PRO MP276E18 27″ FHD IPS 180Hz 1ms')], 'MSI', '6,000', '5,499', 'Static BlackFriday', scheduled(d(1), '17:00', true)),
    post([item('Acc', 'Metal Laptop Stand 7 Height Levels')], '', '199', '', 'Static', scheduled(d(3), '20:00')),
    // Posted
    post([item('Monitor', 'ASUS TUF Gaming VG249QM5A 24″ FHD Fast IPS 240Hz 0.3ms')], 'Asus', '6,900', '6,199', 'Static BlackFriday', posted(d(-1), '16:00')),
    post([item('Acc', 'Jedel WKL-68 RGB 60% Wired Magnetic Hall Effect')], 'Jedel', '2,000', '1,499', 'Static BlackFriday', posted(d(-1), '18:00')),
    post([item('Acc', 'MAZE M252 Monitor Arm')], 'MAZE', '1,500', '899', 'Static BlackFriday', posted(d(-2), '14:00')),
    post([item('Cooler', 'Cooler Master Master Liquid 360L Core White')], 'Cooler Master', '3,500', '2,799', 'Static BlackFriday', posted(d(-2), '12:00')),
    post([item('Acc', 'Metaphyuni Metapanda Mouse Pad'), item('Acc', 'Metaphyuni Metapanda WristPad')], 'MetaPanda', '600', '333', 'Static BlackFriday', posted(d(-3), '17:15')),
    post([item('Acc', 'Fantech GP13 II gamepad')], 'Fantech', '950', '599', 'Static BlackFriday', posted(d(-3), '17:00')),
  ]
}

export const demoData = (): Data => {
  const posts = demoPosts().map((p) => (p.posterUrl ? { ...p, caption: buildCaption(p, demoTemplates) } : p))
  return { loaded: true, posts, products: demoProducts, styles: demoStyles, templates: demoTemplates, health: { lastSync: Date.now(), note: 'demo' }, results: demoResults(posts) }
}

/** Made-up Facebook and Instagram numbers for the published demo posts. */
function demoResults(posts: Post[]): Results {
  const out: Results['posts'] = {}
  posts.filter((p) => /^published/i.test(p.fbStatus)).forEach((p, i) => {
    const r = 900 + ((i * 577) % 2300)
    out[p.id] = {
      fb: { reach: r, views: Math.round(r * 1.4), reactions: 12 + ((i * 7) % 40), comments: (i * 3) % 9, shares: i % 4 },
      ig: { reach: Math.round(r * 0.6), likes: 20 + ((i * 11) % 60), comments: (i * 2) % 7, saved: i % 5, shares: (i + 1) % 3 },
      igLink: 'https://www.instagram.com/static_egypt/', at: Date.now() - 3 * 3600_000,
    }
  })
  return { at: Date.now() - 3 * 3600_000, need: [], posts: out }
}

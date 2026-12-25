import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { chatPhone, chatUnread, cleanTags, inOrder, leadFrom, matchesChat, phoneIn, toInboxChat, toMsgs, waitsForUs } from '../src/data/inbox'

// The code nodes of n8n "Static OS - Messages", run the way n8n runs them, against a small pretend database.
const read = (f: string) => fs.readFileSync(new URL(`../n8n/inbox/${f}`, import.meta.url), 'utf8')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
type J = Record<string, any>
const PAGE = '242283423247894', IG = '17841412599288361'
const plainOf = (v: J): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(plainOf) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields).map(([k, x]) => [k, plainOf(x as J)])) : null

function engine() {
  const memory: J = {}
  const db = new Map<string, { fields: J; updateTime: string }>()
  let n = 0
  const run = async (file: string, input: J[], nodes: Record<string, J[]>): Promise<J[]> => {
    const wrap = (list: J[]) => ({ isExecuted: true, first: () => ({ json: list[0] }), all: () => list.map((json) => ({ json })) })
    const $ = (name: string) => { if (!nodes[name]) throw new Error('not run'); return wrap(nodes[name]) }
    return (await new AsyncFunction('$', '$input', '$getWorkflowStaticData', read(file))($, wrap(input), () => memory)).map((x: J) => x.json)
  }
  const at = (id: string) => [...db].find(([k]) => k.endsWith(`/inbox/${id}`))
  return {
    db,
    chat: (id: string) => { const d = at(id); return d ? toInboxChat(id, plainOf({ mapValue: { fields: d[1].fields } })) : null },
    team(id: string, fields: J) { const d = at(id)!; db.set(d[0], { fields: { ...d[1].fields, ...fields }, updateTime: `t${++n}` }) },
    who: (body: J) => run('hook.js', [{ body }], {}),
    async sync(convs: J[], events?: J[], refuse = false) {
      const nodes: Record<string, J[]> = events ? { 'Who wrote': events } : {}
      const pack = await run('pack.js', [{ data: convs }], nodes)
      if (!pack.length) return 0
      nodes['Which chats changed'] = pack
      const got = pack[0].docs.map((name: string) => (db.has(name) ? { found: { name, ...db.get(name) } } : { missing: name }))
      const plan = await run('decide.js', got, nodes)
      nodes['Add the new messages'] = plan
      const results = plan.map((p: J) => {
        if (refuse) return { error: 'conflict' }
        for (const w of p.writes ?? []) {
          const old = db.get(w.update.name)
          if (w.currentDocument) expect(w.currentDocument.exists === false ? !old : old?.updateTime === w.currentDocument.updateTime).toBe(true)
          db.set(w.update.name, { fields: { ...old?.fields, ...w.update.fields }, updateTime: `t${++n}` })
        }
        return { commitTime: 'x', ...(p.writes ? { writeResults: [{}] } : {}) }
      })
      await run('remember.js', results, nodes)
      return plan.filter((p: J) => !p.skip).length
    },
  }
}
const T0 = Date.now() - 3600_000
const iso = (min: number) => new Date(T0 + min * 60_000).toISOString().replace('Z', '+0000')
const msg = (id: string, min: number, from: string, message: string, more: J = {}) => ({ id, created_time: iso(min), from: { id: from }, message, ...more })
const fbChat = (msgs: J[], updated = 1) => ({ id: 't_1', updated_time: iso(updated), link: '/static/inbox/1', participants: { data: [{ id: '5551234', name: 'Ahmed' }, { id: PAGE, name: 'Static' }] }, messages: { data: [...msgs].reverse() } })

describe('Messages workflow', () => {
  it('reads who wrote and the ad from a call', async () => {
    const e = engine()
    const got = await e.who({ object: 'page', entry: [{ id: PAGE, messaging: [
      { sender: { id: '5551234' }, recipient: { id: PAGE }, timestamp: 7, referral: { source: 'ADS', ad_id: '99', ads_context_data: { ad_title: 'RTX build', photo_url: 'https://x/y.jpg' } } },
      { sender: { id: '5551234' }, recipient: { id: PAGE }, message: { mid: 'a', text: 'hi' } },
      { sender: { id: PAGE }, recipient: { id: '7771234' }, message: { mid: 'b', is_echo: true } },
      { sender: { id: '8881234' }, recipient: { id: PAGE }, read: { watermark: 1 } },
    ] }] })
    expect(got).toEqual([
      { pf: 'messenger', person: '5551234', ad: { id: '99', title: 'RTX build', photo: 'https://x/y.jpg', post: '', ref: '', at: 7 } },
      { pf: 'messenger', person: '7771234', ad: null },
    ])
    expect(await e.who({ object: 'other', entry: [{ messaging: [{ sender: { id: '5551234' }, message: {} }] }] })).toEqual([])
    expect(await e.who({ object: 'page', entry: [{ messaging: [{ sender: { id: '1&fields=x' }, message: {} }] }] })).toEqual([])
  })
  it('saves a new chat with its ad and adds only what is new', async () => {
    const e = engine()
    const ad = { id: '99', title: 'RTX build', photo: '', post: '', ref: '', at: 7 }
    expect(await e.sync([fbChat([msg('m1', 0, '5551234', 'Available?')])], [{ pf: 'messenger', person: '5551234', ad }])).toBe(1)
    let c = e.chat('f_5551234')!
    expect(c).toMatchObject({ platform: 'facebook', name: 'Ahmed', link: 'https://www.facebook.com/static/inbox/1', lastText: 'Available?', lastOut: false, ad, tags: [], leadId: '' })
    expect(chatUnread(c) && waitsForUs(c)).toBe(true)
    // nothing changed at Meta: no database work
    expect(await e.sync([fbChat([msg('m1', 0, '5551234', 'Available?')])])).toBe(0)
    // the team's own fields stay
    e.team('f_5551234', { tags: { arrayValue: { values: [{ stringValue: 'x' }] } }, seenAt: { integerValue: String(Date.now()) } })
    await e.sync([fbChat([msg('m1', 0, '5551234', 'Available?'), msg('m2', 2, PAGE, 'Yes', { attachments: { data: [{ mime_type: 'image/jpeg', image_data: { url: 'https://cdn/x.jpg' } }] } })], 2)])
    c = e.chat('f_5551234')!
    expect(c.msgs.map((m) => [m.id, m.out])).toEqual([['m1', false], ['m2', true]])
    expect(c.msgs[1].files).toEqual([{ k: 'image', u: 'https://cdn/x.jpg', n: '' }])
    expect(c.tags).toEqual(['x'])
    expect(c.ad).toEqual(ad)
    expect(waitsForUs(c) || chatUnread(c)).toBe(false)
  })
  it('does a refused chat again', async () => {
    const e = engine()
    await e.sync([fbChat([msg('m1', 0, '5551234', 'Hi')])], undefined, true)
    expect(e.chat('f_5551234')).toBeNull()
    expect(await e.sync([fbChat([msg('m1', 0, '5551234', 'Hi')])])).toBe(1)
  })
  it('tells Instagram apart and imports only the past week, older chats as read', async () => {
    const e = engine()
    const ago = (days: number) => new Date(Date.now() - days * 86400_000 - 60_000).toISOString().replace('Z', '+0000')
    const twoDaysAgo = ago(2)
    const old = { id: 'ig1', updated_time: twoDaysAgo, participants: { data: [{ id: IG, username: 'static_egypt' }, { id: '6661234', username: 'sara.m' }] }, messages: { data: [{ id: 'q', created_time: twoDaysAgo, from: { id: '6661234' }, message: '' , attachments: { data: [{ mime_type: 'audio/mp4', file_url: 'https://cdn/a.mp4' }] } }] } }
    await e.sync([old, { id: 'strange', updated_time: iso(0), participants: { data: [{ id: '1' }] } }, { ...fbChat([msg('m1', 0, '5551234', 'Hi')]), updated_time: ago(8) }])
    const c = e.chat('i_6661234')!
    expect(c).toMatchObject({ platform: 'instagram', name: 'sara.m', link: 'https://ig.me/m/sara.m', lastText: '[Voice message]' })
    expect(chatUnread(c)).toBe(false)
    expect(e.db.size).toBe(1)
  })
  it('moves the oldest messages of a long chat aside, once, losing none', async () => {
    const e = engine()
    const all = Array.from({ length: 230 }, (_, i) => msg(`m${i}`, i / 10, '5551234', `n${i}`))
    for (let i = 0; i < all.length; i += 10) await e.sync([fbChat(all.slice(Math.max(0, i - 10), i + 10), i + 1)])
    const c = e.chat('f_5551234')!
    const pages = [...e.db].filter(([k]) => k.includes('/old/')).flatMap(([, v]) => toMsgs(plainOf({ mapValue: { fields: v.fields } }).msgs))
    expect(c.oldUntil).toBeGreaterThan(0)
    expect([...pages, ...c.msgs].map((m) => m.t)).toEqual(all.map((m) => m.message))
  })
})

// "Static OS - WhatsApp": the same database and the same "Add the new messages", fed by calls instead of reading Meta.
function whatsapp() {
  const db = new Map<string, { fields: J; updateTime: string }>()
  let n = 0
  const run = async (file: string, input: J[], nodes: Record<string, J[]>): Promise<J[]> => {
    const wrap = (list: J[]) => ({ first: () => ({ json: list[0] }), all: () => list.map((json) => ({ json })) })
    return (await new AsyncFunction('$', '$input', read(file))((name: string) => wrap(nodes[name]), wrap(input))).map((x: J) => x.json)
  }
  const fetchDocs = (docs: string[]) => docs.map((name) => (db.has(name) ? { found: { name, ...db.get(name) } } : { missing: name }))
  const commit = (writes: J[]) => {
    for (const w of writes) {
      const old = db.get(w.update.name)
      if (w.currentDocument && !(w.currentDocument.exists === false ? !old : w.currentDocument.exists ? old : old?.updateTime === w.currentDocument.updateTime)) return { error: 'conflict' }
    }
    for (const w of writes) db.set(w.update.name, { fields: { ...db.get(w.update.name)?.fields, ...w.update.fields }, updateTime: `t${++n}` })
    return { writeResults: writes.map(() => ({})) }
  }
  const at = (id: string) => [...db].find(([k]) => k.endsWith(`/inbox/${id}`))
  return {
    chat: (id: string) => { const d = at(id); return d ? toInboxChat(id, plainOf({ mapValue: { fields: d[1].fields } })) : null },
    older: (id: string) => inOrder([...db].filter(([k]) => k.includes(`/inbox/${id}/old/`)).flatMap(([, v]) => toMsgs(plainOf({ mapValue: { fields: v.fields } }).msgs))),
    async call(field: string, value: J, refuse = 0) {
      const body = { object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '+20 122 331 1744', phone_number_id: '5' }, ...value } }] }] }
      const names = await run('whatsapp-names.js', [{ body }], {})
      if (names.length) {
        names.forEach((x) => commit(x.writes))
        for (const x of await run('whatsapp-name-chats.js', names.flatMap((y) => fetchDocs(y.docs)), { 'Names from the phone': names })) commit(x.writes)
      }
      let list = await run('whatsapp.js', [{ body }], {})
      for (let turn = 0; list.length; turn++) {
        const pack = await run('whatsapp-pack.js', list, {})
        const plan = await run('decide.js', fetchDocs(pack[0].docs), { 'Which chats changed': pack })
        const saved = plan.map((p) => (turn < refuse ? { error: 'conflict' } : commit(p.writes ?? [])))
        list = await run('whatsapp-again.js', saved, { 'Which chats changed': pack, 'Add the new messages': plan })
      }
    },
  }
}
const C = '201001234567', US = '201223311744'
const sec = (min: number) => String(Math.floor((T0 + min * 60_000) / 1000))
const text = (id: string, min: number, from: string, body: string, more: J = {}) => ({ id, from, timestamp: sec(min), type: 'text', text: { body }, ...more })

describe('WhatsApp workflow', () => {
  it('saves a message with the ad, and our answer from the phone', async () => {
    const w = whatsapp()
    await w.call('messages', { contacts: [{ wa_id: C, profile: { name: 'Omar' } }], messages: [text('a', 0, C, 'السلام عليكم', { referral: { source_id: '77', source_type: 'ad', headline: 'RTX build', image_url: 'https://x/y.jpg' } })] })
    expect(w.chat(`w_${C}`)).toMatchObject({ platform: 'whatsapp', name: 'Omar', link: `https://wa.me/${C}`, lastOut: false, ad: { id: '77', title: 'RTX build' } })
    await w.call('smb_message_echoes', { message_echoes: [text('b', 1, US, 'أهلا', { to: C })] })
    const c = w.chat(`w_${C}`)!
    expect(c.msgs.map((m) => [m.t, m.out])).toEqual([['السلام عليكم', false], ['أهلا', true]])
    expect(c.name).toBe('Omar')
    expect(leadFrom(c).phone).toBe('01001234567')
    expect(matchesChat(c, '0100123')).toBe(true)
  })
  it('takes a repeated call once, and skips receipts and reactions', async () => {
    const w = whatsapp()
    await w.call('messages', { messages: [text('a', 0, C, 'hi')] })
    await w.call('messages', { messages: [text('a', 0, C, 'hi')] })
    await w.call('messages', { statuses: [{ id: 'z', status: 'read' }] })
    await w.call('messages', { messages: [{ id: 'r', from: C, timestamp: sec(1), type: 'reaction', reaction: { emoji: '👍' } }] })
    expect(w.chat(`w_${C}`)!.msgs).toHaveLength(1)
  })
  it('tries a refused chat again, and fails loudly in the end', async () => {
    const w = whatsapp()
    await w.call('messages', { messages: [text('a', 0, C, 'hi')] }, 3)
    expect(w.chat(`w_${C}`)!.msgs).toHaveLength(1)
    await expect(w.call('messages', { messages: [text('b', 1, C, 'x')] }, 99)).rejects.toThrow('could not be saved')
  })
  it('refuses a number that is not ours', async () => {
    await expect(whatsapp().call('messages', { metadata: { display_phone_number: '15550001' }, messages: [text('a', 0, C, 'hi')] })).rejects.toThrow('not on our list')
  })
  it('imports old chats sent from new to old, losing none, with photos and names', async () => {
    const w = whatsapp()
    const all = Array.from({ length: 700 }, (_, i) => text(`m${i}`, i - 700, i % 2 ? US : C, `n${i}`))
    all[650] = { id: 'm650', from: C, timestamp: sec(-50), type: 'media_placeholder' } as unknown as (typeof all)[0]
    all[100] = { id: 'm100', from: C, timestamp: sec(-600), type: 'media_placeholder' } as unknown as (typeof all)[0]
    const chunk = (phase: number, from: number, to: number) => w.call('history', { history: [{ metadata: { phase, chunk_order: 1, progress: 50 }, threads: [{ id: C, messages: all.slice(from, to) }] }] })
    await chunk(0, 400, 700)
    await chunk(1, 0, 400)
    await chunk(1, 0, 400)
    await w.call('smb_app_state_sync', { state_sync: [{ type: 'contact', action: 'add', contact: { full_name: 'Omar K', phone_number: C } }] })
    const photo = (id: string, min: number) => w.call('history', { messages: [{ id, from: C, timestamp: sec(min), type: 'image', image: { id: 'media1', mime_type: 'image/jpeg', caption: 'case' } }] })
    await photo('m650', -50)
    await photo('m100', -600)
    const c = w.chat(`w_${C}`)!
    const got = [...w.older(`w_${C}`), ...c.msgs]
    expect(got.map((m) => m.id)).toEqual(all.map((m) => m.id))
    expect([got[650], got[100]].map((m) => [m.t, m.files[0].k])).toEqual([['case', 'image'], ['case', 'image']])
    expect(c.name).toBe('Omar K')
  })
  it('uses a name that arrived before the chat', async () => {
    const w = whatsapp()
    await w.call('smb_app_state_sync', { state_sync: [{ type: 'contact', action: 'add', contact: { full_name: 'Mona', phone_number: C } }] })
    await w.call('history', { history: [{ metadata: { phase: 0, chunk_order: 1 }, threads: [{ id: C, messages: [text('a', 0, C, 'hi')] }] }] })
    expect(w.chat(`w_${C}`)!.name).toBe('Mona')
  })
})

describe('Inbox', () => {
  it('writes a WhatsApp number our way', () => {
    expect([chatPhone({ id: 'w_201112345678', platform: 'whatsapp' }), chatPhone({ id: 'w_966501234567', platform: 'whatsapp' }), chatPhone({ id: 'f_201112345678', platform: 'facebook' })]).toEqual(['01112345678', '+966501234567', ''])
  })
  const chat = (d: J) => toInboxChat('f_1', { platform: 'facebook', name: 'Ahmed', msgs: [], ...d })
  it('finds the number a customer typed', () => {
    expect(phoneIn([{ out: false, t: 'رقمي ٠١٠٠١٢٣٤٥٦٧' }])).toBe('01001234567')
    expect(phoneIn([{ out: false, t: '+20 100 123 4567' }])).toBe('01001234567')
    expect(phoneIn([{ out: true, t: '01001234567' }, { out: false, t: 'order 12345678901234' }])).toBe('')
  })
  it('fills a lead from the chat', () => {
    expect(leadFrom(chat({ link: 'https://www.facebook.com/x', msgs: [{ id: 'a', at: 1, out: false, t: '01112345678' }], ad: { id: '9', title: 'RTX build' } })))
      .toMatchObject({ name: 'Ahmed', phone: '01112345678', platform: 'facebook', chatUrl: 'https://www.facebook.com/x', status: 'new', notes: 'Ad: RTX build' })
  })
  it('searches messages, names and notes, and never keeps a strange link', () => {
    const c = chat({ link: 'javascript:alert(1)', msgs: [{ id: 'a', at: 1, out: false, t: 'B650 board', files: [{ k: 'image', u: 'javascript:1' }] }], notes: [{ at: 1, by: 'u', t: 'visits Saturday' }] })
    expect(matchesChat(c, 'ahmed b650')).toBe(true)
    expect(matchesChat(c, 'saturday')).toBe(true)
    expect(matchesChat(c, 'laptop')).toBe(false)
    expect([c.link, c.msgs[0].files[0].u]).toEqual(['', ''])
  })
  it('keeps each tag name once', () => {
    expect(cleanTags([{ id: '1', name: ' VIP ', tone: 'good' }, { id: '2', name: 'vip', tone: '' }, { id: '3', name: '', tone: '' }])).toEqual([{ id: '1', name: 'VIP', tone: 'good' }])
  })
})

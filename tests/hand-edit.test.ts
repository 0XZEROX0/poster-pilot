import fs from 'fs'
import { describe, expect, it } from 'vitest'
import { asRole, BUILT_IN } from '../src/data/team'
import type { Post } from '../src/data/types'
import { cleanGifts, cleanLines, cleanOrder, cleanPart, cleanParts, cleanTexts, cutOf, handCss, handFields, photoFields, posterProducts, restack, withFrameScript } from '../src/data/hand'

// The workflow's Code nodes, run here the way n8n runs them.
const dir = new URL('../n8n/poster/', import.meta.url).pathname
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
async function runNode(file: string, input: unknown, nodes: Record<string, unknown>) {
  const $ = (name: string) => ({ first: () => ({ json: nodes[name] }), all: () => [{ json: nodes[name] }] })
  const fn = new AsyncFunction('$', '$input', fs.readFileSync(dir + file, 'utf8'))
  const out = await fn($, { first: () => ({ json: input }) })
  return out[0].json as Record<string, any>
}
const page = '<!doctype html><html><head><style>.a{}</style></head><body><div class="poster"></div></body></html>'

describe('Edit designs by hand', () => {
  it('cleans and rounds what the person set, and drops untouched products', () => {
    expect(cleanPart({ x: 0, y: 0, s: 1, r: 0 })).toBeNull()
    expect(cleanPart({ x: 12.345, y: -3.21, s: 1.23456, r: 5.55 })).toEqual({ x: 12.3, y: -3.2, s: 1.235, r: 5.6 })
    expect(cleanPart({ x: 5000, y: 0, s: 9, r: 400 })).toEqual({ x: 1000, y: 0, s: 3, r: 180 })
    expect(cleanParts({ 1: { x: 0, y: 0, s: 1, r: 0 }, 2: { x: 4, y: 0, s: 1, r: 0 }, 9: { x: 4, y: 0, s: 1, r: 0 } })).toEqual({ 2: { x: 4, y: 0, s: 1, r: 0 } })
  })

  it('moves one product with its reflection, keeps the shadow on the podium, and hides the reflection when it is turned', () => {
    const css = handCss({ 1: { x: 20, y: 10, s: 1.1, r: 0 } }, 1)
    expect(css).toContain('.stage:not(.mstage)>*{translate:20px 10px !important;scale:1.1 !important;rotate:0deg !important;transform-origin:50% 100% !important}')
    expect(css).toContain('.reflbox{translate:20px 10px')
    expect(css).toContain('.shadow{translate:20px 0px !important;scale:1.1 !important}')
    expect(handCss({ 1: { x: 0, y: 60, s: 1, r: 0 } }, 1)).toContain('.shadow{translate:0px 0px')
    expect(handCss({ 1: { x: 0, y: -60, s: 1, r: 0 } }, 1)).toContain('.shadow{translate:0px 0px')
    expect(handCss({ 1: { x: 0, y: 0, s: 1, r: 8 } }, 1)).toContain('.reflclip{display:none !important}')
    expect(handCss({}, 1)).toBe('')
  })

  it('moves each product of a poster with several by its place', () => {
    const css = handCss({ 2: { x: -15, y: 0, s: 0.9, r: -4 } }, 3)
    expect(css).toBe('.mstage .pitem:nth-child(2 of .pitem){translate:-15px 0px !important;scale:0.9 !important;rotate:-4deg !important;}')
  })

  it('the workflow puts the same CSS into the page as the editor shows', async () => {
    const cases: [Record<string, any>, number][] = [
      [{ 1: { x: 20.04, y: -7, s: 1.2, r: 3 } }, 1],
      [{ 1: { x: 5, y: 3, s: 1, r: 0 } }, 1],
      [{ 1: { x: 5, y: 0, s: 1, r: 0 }, 3: { x: 0, y: 9, s: 0.5, r: 90 } }, 3],
      [{ 2: { x: 1, y: 1, s: 1.01, r: 0 } }, 8],
    ]
    for (const [parts, n] of cases) {
      const out = await runNode('hand-edit-apply.js', { screenshot_request: { html: page } }, { 'Merge Photo Paths': { row_number: 'r1', products: Array.from({ length: n }, () => ({})) }, 'Read Posts Rows': { row_number: 'r1', 'Hand edit': JSON.stringify({ parts, n, fix: '' }) } })
      expect(out.hand_css).toBe(handCss(parts, n))
      expect(out.screenshot_request.html).toContain(`<style id="hand-edit">${handCss(parts, n)}</style></head>`)
      expect(out.hand_on).toBe(true)
    }
  })

  it('the workflow leaves out an edit made for another number of products, and keeps the AI fixes it showed', async () => {
    const other = await runNode('hand-edit-apply.js', { screenshot_request: { html: page } }, { 'Merge Photo Paths': { row_number: 'r1', products: [{}, {}, {}] }, 'Read Posts Rows': { row_number: 'r1', 'Hand edit': JSON.stringify({ parts: { 1: { x: 5, y: 0, s: 1, r: 0 } }, n: 2, fix: '' }) } })
    expect(other.screenshot_request.html).toBe(page)
    expect(other.hand_on).toBeUndefined()
    const fixed = await runNode('hand-edit-apply.js', { screenshot_request: { html: page } }, { 'Merge Photo Paths': { row_number: 'r1', products: [{}, {}] }, 'Read Posts Rows': { row_number: 'r1', 'Hand edit': JSON.stringify({ parts: { 1: { x: 5, y: 0, s: 1, r: 0 } }, n: 2, fix: '{"gpu":{"dx":0.1}}' }) } })
    expect(fixed.screenshot_request.html).toContain('<body><script>window.__BUILD_FIX={"gpu":{"dx":0.1}};</script>')
    const none = await runNode('hand-edit-apply.js', { screenshot_request: { html: page } }, { 'Merge Photo Paths': { row_number: 'r1' }, 'Read Posts Rows': { row_number: 'r1' } })
    expect(none.screenshot_request.html).toBe(page)
  })

  it('the page copy is the page that was rendered, as a Drive upload', async () => {
    const nodes = { 'Merge Photo Paths': { row_number: 'abc123XYZ' }, 'Apply Fixed Layout': { screenshot_request: { html: page } }, 'AI Check: Prepare': { ai_build: false } }
    const out = await runNode('hand-edit-page.js', {}, nodes)
    expect(out.page_name).toBe('page-abc123XYZ.html')
    expect(out.page_meta).toContain('"parents":["1YJ43m1m2vHUbtVxtXFWvsmQoZrnMScT5"]')
    expect(out.page_html).toBe(page)
    const ai = await runNode('hand-edit-page.js', {}, { ...nodes, 'AI Check: Prepare': { ai_build: true }, 'AI Check: Decide': { ai_redo: true, screenshot_request: { html: '<html>fixed</html>' } } })
    expect(ai.page_html).toBe('<html>fixed</html>')
  })

  it('gifts: the workflow draws them with the same code as the editor, also when nothing was moved', async () => {
    const code = fs.readFileSync(dir + 'gift-draw.js', 'utf8')
    expect(code).not.toMatch(/`|\$\{|<\/script/)
    const run = (gifts: unknown, n = 2) => runNode('hand-edit-apply.js', { screenshot_request: { html: page } }, { 'Merge Photo Paths': { row_number: 'r1', products: [{}, {}] }, 'Read Posts Rows': { row_number: 'r1', 'Hand edit': JSON.stringify({ parts: {}, gifts, n, fix: '' }) } })
    const out = await run({ 1: 'ribbon', 2: 'box', 3: 'box' })
    expect(out.hand_on).toBe(true)
    expect(out.screenshot_request.html).toContain(`<script id="gift-code">${code}window.__gift({"1":"ribbon","2":"box"});</script></body>`)
    expect((await run({ 1: 'balloon' })).screenshot_request.html).toBe(page)
    expect((await run({ 1: 'box' }, 3)).screenshot_request.html).toBe(page)
    // The editor takes the poster's own gifts out of the page and draws them itself.
    const opened = withFrameScript(out.screenshot_request.html)
    expect(opened.match(/id="gift-code"/g)).toHaveLength(1)
    expect(opened).toContain(code)
    expect(opened).not.toContain('window.__gift({"1"')
  })

  it('gifts: only known kinds are saved, and none leaves the field out', () => {
    expect(cleanGifts({ 1: 'ribbon', 2: '', 3: 'x', 9: 'box' })).toEqual({ 1: 'ribbon' })
    expect(handFields({}, 2, '', 'u1', 'Ali', { gifts: { 2: 'box' } }).gifts).toEqual({ 2: 'box' })
    expect('gifts' in handFields({}, 2, '', 'u1', 'Ali', { gifts: { 2: '' } })).toBe(false)
  })

  it('gifts have their own permission, which older roles that edit by hand have', () => {
    expect(asRole('r', { perms: ['designs.hand'], v: 36 })!.perms).toContain('designs.gift')
    expect(asRole('r', { perms: ['designs.hand'], v: 37 })!.perms).not.toContain('designs.gift')
    expect(asRole('r', { perms: ['fix'], v: 36 })!.perms).not.toContain('designs.gift')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).not.toContain('designs.gift')
  })

  it('brings a product forward past the next one it touches, and back', () => {
    const all = () => true
    expect(restack([1, 2, 3], 0, 1, all)).toEqual([2, 1, 3])
    expect(restack([1, 2, 3], 0, 1, (j) => j === 2)).toEqual([2, 3, 1])
    expect(restack([1, 2, 3], 2, -1, (j) => j === 0)).toEqual([3, 1, 2])
    expect(restack([1, 2, 3], 2, 1, all)).toBeNull()
    expect(restack([1, 2, 3], 0, 1, () => false)).toBeNull()
    expect(cleanOrder([2, 1, 2], 3)).toEqual([])
    expect(cleanOrder([2, 1], 3)).toEqual([])
    expect(handCss({}, 2, [2, 1])).toBe('.mstage .pitem:nth-child(2 of .pitem){z-index:1 !important}.mstage .pitem:nth-child(1 of .pitem){z-index:2 !important}')
  })

  it('depth, moved texts and typed lines: the workflow does the same as the editor, with the same code', async () => {
    const code = fs.readFileSync(dir + 'hand-text.js', 'utf8')
    expect(code).not.toMatch(/`|\$\{|<\/script/)
    const list = page.replace('</body>', '<script>var x=1,r2=sp.getBoundingClientRect();</script></body>')
    const run = (hand: object, n = 2) => runNode('hand-edit-apply.js', { screenshot_request: { html: list } }, { 'Merge Photo Paths': { row_number: 'r1', products: Array.from({ length: n }, () => ({})) }, 'Read Posts Rows': { row_number: 'r1', 'Hand edit': JSON.stringify({ parts: {}, n, fix: '', ...hand }) } })
    for (const [n, order, texts] of [[2, [2, 1], {}], [3, [3, 3, 1], { name: { x: 4, y: -9, s: 1.2, r: 30 } }], [1, [], { price: { x: 0, y: 12, s: 0.8, r: 0 }, other: { x: 9, y: 9, s: 1, r: 0 } }]] as [number, number[], Record<string, any>][]) {
      const out = await run({ order, texts }, n)
      expect(out.hand_css ?? '').toBe(handCss({}, n, order, texts))
      expect(out.hand_on).toBe(true)
    }
    const out = await run({ lines: [{ for: 'Old', name: 'New </script>' }] })
    expect(out.screenshot_request.html).toContain(`<script id="hand-text-code">${code}window.__handText([{"for":"Old","name":"New \\u003c/script>"}]);</script></body>`)
    expect(out.screenshot_request.html).toContain('r2=(window.__plain?')
    const opened = withFrameScript(out.screenshot_request.html)
    expect(opened.match(/id="hand-text-code"/g)).toHaveLength(1)
    expect(opened).not.toContain('window.__handText([{"for"')
    expect(withFrameScript(list)).toContain('r2=(window.__plain?')
  })

  it('saves depth, texts and lines only when they are used', () => {
    expect(Object.keys(handFields({}, 2, '', 'u1', 'Ali', { order: [], texts: { name: { x: 0, y: 0, s: 1, r: 0 } }, lines: [{ for: 'A', name: '' }, { for: 'B', name: 'B' }] })).sort()).toEqual(['at', 'by', 'byName', 'fix', 'n', 'parts'])
    const h = handFields({ name: { x: 5, y: 0, s: 1, r: 0 } }, 2, '', 'u1', 'Ali', { order: [2, 1], texts: { name: { x: 5, y: 0, s: 1, r: 9 } }, lines: [{ for: ' A ', name: 'Alpha  One' }] })
    expect(h.parts).toEqual({})
    expect(h.order).toEqual([2, 1])
    expect(h.texts).toEqual({ name: { x: 5, y: 0, s: 1, r: 0 } })
    expect(h.lines).toEqual([{ for: 'A', name: 'Alpha One' }])
    expect(cleanTexts(null)).toEqual({})
    expect(cleanLines(undefined)).toEqual([])
  })

  it('arranging has its own permission, which older roles that edit by hand have', () => {
    expect(asRole('r', { perms: ['designs.hand'], v: 37 })!.perms).toContain('designs.editor')
    expect(asRole('r', { perms: ['designs.hand'], v: 38 })!.perms).not.toContain('designs.editor')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).not.toContain('designs.editor')
  })

  it('a chosen photo is saved where the post editor keeps it: on the item, or by the kind of a PC build part', () => {
    const items = [{ category: 'Acc', name: 'A', manualPhoto: '', nextPhoto: true, layer: 'back' }, { category: 'Acc', name: 'B', manualPhoto: 'old', nextPhoto: false }]
    const post = { items, tweaks: { parts: { item2: { cut: 'main' } } } } as unknown as Post
    expect(photoFields(post, {})).toEqual({})
    expect(photoFields(post, { 1: 'new' })).toEqual({ items: [{ ...items[0], manualPhoto: 'new', nextPhoto: false }, items[1]] })
    expect([cutOf(post, 0), cutOf(post, 1)]).toEqual(['', 'main'])
    const parts = [{ slot: 'cpu', name: 'C', qty: 1 }, { slot: 'monitor', name: 'M', qty: 1 }, { slot: 'case', name: 'K', qty: 1 }]
    const build = { items: [items[0]], build: { parts, hero: '' }, partPhotos: { cpu: 'x', case: 'y' } } as unknown as Post
    expect(posterProducts(build).map((x) => x.slot)).toEqual(['case', 'cpu'])
    expect(photoFields(build, { 2: 'new' })).toEqual({ partPhotos: { cpu: 'new', case: 'y' } })
  })

  it('another photo has its own permission, which older roles that edit by hand have', () => {
    expect(asRole('r', { perms: ['designs.hand'], v: 41 })!.perms).toContain('designs.photos')
    expect(asRole('r', { perms: ['designs.hand'], v: 42 })!.perms).not.toContain('designs.photos')
    expect(BUILT_IN.find((r) => r.id === 'member')?.perms).not.toContain('designs.photos')
  })

  it('the cut-out webhook takes only a member asking for a photo of the website', async () => {
    const ask = (url: string, member: object = { name: 'm' }) => runNode('cut-photo-check.js', {}, { Member: member, 'Photo from the app': { body: { url, name: 'A', cut: 'x' } } })
    const good = 'https://static-eg.com/wp-content/uploads/2026/11/Jedel-KL69.png'
    expect(await ask(good)).toMatchObject({ ok: true, item_name: 'A', product_image_url: good, cut_mode: '' })
    expect((await ask(good, {})).error).toBe('Not a member')
    for (const bad of ['', 'http://static-eg.com/wp-content/a.png', 'https://static-eg.com.evil.com/wp-content/a.png', 'https://evil.com/?https://static-eg.com/wp-content/a.png', 'https://static-eg.com@evil.com/wp-content/a.png', 'https://static-eg.com/wp-admin/']) expect((await ask(bad)).ok).toBe(false)
  })

  it('saves who made it and keeps it small', () => {
    const h = handFields({ 1: { x: 3, y: 0, s: 1, r: 0 }, 2: { x: 0, y: 0, s: 1, r: 0 } }, 2, 'x'.repeat(3000), 'u1', 'Ali')
    expect(h.parts).toEqual({ 1: { x: 3, y: 0, s: 1, r: 0 } })
    expect(h.n).toBe(2)
    expect(h.fix.length).toBe(2000)
    expect(h.by).toBe('u1')
    expect(withFrameScript(page)).toContain("parent.postMessage({type:'hello'},'*');")
  })
})

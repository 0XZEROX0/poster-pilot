import fs from 'fs'
// @ts-expect-error a plain .mjs build script
import { bundle } from '../n8n/penalties/bundle.mjs'
import { describe, expect, it } from 'vitest'
import { cairoMs, toShifts, weekOf } from '../src/data/hr'
import { monthsToRead } from '../src/data/autopen'
import { toPenaltyRules } from '../src/data/penalties'
import { addDays, cairoNow } from '../src/data/logic'

// The workflow's two code nodes, run here with the bundle in front, the way n8n runs them.
const dir = new URL('../n8n/penalties/', import.meta.url).pathname
const read = (f: string) => fs.readFileSync(dir + f, 'utf8')
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
type Item = { json: unknown }
async function runNode(file: string, input: unknown[], nodes: Record<string, unknown[]>, ap = file !== 'which.js') {
  const $ = (name: string) => ({ first: () => ({ json: nodes[name][0] }), all: () => nodes[name].map((json) => ({ json })) })
  const fn = new AsyncFunction('$', '$input', (ap ? read('planner.bundle.js') + '\n' : '') + read(file))
  const out: Item[] = await fn($, { all: () => input.map((json) => ({ json })), first: () => ({ json: input[0] }) })
  return out[0].json as Record<string, any>
}
// Firestore REST values
const enc = (x: unknown): unknown => typeof x === 'string' ? { stringValue: x } : typeof x === 'boolean' ? { booleanValue: x } : typeof x === 'number' ? (Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x })
  : Array.isArray(x) ? { arrayValue: { values: x.map(enc) } } : x === null ? { nullValue: null } : { mapValue: { fields: Object.fromEntries(Object.entries(x as object).map(([k, v]) => [k, enc(v)])) } }
const base = 'projects/p/databases/(default)/documents'
const found = (id: string, data: object) => ({ found: { name: `${base}/${id}`, fields: (enc(data) as { mapValue: { fields: object } }).mapValue.fields } })

describe('Automatic penalties workflow', () => {
  it('ships the current app code', async () => {
    expect(await bundle()).toBe(read('planner.bundle.js'))
  })
  it('stops while switched off, then judges yesterday and appends the penalties', async () => {
    const today = cairoNow().date
    const y = addDays(today, -1)
    const shifts = { people: { ali: { name: 'Ali', plans: [{ from: '2026-01-01', days: weekOf({ s: '00:00', e: '00:30' }, []) }] }, mona: { name: 'Mona', plans: [{ from: '2026-01-01', days: weekOf({ s: '00:00', e: '00:30' }, []) }] } } }
    const settings = { projectId: 'p', dryRun: false, testFrom: '' }
    const off = await runNode('which.js', [found('hr/shifts', shifts)], { Settings: [settings] })
    expect(off.go).toBe(false)
    const on = { window: 30, cap: 5, list: [{ id: 'absent', name: 'Absent without notice', when: 'absent', steps: [{ warn: false, amount: 3, unit: 'days' }], on: true }, { id: 'late15', name: 'Late', when: 'late', from: 1, to: 0, steps: [{ warn: true, amount: 0, unit: 'days' }], on: true }], auto: { on: true, from: y, skip: [] } }
    const which = await runNode('which.js', [[found('hr/shifts', shifts), found('hr/penalties', on), found('hr/settings', { grace: 10 })]], { Settings: [settings] })
    expect(which.go).toBe(true)
    expect(which.names).toContain(`${base}/attendance/ali_${y.slice(0, 7)}`)
    // The same months the app's own code picks.
    expect(which.names).toEqual(monthsToRead(today, toPenaltyRules(on), toShifts(shifts), '').map((n) => `${base}/${n}`))
    for (const last of ['', addDays(today, -3)]) {
      const long = { ...on, window: 365, auto: { on: true, from: addDays(today, -20), skip: ['mona'] } }
      const w2 = await runNode('which.js', [[found('hr/shifts', shifts), found('hr/penalties', long), ...(last ? [found('hr/autopen', { last })] : [])]], { Settings: [settings] })
      expect(w2.names).toEqual(monthsToRead(today, toPenaltyRules(long), toShifts(shifts), last).map((n) => `${base}/${n}`))
    }
    const mona = `attendance/mona_${y.slice(0, 7)}`
    const plan = await runNode('plan.js', [found(mona, { uid: 'mona', month: y.slice(0, 7), days: { [y.slice(8)]: { in: cairoMs(y, '00:20'), out: cairoMs(y, '00:30') } }, pens: [] })], {
      Settings: [settings], 'Which days': [which],
      'Read waiting days off': [{ readTime: 'x' }],
    })
    expect(plan.dates).toEqual([y])
    expect(plan.save).toBe(true)
    expect(plan.lines).toEqual([`Ali ${y}: Absent without notice (3 days)`, `Mona ${y}: Late · 20 min (warning)`])
    const ali = plan.writes.find((x: any) => x.update?.name.endsWith(`ali_${y.slice(0, 7)}`))
    expect(ali.currentDocument).toEqual({ exists: false })
    expect(ali.updateMask.fieldPaths).toEqual(['uid', 'month', 'days'])
    expect(ali.updateTransforms[0].appendMissingElements.values[0].mapValue.fields).toMatchObject({ rule: { stringValue: 'absent' }, amount: { integerValue: '3' }, auto: { booleanValue: true }, when: { stringValue: 'absent' } })
    const monaW = plan.writes.find((x: any) => x.update?.name.endsWith(mona))
    expect(monaW.currentDocument).toEqual({ exists: true })
    expect(monaW.updateMask.fieldPaths).toEqual(['uid', 'month'])
    expect(plan.writes.find((x: any) => x.update?.name.endsWith('hr/autopen')).update.fields.last).toEqual({ stringValue: y })
    expect(plan.writes.some((x: any) => x.update?.fields?.act?.stringValue === 'hr.auto_penalties')).toBe(true)
    // Each person hears about theirs under the bell: what was taken off, or that it is only a warning.
    const news = plan.writes.filter((x: any) => x.update?.name.includes('/tasks/'))
    expect(news.map((x: any) => [x.update.fields.to.stringValue, x.update.fields.title.stringValue, x.update.fields.ref.stringValue])).toEqual([['ali', 'Penalty', `ali_${y.slice(0, 7)}`], ['mona', 'Warning', `mona_${y.slice(0, 7)}`]])
    expect(news[0].update.fields.pen.mapValue.fields).toMatchObject({ amount: { integerValue: '3' }, unit: { stringValue: 'days' }, warn: { booleanValue: false }, auto: { booleanValue: true }, date: { stringValue: y } })
    expect(news[1].update.fields).toMatchObject({ from: { stringValue: 'system' }, read: { booleanValue: false }, done: { booleanValue: false }, note: { stringValue: 'Late · 20 min' } })
    expect(news[0].currentDocument).toEqual({ exists: false })
    // A day-off request still waiting covers Ali's day: his absence is left for HR.
    const waitingPlan = await runNode('plan.js', [], { Settings: [settings], 'Which days': [which], 'Read waiting days off': [[{ document: { fields: (enc({ uid: 'ali', from: y, to: y }) as any).mapValue.fields } }]] })
    expect(waitingPlan.lines).toEqual([`Mona ${y}: Absent without notice (3 days)`])
    expect(waitingPlan.waiting).toBe(1)
    // A test run saves nothing.
    const test = await runNode('which.js', [[found('hr/shifts', shifts), found('hr/penalties', { ...on, auto: { on: false, from: '', skip: [] } })]], { Settings: [{ ...settings, testFrom: y }] })
    expect(test.go).toBe(true)
    const tplan = await runNode('plan.js', [], { Settings: [{ ...settings, testFrom: y }], 'Which days': [test], 'Read waiting days off': [] })
    expect(tplan.save).toBe(false)
    expect(tplan.added).toBe(2)
  })
})

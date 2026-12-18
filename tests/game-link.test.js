// js/station.js ของเกม Bee-math (ถ้ามีโฟลเดอร์อยู่ข้าง ๆ): รับลิงก์จากหน้าสถานี แถบภารกิจ และหน้าต่างครบภารกิจ
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const GAME_DIR = process.env.BEE_MATH_DIR || new URL('../../Bee-math', import.meta.url).pathname
const has = fs.existsSync(`${GAME_DIR}/js/station.js`)
const TOKEN = '11111111-2222-3333-4444-555555555555'
const BACK = 'https://juckanapong.github.io/station-rotation-checkin/#/station/2'

function load(search, reply) {
  const store = {}, toasts = []
  const ctx = {
    location: { search, pathname: '/Bee-math/', hash: '', href: '' }, history: { replaceState() {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: (k) => { delete store[k] } },
    window: { BEEMATH_CONFIG: { stationUrl: 'https://x.supabase.co', stationKey: 'k' }, addEventListener() {} },
    fetch: async () => ({ status: 200, ok: true, json: async () => reply() }),
    setTimeout: () => 0, clearTimeout() {}, URLSearchParams, URL, JSON, Date, Number, Math,
    showToast: (m) => toasts.push(m), render() {}, icon: () => '<svg></svg>', bee: () => '<svg></svg>',
    UI: { view: 'result', sheet: null }, SHEETS: {}, ACT: {}, console,
  }
  vm.createContext(ctx)
  vm.runInContext(fs.readFileSync(`${GAME_DIR}/js/station.js`, 'utf8'), ctx)
  const state = () => JSON.parse(store['beemath-station'] || 'null')
  return { ctx, state, toasts }
}
const q = (o) => '?' + new URLSearchParams(o)
const tick = () => new Promise((r) => setTimeout(r, 20))

test('เกม: รับลิงก์จากหน้าสถานี และพากลับได้เฉพาะเว็บสถานี', { skip: !has && 'ไม่มีโฟลเดอร์ Bee-math' }, () => {
  const ok = load(q({ station: TOKEN, goal: '2.8', have: '1.0', back: BACK }), () => ({}))
  assert.deepEqual(ok.state().goal, [2, 8]); assert.deepEqual(ok.state().have, [1, 0]); assert.equal(ok.state().back, BACK)
  assert.match(ok.ctx.stationBarHTML(), /บทเรียน 1\/2 · ผึ้งเร่งรีบ 0\/8/)
  assert.match(ok.ctx.stationBarHTML(), /data-act="station-back"/)
  ok.ctx.ACT['station-back'](); assert.equal(ok.ctx.location.href, BACK)

  for (const bad of ['https://evil.example/#/station/2', 'javascript:alert(1)', 'https://juckanapong.github.io/other/']) {
    const b = load(q({ station: TOKEN, goal: '2.8', back: bad }), () => ({}))
    assert.equal(b.state().back, null, bad)
    assert.doesNotMatch(b.ctx.stationBarHTML(), /station-back/)
  }
  // ระหว่างทำโจทย์ไม่แสดงแถบ
  ok.ctx.UI.view = 'lesson'; assert.equal(ok.ctx.stationBarHTML(), '')
})

test('เกม: ครบเกณฑ์แล้วเปิดหน้าต่างพากลับไปส่ง ครั้งเดียว', { skip: !has && 'ไม่มีโฟลเดอร์ Bee-math' }, async () => {
  let lessons = 1
  const g = load(q({ station: TOKEN, goal: '2.8', have: '0.0', back: BACK }), () => ({ ok: true, lessons, timed: 3 }))
  g.ctx.stationReport('lesson', 'u1l1', true, 6, 6); await tick()
  assert.equal(g.state().met, false); assert.match(g.toasts.at(-1), /บทเรียน 1\/2 · ผึ้งเร่งรีบ 3\/8/)
  lessons = 2
  g.ctx.stationReport('lesson', 'u1l2', true, 6, 6); await tick()
  assert.equal(g.state().met, true)
  g.ctx.stationCheckDone(); assert.equal(g.ctx.UI.sheet?.type, 'station-done')
  assert.match(g.ctx.SHEETS['station-done'](), /กลับไปส่งที่สถานี/)
  g.ctx.UI.sheet = null; g.ctx.stationCheckDone(); assert.equal(g.ctx.UI.sheet, null, 'ไม่เด้งซ้ำ')
  assert.match(g.ctx.stationBarHTML(), /กลับไปส่ง/)

  // เปิดเกมอีกครั้งตอนครบแล้ว: ไม่เด้งฉลองซ้ำ
  const again = load(q({ station: TOKEN, goal: '2.8', have: '2.3', back: BACK }), () => ({}))
  assert.equal(again.state().met, true); again.ctx.stationCheckDone(); assert.equal(again.ctx.UI.sheet, null)
})

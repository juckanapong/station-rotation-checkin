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
    fetch: async (url, opt) => { const r = reply(url, JSON.parse(opt.body)); const http = r?.http ?? 200; return { status: http, ok: http < 400, json: async () => r } },
    setTimeout: () => 0, clearTimeout() {}, URLSearchParams, URL, JSON, Date, Number, Math,
    showToast: (m) => toasts.push(m), render() {}, esc: (x) => String(x), SFX: { play() {} }, navigator: {}, icon: () => '<svg></svg>', bee: () => '<svg></svg>',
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

test('เกม: ครบเกณฑ์แล้วเปิดหน้าต่างส่งผ่านสถานี ครั้งเดียว', { skip: !has && 'ไม่มีโฟลเดอร์ Bee-math' }, async () => {
  let lessons = 1
  const g = load(q({ station: TOKEN, goal: '2.8', have: '0.0', back: BACK }), () => ({ ok: true, lessons, timed: 3 }))
  g.ctx.stationReport('lesson', 'u1l1', true, 6, 6); await tick()
  assert.equal(g.state().met, false); assert.match(g.toasts.at(-1), /บทเรียน 1\/2 · ผึ้งเร่งรีบ 3\/8/)
  lessons = 2
  g.ctx.stationReport('lesson', 'u1l2', true, 6, 6); await tick()
  assert.equal(g.state().met, true)
  g.ctx.stationCheckDone(); assert.equal(g.ctx.UI.sheet?.type, 'station-done')
  assert.match(g.ctx.SHEETS['station-done'](g.ctx.UI.sheet), /ส่งและผ่าน Station 2/)
  g.ctx.UI.sheet = null; g.ctx.stationCheckDone(); assert.equal(g.ctx.UI.sheet, null, 'ไม่เด้งซ้ำ')
  assert.match(g.ctx.stationBarHTML(), /ส่งเลย/)

  // เปิดเกมอีกครั้งตอนครบแล้ว: ไม่เด้งฉลองซ้ำ
  const again = load(q({ station: TOKEN, goal: '2.8', have: '2.3', back: BACK }), () => ({}))
  assert.equal(again.state().met, true); again.ctx.stationCheckDone(); assert.equal(again.ctx.UI.sheet, null)
})

test('เกม: ส่งผ่าน Station 2 จากในเกม', { skip: !has && 'ไม่มีโฟลเดอร์ Bee-math' }, async () => {
  const calls = []
  let answer = { ok: false, reason: 'rejected', message: 'เกมยังส่งผลไม่ถึงเกณฑ์' }
  const g = load(q({ station: TOKEN, goal: '2.8', have: '2.0', back: BACK }), (url, body) => {
    calls.push([url.split('/').pop(), body])
    return url.endsWith('game_submit') ? answer : { ok: true, lessons: 2, timed: 0 }
  })
  assert.equal(g.state().met, true)
  assert.match(g.ctx.stationBarHTML(), /data-act="station-open"/)
  g.ctx.ACT['station-open'](); const sh = g.ctx.UI.sheet
  assert.match(g.ctx.SHEETS['station-done'](sh), /ส่งและผ่าน Station 2[^]*disabled|disabled[^>]*>ส่งและผ่าน/)

  g.ctx.ACT['station-unsure']({ u: 'bar' }); assert.equal(sh.unsure, 'bar')
  await g.ctx.ACT['station-submit'](); assert.equal(sh.err, 'เกมยังส่งผลไม่ถึงเกณฑ์'); assert.notEqual(g.state().passed, true)

  answer = { ok: true, status: 'passed' }
  await g.ctx.ACT['station-submit']()
  assert.deepEqual(calls.at(-1), ['game_submit', { p_token: TOKEN, p_unsure: 'bar' }])
  assert.equal(g.state().passed, true)
  assert.match(g.ctx.SHEETS['station-done'](sh), /ผ่าน Station 2 แล้ว/)
  assert.match(g.ctx.stationBarHTML(), /ส่งผ่านสถานีแล้ว/)
  g.ctx.stationReport('lesson', 'u1l3', true, 6, 6); await tick()
  assert.equal(calls.filter(([f]) => f === 'game_report').length, 0, 'ผ่านแล้วไม่ส่งผลเพิ่ม')

  // ฐานข้อมูลยังไม่มี game_submit → พากลับไปส่งที่หน้าสถานี
  const old = load(q({ station: '99999999-2222-3333-4444-555555555555', goal: '2.8', have: '2.0', back: BACK }),
    () => ({ http: 404, code: 'PGRST202', message: 'Could not find the function' }))
  old.ctx.ACT['station-open'](); old.ctx.ACT['station-unsure']({ u: 'none' }); await old.ctx.ACT['station-submit']()
  const html = old.ctx.SHEETS['station-done'](old.ctx.UI.sheet)
  assert.match(html, /กลับไปส่งที่หน้าสถานี/); assert.doesNotMatch(html, /station-submit/)
})

// ทดสอบตรรกะในหน้าเว็บ (ไม่ต้องต่อฐานข้อมูล): ตรวจสมการ รายชื่อ สมุดผึ้ง จอห้องเรียน โต๊ะ S1 ตัวเรียก RPC
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEquation } from '../src/equation.js'
import { parseRoster, rosterReady } from '../src/roster.js'
import { myRecap } from '../src/recap.js'
import { beeLine } from '../src/commentary.js'
import { stationTable, groupAtS1 } from '../src/table1.js'
import { expectedStation, roundFor } from '../src/config.js'
import { checkDb } from '../src/health.js'
import { balPerItem } from '../src/summary.js'

test('ลำดับหมุนเวียน: ทุกกลุ่มได้ครบ 3 สถานี และแต่ละรอบไม่ชนกัน', () => {
  for (const g of [1, 2, 3]) assert.deepEqual([1, 2, 3].map((r) => expectedStation(g, r)).sort(), [1, 2, 3])
  for (const r of [1, 2, 3]) assert.deepEqual([1, 2, 3].map((g) => expectedStation(g, r)).sort(), [1, 2, 3])
  for (const g of [1, 2, 3]) for (const s of [1, 2, 3]) assert.equal(expectedStation(g, roundFor(g, s)), s)
})

test('ตรวจสมการด้วยการแทนค่า', () => {
  const st = (eq, x) => checkEquation(eq, x).status
  assert.equal(st('2x + 3 = 11', '4'), 'ok')
  assert.equal(st('2(x + 3) = 14', '4'), 'ok')
  assert.equal(st('3a − 4 = 11', '5'), 'ok') // ตัวแปรอื่น + ลบแบบยูนิโค้ด
  assert.equal(st('x/2 = 1.5', '3'), 'ok')
  assert.equal(st('2x + 3 = 11', '5'), 'false')
  assert.equal(st('x = 4', '4'), 'trivial')
  assert.equal(st('2x + 3 = 11', 'สี่'), 'badx')
  assert.equal(st('2x + 3y = 11', '4'), 'invalid')
  assert.equal(st('2x+3=11; drop table students', '4'), 'invalid')
  assert.equal(st('', '4'), 'empty')
  assert.equal(checkEquation('3x + 4 = 19', '5').sub, '3(5) + 4 = 19')
})

test('วางรายชื่อ: แบ่งกลุ่มอัตโนมัติให้ต่างกันไม่เกิน 1 คน', () => {
  const names = (n) => Array.from({ length: n }, (_, i) => `คน${i + 1}`).join('\n')
  assert.deepEqual(parseRoster(names(7)).sizes, [3, 2, 2])
  assert.deepEqual(parseRoster(names(14)).sizes, [5, 5, 4])
  assert.deepEqual(parseRoster(names(3)).sizes, [1, 1, 1])
})

test('วางรายชื่อ: อ่านได้หลายรูปแบบ และจับข้อผิดพลาด', () => {
  const r = parseRoster('1,มายด์,2\n2. ฟ้า\nใบเตย\t3\n7 ภูมิ')
  assert.deepEqual(r.rows.map((x) => [x.number, x.name]), [[1, 'มายด์'], [2, 'ฟ้า'], [3, 'ใบเตย'], [7, 'ภูมิ']])
  assert.equal(r.rows[0].group_no, 2); assert.equal(r.rows[2].group_no, 3)
  assert.deepEqual(r.errors, [])
  assert.match(parseRoster('1,ก\n1,ข').errors.join(), /เลขที่ซ้ำ/)
  assert.match(parseRoster('1,ก,4').errors.join(), /กลุ่มต้องเป็น/)
})

test('วางรายชื่อต่อท้าย: เติมกลุ่มที่คนน้อยก่อน', () => {
  const r = parseRoster('ก\nข\nค', 10, [4, 2, 3])
  assert.deepEqual(r.rows.map((x) => x.group_no), [2, 2, 3]) // 4/2/3 → 4/3/3 → 4/4/3 → 4/4/4
  assert.equal(r.fill, true)
})

test('เช็กรายชื่อก่อนเริ่มคาบ', () => {
  const s = (name, g) => ({ name, group_no: g, active: true })
  assert.equal(rosterReady([s('ก', 1), s('ข', 2), s('ค', 3)]).ok, true)
  assert.match(rosterReady([s('นักเรียน 1', 1), s('ข', 2), s('ค', 3)]).issues.join(), /ชื่อตัวอย่าง/)
  assert.match(rosterReady([s('ก', 1), s('ข', 1)]).issues.join(), /ไม่มีสมาชิก/)
  assert.match(rosterReady([]).issues.join(), /ยังไม่มีรายชื่อ/)
})

test('สมุดผึ้ง: สรุปงานแต่ละสถานีและสิ่งที่ควรฝึกต่อ', () => {
  const questions = [{ label: '2', hint: 'Bee Book หน้า 18' }, { label: '3', hint: 'Bee Book หน้า 20' }]
  const r = myRecap({
    questions,
    checkins: [
      { station_id: 1, status: 'passed', details: { kind: 'balance', equation: '2x + 3 = 11', x: '4', unsure: 'same' } },
      { station_id: 2, status: 'passed', details: { kind: 'game', lessons: ['u1l1', 'u1l2'], timed: 8, unsure: 'none' } },
      { station_id: 3, status: 'in_progress', score: 3, max_score: 5, details: { kind: 'exit', unsure: 'cut', wrong: ['2', '3'] } },
    ],
  })
  assert.equal(r.passed, 2)
  assert.equal(r.rows[0].line, '2x + 3 = 11 ได้ x = 4')
  assert.match(r.rows[1].line, /ผ่านบทเรียน 2 บท · ผึ้งเร่งรีบ 8 ข้อ/)
  assert.match(r.rows[2].line, /3\/5 ยังไม่ผ่าน/)
  // ข้อ 2 ใช้หน้าเดียวกับเรื่องที่ไม่มั่นใจ (ตัดส่วนที่เท่ากัน) จึงไม่ขึ้นซ้ำ
  assert.deepEqual(r.next.map((n) => n.st), [1, 3, 3])
  assert.equal(r.next.filter((n) => /หน้า 18/.test(n.todo)).length, 1)
})

test('Station 1 เช็กความเข้าใจ: สมุดผึ้งบอกข้อที่ยังพลาดและจอใน PhET · ครูเห็นรายข้อ', () => {
  const chk = (items, unsure) => ({ kind: 'bal_check', attempts: 1, unsure, items, wrong: Object.keys(items).filter((k) => !items[k]), need: 3 })
  const r = myRecap({
    questions: [], balance: [{ label: '2', hint: 'ลองดูหน้า Operations ใน PhET' }],
    checkins: [{ station_id: 1, status: 'in_progress', score: 2, max_score: 4, details: chk({ 1: true, 2: false, 3: false, 4: true }, 'bar') }],
  })
  assert.equal(r.rows[0].line, 'เช็กความเข้าใจ 2/4 ยังไม่ผ่าน')
  assert.deepEqual(r.next.map((n) => n.topic), ['ตาชั่งกับบาร์โมเดล', 'ข้อ 2 ทำเหมือนกันทั้งสองข้าง', 'ข้อ 3 แก้สมการทีละขั้น'])
  assert.equal(r.next[1].todo, 'ลองดูหน้า Operations ใน PhET')
  const ok = myRecap({ questions: [], checkins: [{ station_id: 1, status: 'passed', score: 4, max_score: 4, details: chk({ 1: true, 2: true, 3: true, 4: true }, 'none') }] })
  assert.equal(ok.rows[0].line, 'เช็กความเข้าใจ 4/4'); assert.equal(ok.next.length, 0)

  const per = balPerItem([
    { student_id: 1, details: chk({ 1: true, 2: false, 3: true, 4: true }) },
    { student_id: 2, details: chk({ 1: true, 2: false, 3: false, 4: true }) },
    { student_id: 3, details: { kind: 'balance', unsure: 'same' } },
  ])
  assert.deepEqual(per.map((p) => p.pct), [100, 0, 50, 100])
  assert.deepEqual(per[1].wrong, [1, 2])
  const t = stationTable({ group: 1, students: [{ id: 1, number: 1, name: 'ก', group_no: 1, active: true }],
    checkins: [{ student_id: 1, station_id: 1, status: 'passed', score: 3, max_score: 4, details: chk({ 1: true, 2: true, 3: false, 4: true }, 'order') }] })
  assert.equal(t.rows[0].state, 'passed'); assert.equal(t.sent, 1)
  assert.deepEqual(t.items[2].wrong.map((x) => x.name), ['ก']); assert.equal(t.prompts[0].id, 'order')
})

test('น้องผึ้งพากย์สด: เลือกเหตุการณ์ตามความสำคัญ และไม่ขึ้นชื่อคนที่ยังไม่เช็คอิน', () => {
  const base = { round: 2, running: true, elapsedMs: 5 * 60000, remainingMs: 10 * 60000, freshPass: null, hives: {}, notIn: 0, total: 9 }
  assert.equal(beeLine({ ...base, running: false }).key, 'idle')
  assert.equal(beeLine({ ...base, remainingMs: 0 }).key, 'up-2')
  assert.equal(beeLine({ ...base, elapsedMs: 10000 }).key, 'start-2')
  assert.equal(beeLine({ ...base, remainingMs: 30000 }).key, 'last-2')
  const hives = { 1: [{ passed: [1, 2, 3] }, { passed: [1, 2, 3] }] }
  const p = beeLine({ ...base, hives, freshPass: { name: 'มายด์', station: 2, group: 1, key: 'k' } })
  assert.equal(p.mood, 'happy'); assert.match(p.text, /มายด์ ผ่าน S2.*รวงกลุ่ม 1 เต็มแล้ว/)
  const late = beeLine({ ...base, notIn: 3 })
  assert.match(late.text, /ยังไม่เช็คอินรอบนี้ 3 คน/)
})

test('โต๊ะ S1: กลุ่มที่อยู่ S1 แต่ละรอบ และรวมสมการเดียวกัน', () => {
  assert.deepEqual([1, 2, 3].map((r) => groupAtS1(r, true)), [1, 3, 2])
  assert.equal(groupAtS1(1, false), null)
  const students = [1, 2, 3].map((id) => ({ id, number: id, name: 'ค' + id, group_no: 1, active: true }))
  const bal = (equation, unsure) => ({ kind: 'balance', equation, x: '4', steps: 'เอา 3 ออก', unsure })
  const t = stationTable({
    group: 1, students,
    checkins: [
      { student_id: 1, station_id: 1, status: 'passed', details: bal('2x + 3 = 11', 'same') },
      { student_id: 2, station_id: 1, status: 'passed', details: bal('2x+3=11', 'same') },
      { student_id: 3, station_id: 1, status: 'in_progress', details: null },
    ],
  })
  assert.equal(t.total, 3); assert.equal(t.passed, 2); assert.equal(t.inside, 1)
  assert.equal(t.equations.length, 1); assert.equal(t.equations[0].who.length, 2)
  assert.equal(t.prompts[0].id, 'same'); assert.equal(t.fromGroup, true)
})

test('ตรวจรุ่นฐานข้อมูล: เน็ตหลุดไม่เตือนว่าฐานข้อมูลผิดรุ่น', async () => {
  const down = { rpc: async () => ({ data: null, error: { message: 'Failed to fetch' } }) }
  const r = await checkDb(down, { stations: [], questions: [] })
  assert.equal(r.offline, true); assert.equal(r.ok, true)
})

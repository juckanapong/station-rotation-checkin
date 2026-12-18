// ตรวจคลังโจทย์เช็กความเข้าใจ Station 1 (scripts/balance-bank.mjs): ตาชั่งสมดุลจริง ตัวเลือกถูกข้อเดียว
// ขั้นตอนข้อ 3 แก้ได้จริง บาร์โมเดลสองแท่งยาวเท่ากัน และ SQL ในไฟล์ supabase ตรงกับคลัง (ไม่ตรง: node scripts/balance-bank.mjs --write)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildBank, bankSql, BEGIN, END } from '../scripts/balance-bank.mjs'
import { checkEquation } from '../src/equation.js'

const bank = buildBank()
const sum = (row) => row.reduce((n, s) => n + s.w, 0)
const near = (a, b) => Math.abs(a - b) < 1e-9
// เหมือน applyOp ในหน้านักเรียน และ _bal_steps_ok ใน SQL: ax + b = c
const apply = ({ a, b, c }, op) => {
  const k = Number(op.slice(1))
  if (op[0] === '+') return { a, b: b + k, c: c + k }
  if (op[0] === '-') return { a, b: b - k, c: c - k }
  if (op[0] === '*') return { a: a * k, b: b * k, c: c * k }
  return { a: a / k, b: b / k, c: c / k }
}
const solved = (q, ops) => { const e = ops.reduce(apply, q.eq); return near(e.a, 1) && near(e.b, 0) && near(e.c, q.answer) }

test('คลังตาชั่ง: 4 ข้อ ข้อละ 8 แบบ โจทย์ไม่ซ้ำ', () => {
  for (const slot of [1, 2, 3, 4]) {
    const rows = bank.filter((r) => r.slot === slot)
    assert.equal(new Set(rows.map((r) => r.variant)).size, 8, `ข้อ ${slot}`)
    assert.ok(rows.every((r) => r.label === String(slot) && r.hint), `ข้อ ${slot} ต้องมีคำใบ้`)
  }
  const key = (r) => JSON.stringify([r.question, r.figure, r.eq])
  assert.equal(new Set(bank.map(key)).size, bank.length)
})

test('คลังตาชั่ง: ตาชั่งในรูปสมดุลจริง และค่า x เป็นจำนวนเต็มบวก', () => {
  for (const r of bank.filter((x) => x.figure)) {
    const { l, r: rt } = r.figure
    const x = (rt.n - l.n) / (l.x - rt.x)
    assert.ok(Number.isInteger(x) && x > 0, `ข้อ ${r.label} แบบ ${r.variant}: x = ${x}`)
    if (r._x !== undefined) assert.equal(r._x, x)
  }
})

test('คลังตาชั่ง: ข้อเลือกตอบมีคำตอบถูกข้อเดียว และตำแหน่งข้อถูกกระจาย', () => {
  for (const r of bank.filter((x) => x.kind === 'choice')) {
    assert.equal(r.choices.length, 4)
    assert.equal(new Set(r.choices.map((c) => JSON.stringify(c))).size, 4, r.question)
    assert.ok(r.correct_index >= 0 && r.correct_index < 4)
  }
  // ข้อ 1: สมการที่ถูกเป็นสมการของตาชั่งนี้ (ตัวลวงอาจบังเอิญได้ x เท่ากัน แต่ต้องไม่ใช่สมการเดียวกัน)
  for (const r of bank.filter((x) => x.slot === 1)) {
    assert.equal(checkEquation(r.choices[r.correct_index], r._x).status, 'ok', r.choices[r.correct_index])
    const { l, r: rt } = r.figure
    r.choices.forEach((c, i) => { if (i !== r.correct_index) assert.notEqual(c.replace(/\s/g, ''), r.choices[r.correct_index].replace(/\s/g, '')) })
    assert.ok(r.choices[r.correct_index].includes(String(l.n)) && r.choices[r.correct_index].includes(String(rt.n)))
  }
  for (const slot of [1, 2, 4]) {
    const pos = bank.filter((r) => r.slot === slot).map((r) => r.correct_index)
    assert.deepEqual([0, 1, 2, 3].map((i) => pos.filter((p) => p === i).length), [2, 2, 2, 2], `ข้อ ${slot}`)
  }
})

test('คลังตาชั่ง: ข้อ 3 เฉลยทีละขั้นแก้ได้จริง ลำดับสลับแก้ไม่ได้', () => {
  for (const r of bank.filter((x) => x.kind === 'steps')) {
    assert.equal(new Set(r.ops).size, r.ops.length)
    assert.ok(r.ops.length <= 6)
    assert.ok(r.solution.steps.every((op) => r.ops.includes(op)))
    assert.ok(solved(r, r.solution.steps), `แบบ ${r.variant}`)
    assert.ok(!solved(r, [...r.solution.steps].reverse()), `แบบ ${r.variant}: หารก่อนไม่ควรนับว่าถูก`)
    assert.equal(r.answer, (r.eq.c - r.eq.b) / r.eq.a)
  }
  // ปุ่มที่ถูกไม่ได้อยู่ตำแหน่งเดิมทุกแบบ
  assert.ok(new Set(bank.filter((x) => x.kind === 'steps').map((r) => r.ops.indexOf(r.solution.steps[0]))).size > 1)
})

test('คลังตาชั่ง: ข้อ 4 บาร์โมเดลทุกตัวเลือกสองแท่งยาวเท่ากัน ตัวที่ถูกตรงกับตาชั่ง', () => {
  for (const r of bank.filter((x) => x.slot === 4)) {
    r.choices.forEach(({ bar }, i) => assert.ok(near(sum(bar.rows[0]), sum(bar.rows[1])), `แบบ ${r.variant} ตัวเลือก ${i + 1}`))
    const top = r.choices[r.correct_index].bar.rows[0]
    assert.equal(top.filter((s) => s.x).length, r.figure.l.x)
    assert.ok(top.some((s) => !s.x && Number(s.t) === r.figure.l.n))
    assert.deepEqual(r.solution.bar, r.choices[r.correct_index].bar)
  }
})

test('คลังตาชั่ง: ไฟล์ SQL ตรงกับ scripts/balance-bank.mjs', () => {
  const sql = bankSql()
  for (const f of ['migrate_balance_check.sql', 'schema.sql', 'repair_all.sql']) {
    const s = fs.readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8')
    assert.equal(s.slice(s.indexOf(BEGIN), s.indexOf(END) + END.length), sql, `${f} ยังเป็นคลังโจทย์รุ่นเก่า: รัน node scripts/balance-bank.mjs --write`)
  }
})

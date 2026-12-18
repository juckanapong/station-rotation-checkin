// ตรวจคลังข้อสอบ Station 3 (scripts/exit-bank.mjs): ทุกข้อคำนวณถูก ตัวเลือกผิดไม่บังเอิญถูก แท่งยาวตามค่าจริง
// และคำสั่ง SQL ในไฟล์ supabase ตรงกับคลังข้อสอบ (ถ้าไม่ตรง ให้รัน node scripts/exit-bank.mjs --write)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildBank, bankSql, BEGIN, END } from '../scripts/exit-bank.mjs'
import { checkEquation } from '../src/equation.js'

const bank = buildBank()
const sum = (row) => row.reduce((n, s) => n + s.w, 0)

test('คลังข้อสอบ: 4 ข้อ ข้อละ 12 แบบ ข้อ 4ก กับ 4ข คู่กันทุกแบบ', () => {
  for (const slot of [1, 2, 3, 4]) {
    const vs = new Set(bank.filter((r) => r.slot === slot).map((r) => r.variant))
    assert.equal(vs.size, 12, `ข้อ ${slot}`)
  }
  for (let v = 1; v <= 12; v++) assert.deepEqual(bank.filter((r) => r.slot === 4 && r.variant === v).map((r) => r.label), ['4ก', '4ข'])
  assert.equal(new Set(bank.map((r) => r.question)).size, bank.length, 'โจทย์ไม่ควรซ้ำกัน')
})

test('คลังข้อสอบ: ข้อเลือกตอบมีคำตอบถูกข้อเดียว และตำแหน่งข้อถูกกระจาย', () => {
  for (const r of bank.filter((x) => x.kind === 'choice')) {
    assert.equal(r.choices.length, 4)
    assert.equal(new Set(r.choices).size, 4, r.question)
    r.choices.forEach((c, i) => {
      const st = checkEquation(c, r._x).status
      assert.equal(st === 'ok', i === r.correct_index, `${r.label} แบบ ${r.variant}: "${c}" ได้ ${st}`)
    })
  }
  for (const label of ['1', '4ก']) {
    const at = bank.filter((r) => r.label === label).map((r) => r.correct_index)
    for (let i = 0; i < 4; i++) assert.equal(at.filter((a) => a === i).length, 3, `ข้อ ${label} ข้อถูกอยู่ตำแหน่ง ${i + 1}`)
  }
})

test('คลังข้อสอบ: คำตอบตัวเลขถูก แท่งบนกับล่างยาวเท่ากัน และเฉลยลงท้ายด้วยคำตอบ', () => {
  for (const r of bank) {
    if (r._eq) assert.equal(checkEquation(r._eq, r._x).status, 'ok', `${r.label} แบบ ${r.variant}: ${r._eq}`)
    if (r.kind === 'number') {
      assert.ok(Number.isInteger(r.answer) && r.answer > 0, r.question)
      assert.ok(r.unit, `${r.label} แบบ ${r.variant} ไม่มีหน่วย`)
      assert.match(r.solution.text, new RegExp(`(= ${r.answer}\\b)`), `${r.label} แบบ ${r.variant}: เฉลยไม่มีคำตอบ`)
    }
    const fig = r.figure || r.solution.figure
    if (!fig) continue
    const [top, bottom] = fig.rows
    if (r.slot !== 2) assert.equal(sum(top), sum(bottom), `${r.label} แบบ ${r.variant}: แท่งยาวไม่เท่ากัน`)
    else {
      // ข้อ 2: เทียบกัน (แท่งล่างยาวกว่าเท่ากับคำตอบ) หรือส่วนรวม/ส่วนย่อย (ยาวเท่ากัน)
      const d = sum(bottom) - sum(top)
      assert.ok(d === 0 || d === r.answer || d === -r.answer || bottom.some((s) => s.ghost), `ข้อ 2 แบบ ${r.variant}`)
      assert.ok([...top, ...bottom].some((s) => s.x && s.w === r.answer), `ข้อ 2 แบบ ${r.variant}: ส่วน ? ต้องยาวเท่าคำตอบ`)
    }
  }
})

test('คลังข้อสอบ: ไฟล์ SQL ตรงกับ scripts/exit-bank.mjs', () => {
  const sql = bankSql()
  for (const f of ['migrate_exit_story.sql', 'schema.sql', 'repair_all.sql']) {
    const s = fs.readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8')
    assert.equal(s.slice(s.indexOf(BEGIN), s.indexOf(END) + END.length), sql, `${f} ยังเป็นคลังข้อสอบรุ่นเก่า: รัน node scripts/exit-bank.mjs --write`)
  }
})

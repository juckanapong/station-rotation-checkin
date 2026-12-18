// คลังโจทย์ "เช็กความเข้าใจ" ของ Station 1 (ชั่ง (มันส์) เถอะ · ครูสอนด้วย PhET Equality Explorer)
// 4 ข้อ ข้อละ 8 แบบ นักเรียนแต่ละคนได้ 1 แบบต่อข้อ (สุ่มด้วยรหัสคาบ + รหัสนักเรียน ใน public._bal_pick)
//   ข้อ 1 อ่านตาชั่งแล้วเขียนสมการ (หน้า Variables) · ข้อ 2 ทำเหมือนกันทั้งสองข้าง (หน้า Operations)
//   ข้อ 3 แก้สมการทีละขั้น (Solve It!) · ข้อ 4 ตาชั่งกับบาร์โมเดล (เชื่อมกับ Station 3)
// แก้โจทย์ที่ไฟล์นี้ แล้วรัน: node scripts/balance-bank.mjs --write
//   (เขียนทับส่วนคลังโจทย์ใน supabase/migrate_balance_check.sql, schema.sql และ repair_all.sql)

export const BEGIN = '-- >>> คลังโจทย์ตาชั่ง (สร้างจาก scripts/balance-bank.mjs ห้ามแก้ตรงนี้)'
export const END = '-- <<< จบคลังโจทย์ตาชั่ง'

export const BAL_HINT = {
  1: 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา',
  2: 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล',
  3: 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน',
  4: 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน',
}

const lhs = (a, b) => `${a === 1 ? '' : a}x${b > 0 ? ` + ${b}` : b < 0 ? ` − ${-b}` : ''}`
const side = (x, n) => [x ? `${x === 1 ? '' : x}x` : '', n ? String(n) : ''].filter(Boolean).join(' + ') || '0'
const eqText = (l, r) => `${side(l.x, l.n)} = ${side(r.x, r.n)}`
// วางคำตอบที่ถูกไว้ตำแหน่ง idx (หมุนตามแบบ: แต่ละตำแหน่งได้ 2 แบบ)
const place = (right, wrong, idx) => { const c = [...wrong]; c.splice(idx, 0, right); return c }
const idxOf = (v) => (v - 1) % 4

// ---------- ข้อ 1: อ่านตาชั่งแล้วเขียนสมการ ----------
const Q1 = [[2, 5, 0, 13], [3, 2, 0, 17], [4, 1, 0, 21], [2, 7, 0, 15], [5, 3, 0, 23], [3, 6, 0, 18], [3, 2, 1, 10], [4, 1, 2, 9]]
function q1([a, b, d, c], v) {
  const l = { x: a, n: b }, r = { x: d, n: c }
  const x = (c - b) / (a - d)
  const right = eqText(l, r)
  const wrong = d
    ? [eqText(l, { x: 0, n: c }), eqText({ x: a + d, n: b }, { x: 0, n: c }), eqText({ x: a, n: c }, { x: d, n: b })]
    : [`${side(a, 0)} = ${b + c}`, eqText({ x: 1, n: b }, r), eqText({ x: b, n: a }, r)]
  const how = d
    ? `ข้างซ้ายมีกล่อง x ${a} กล่องกับลูกตุ้ม ${b} ข้างขวามีกล่อง x ${d} กล่องกับลูกตุ้ม ${c} จึงเขียนได้ว่า ${right}`
    : `ข้างซ้ายมีกล่อง x ${a} กล่องกับลูกตุ้ม ${b} ข้างขวามีลูกตุ้ม ${c} จึงเขียนได้ว่า ${right}`
  return {
    kind: 'choice', figure: { l, r },
    question: 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด',
    choices: place(right, wrong, idxOf(v)), correct_index: idxOf(v),
    solution: { text: `${how} (ค่า x = ${x})` }, _x: x,
  }
}

// ---------- ข้อ 2: ทำเหมือนกันทั้งสองข้าง ----------
// [แบบ, a, b, c, d]  แบบ: take = เอาลูกตุ้มออก · split = แบ่งเป็นส่วนเท่ากัน · xout = เอากล่อง x ออก · after = เหลือสมการใด
const Q2 = [['take', 3, 4, 19], ['take', 2, 6, 20], ['split', 3, 0, 21], ['split', 4, 0, 24], ['xout', 3, 5, 17, 1], ['xout', 5, 2, 14, 2], ['after', 2, 9, 21], ['after', 4, 3, 27]]
function q2([type, a, b, c, d = 0], v) {
  const l = { x: a, n: b }, r = { x: d, n: c }
  let question, right, wrong, text
  if (type === 'take') {
    question = `ถ้าเอาลูกตุ้ม ${b} ออกจากจานซ้าย ต้องทำอย่างไรกับจานขวา ตาชั่งจึงยังสมดุล`
    right = `เอาลูกตุ้ม ${b} ออกจากจานขวาด้วย`
    wrong = ['ไม่ต้องทำอะไรกับจานขวา', `ใส่ลูกตุ้ม ${b} เพิ่มที่จานขวา`, `เอาลูกตุ้ม ${c} ออกจากจานขวา`]
    text = `ทำกับข้างหนึ่ง ต้องทำเหมือนกันกับอีกข้าง: ${lhs(a, b)} = ${c} เอา ${b} ออกทั้งสองข้าง เหลือ ${a}x = ${c - b}`
  } else if (type === 'split') {
    question = 'อยากให้จานซ้ายเหลือกล่อง x กล่องเดียว ต้องทำอย่างไร ตาชั่งจึงยังสมดุล'
    right = `แบ่งของทั้งสองจานเป็น ${a} ส่วนเท่ากัน แล้วเหลือไว้จานละ 1 ส่วน`
    wrong = [`เอากล่อง x ออกจากจานซ้าย ${a - 1} กล่อง จานขวาไม่ต้องทำอะไร`, `แบ่งเฉพาะจานซ้ายเป็น ${a} ส่วน`, `เอาลูกตุ้ม ${a - 1} ออกจากทั้งสองจาน`]
    text = `${a}x = ${c} แบ่งทั้งสองข้างเป็น ${a} ส่วนเท่ากัน เหลือ x = ${c / a}`
  } else if (type === 'xout') {
    question = `ถ้าเอากล่อง x ออกจากจานขวา ${d === 1 ? '1 กล่อง' : `${d} กล่อง`} ต้องทำอย่างไรกับจานซ้าย ตาชั่งจึงยังสมดุล`
    right = `เอากล่อง x ออกจากจานซ้าย ${d} กล่องด้วย`
    wrong = [`เอาลูกตุ้ม ${d} ออกจากจานซ้าย`, 'ไม่ต้องทำอะไรกับจานซ้าย', 'เอากล่อง x ออกจากจานซ้ายให้หมด']
    text = `${eqText(l, r)} เอา ${d}x ออกทั้งสองข้าง เหลือ ${eqText({ x: a - d, n: b }, { x: 0, n: c })}`
  } else {
    question = `เอาลูกตุ้ม ${b} ออกจากทั้งสองจานแล้ว ตาชั่งจะเหลือสมการใด`
    right = `${a}x = ${c - b}`
    wrong = [`${a}x = ${c}`, `${a}x = ${c + b}`, `x = ${c - b}`]
    text = `${lhs(a, b)} = ${c} เอา ${b} ออกทั้งสองข้าง เหลือ ${a}x = ${c - b}`
  }
  return { kind: 'choice', figure: { l, r }, question, choices: place(right, wrong, idxOf(v)), correct_index: idxOf(v), solution: { text } }
}

// ---------- ข้อ 3: แก้สมการทีละขั้น (เลือกขั้นจากปุ่ม) ----------
// [a, b, c] = ax + b = c (b ติดลบ = ลบอยู่)
const Q3 = [[2, 5, 17], [3, 4, 25], [4, 3, 31], [5, 2, 27], [2, -3, 15], [3, -5, 13], [4, -2, 30], [6, 1, 25]]
export const OP_TEXT = { '+': '+', '-': '−', '*': '×', '/': '÷' }
export const opLabel = (op) => `${OP_TEXT[op[0]]}${op.slice(1)} ทั้งสองข้าง`
function q3([a, b, c], v) {
  const x = (c - b) / a
  const first = b > 0 ? `-${b}` : `+${-b}`
  const ops = [first, `/${a}`, b > 0 ? `+${b}` : `-${-b}`, `*${a}`, `-${c}`]
  // สลับตำแหน่งปุ่มตามแบบ (ไม่ให้ปุ่มที่ถูกอยู่ที่เดิมทุกครั้ง)
  const order = [[0, 1, 2, 3, 4], [2, 0, 4, 1, 3], [3, 2, 0, 4, 1], [4, 3, 1, 0, 2]][(v - 1) % 4]
  const mid = c - b
  return {
    kind: 'steps', figure: null, eq: { a, b, c }, ops: order.map((i) => ops[i]), answer: x,
    question: `แก้สมการ ${lhs(a, b)} = ${c} ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว`,
    solution: {
      text: `${lhs(a, b)} = ${c} → ${opLabel(first)}: ${a}x = ${mid} → ${opLabel(`/${a}`)}: x = ${x} ตรวจ: ${a} × ${x} ${b > 0 ? '+' : '−'} ${Math.abs(b)} = ${c} ✓`,
      steps: [first, `/${a}`],
    },
    _x: x,
  }
}

// ---------- ข้อ 4: ตาชั่งกับบาร์โมเดล ----------
const Q4 = [[2, 4, 16], [3, 5, 20], [4, 3, 23], [2, 9, 21], [3, 7, 25], [5, 4, 29], [2, 6, 20], [4, 5, 25]]
const X = (w) => ({ t: 'x', w, x: true })
function q4([a, b, c], v) {
  const x = (c - b) / a
  const xs = (n, w) => Array.from({ length: n }, () => X(w))
  const right = { rows: [[...xs(a, x), { t: String(b), w: b }], [{ t: String(c), w: c }]] }
  // ตัวลวงวาดให้สองแท่งยาวเท่ากันด้วย (ไม่ให้เดาจากความยาว ต้องอ่านว่าแต่ละท่อนคืออะไร)
  const wrong = [
    { rows: [[...xs(a, c / a)], [{ t: String(c), w: c }]] },
    { rows: [[X(c - b), { t: String(b), w: b }], [{ t: String(c), w: c }]] },
    { rows: [[...xs(a, b / a), { t: String(c), w: c }], [{ t: String(b), w: b + c }]] },
  ]
  return {
    kind: 'choice', figure: { l: { x: a, n: b }, r: { x: 0, n: c } },
    question: 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)',
    choices: place({ bar: right }, wrong.map((bar) => ({ bar })), idxOf(v)), correct_index: idxOf(v),
    solution: { text: `แท่งบนมี x ${a} ท่อนต่อกับ ${b} ยาวเท่ากับแท่งล่าง ${c} จึงเขียนได้ว่า ${lhs(a, b)} = ${c} ได้ x = ${x}`, bar: right },
    _x: x,
  }
}

export function buildBank() {
  const rows = []
  ;[[1, Q1, q1], [2, Q2, q2], [3, Q3, q3], [4, Q4, q4]].forEach(([slot, list, make]) => {
    list.forEach((p, i) => {
      const variant = i + 1
      rows.push({ slot, variant, position: slot, label: String(slot), hint: BAL_HINT[slot], figure: null, choices: null,
        correct_index: null, eq: null, ops: null, answer: null, ...make(p, variant), _p: p })
    })
  })
  return rows
}

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`)
const js = (v) => (v === null || v === undefined ? 'null' : `${lit(JSON.stringify(v))}::jsonb`)

export function bankSql() {
  const vals = buildBank().map((q) => `  (${[q.slot, q.variant, q.position, lit(q.label), lit(q.kind), lit(q.question), js(q.figure), js(q.choices),
    q.correct_index ?? 'null', js(q.eq), js(q.ops), q.answer ?? 'null', lit(q.hint), js(q.solution)].join(', ')})`)
  return [
    BEGIN,
    'do $$',
    'begin',
    '  if not exists (select 1 from public.balance_questions) then',
    '    insert into public.balance_questions',
    '      (slot, variant, position, label, kind, question, figure, choices, correct_index, eq, ops, answer, hint, solution) values',
    vals.join(',\n') + ';',
    '  end if;',
    'end $$;',
    END,
  ].join('\n')
}

if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].endsWith('balance-bank.mjs') && process.argv.includes('--write')) {
  const fs = await import('node:fs')
  const sql = bankSql()
  for (const f of ['supabase/migrate_balance_check.sql', 'supabase/schema.sql', 'supabase/repair_all.sql']) {
    const s = fs.readFileSync(f, 'utf8')
    const a = s.indexOf(BEGIN), b = s.indexOf(END)
    if (a < 0 || b < 0) { console.log(`ไม่พบเครื่องหมายคลังโจทย์ใน ${f}`); continue }
    fs.writeFileSync(f, s.slice(0, a) + sql + s.slice(b + END.length))
    console.log(`เขียนคลังโจทย์ลง ${f} แล้ว`)
  }
}

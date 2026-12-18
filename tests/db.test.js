// ทดสอบไฟล์ SQL จริงทุกไฟล์ใน supabase/ บน Postgres จำลอง (PGlite ไม่ต้องต่อเน็ต)
//   1) ติดตั้งใหม่ด้วย schema.sql ไฟล์เดียว  2) ฐานข้อมูลโดนรีเซ็ตครึ่งทางแล้วซ่อมด้วย repair_all.sql
//   3) ตรวจสมการในหน้าเว็บกับใน SQL ให้ผลตรงกัน  4) จำลองคาบเรียนเต็ม 3 รอบ 6 คน
// ถ้ามีโฟลเดอร์เกม Bee-math อยู่ข้าง ๆ (หรือตั้ง BEE_MATH_DIR) จะใช้ js/station.js ของเกมจริงส่งผล
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { PGlite } from '@electric-sql/pglite'
import { checkEquation } from '../src/equation.js'
import { teacherNeeds } from '../src/needs.js'
import { sessionSummary } from '../src/summary.js'
import { stationTable, groupAtS1 } from '../src/table1.js'
import { checkDb } from '../src/health.js'

const SQL = new URL('../supabase/', import.meta.url)
const read = (f) => fs.readFileSync(new URL(f, SQL), 'utf8').replace(/create extension[^;]*;/gi, '')
const MIGRATIONS = ['schema.sql', 'migrate_auto_advance.sql', 'migrate_fix_bugs.sql', 'migrate_game_station.sql',
  'migrate_exit_ticket_bar.sql', 'migrate_game_link.sql', 'migrate_group_hive.sql', 'migrate_station1.sql', 'migrate_classrooms.sql', 'migrate_game_submit.sql', 'migrate_exit_story.sql', 'migrate_balance_check.sql']

// สิ่งที่ Supabase มีให้อยู่แล้ว: role anon/authenticated, auth.jwt(), publication realtime
async function newDb(files) {
  const db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.cur (j jsonb); insert into auth.cur values ('{}');
    create function auth.jwt() returns jsonb language sql as $$ select j from auth.cur $$;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create publication supabase_realtime;`)
  for (const f of files) await db.exec(read(f))
  return db
}

// ทำตัวเหมือน supabase.rpc() เพื่อส่งให้ checkDb ของหน้าครู
const rpcOf = (db) => ({
  rpc: async (fn, args = {}) => {
    const keys = Object.keys(args)
    try {
      const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, keys.map((k) => args[k]))
      return { data: r.rows[0].r, error: null }
    } catch (e) {
      const missing = /does not exist/.test(e.message)
      return { data: null, error: { message: e.message, code: missing ? 'PGRST202' : 'P0001' } }
    }
  },
})
const healthOf = async (db) => checkDb(rpcOf(db), {
  stations: (await db.query(`select * from stations`)).rows,
  questions: (await db.query(`select * from exit_ticket_questions where active`)).rows,
})

test('ติดตั้งใหม่ด้วย schema.sql ไฟล์เดียว ได้ฐานข้อมูลรุ่นล่าสุดครบ', async () => {
  const db = await newDb(['schema.sql'])
  const st = (await db.query(`select id, evidence_kind from stations order by id`)).rows.map((r) => r.evidence_kind)
  assert.deepEqual(st, ['balance_check', 'game', 'exit_ticket'])
  assert.deepEqual(await healthOf(db), { ok: true, issues: [] })
})

test('รันไฟล์ migrate ทุกไฟล์ต่อกัน แล้วรันซ้ำอีกรอบก็ไม่พัง', async () => {
  const db = await newDb(MIGRATIONS)
  for (const f of MIGRATIONS.slice(1)) await db.exec(read(f))
  assert.deepEqual(await healthOf(db), { ok: true, issues: [] })
})

test('ฐานข้อมูลโดนรีเซ็ตครึ่งทาง: หน้าครูเตือน แล้ว repair_all.sql ซ่อมได้ (รันซ้ำได้)', async () => {
  const db = await newDb(MIGRATIONS)
  // เคยเกิดจริง: รัน schema.sql ส่วนแรกซ้ำ ตารางถูกสร้างใหม่ แต่ไม่ถึงส่วน Station 2/3
  const full = read('schema.sql')
  const cut = full.indexOf('-- ===== Station 2 แบบฟอร์มเกม')
  assert.ok(cut > 0, 'ไม่พบหัวข้อ Station 2 ใน schema.sql (ถ้าเปลี่ยนหัวข้อ ให้แก้การทดสอบนี้ด้วย)')
  await db.exec(full.slice(0, cut))
  const broken = await healthOf(db)
  assert.equal(broken.ok, false)
  assert.ok(broken.issues.some((m) => /Station 2/.test(m)), broken.issues.join(' | '))
  await db.exec(read('repair_all.sql')); await db.exec(read('repair_all.sql'))
  assert.deepEqual(await healthOf(db), { ok: true, issues: [] })
})

test('ตรวจสมการ: หน้าเว็บกับฐานข้อมูลตัดสินตรงกัน', async () => {
  const db = await newDb(MIGRATIONS)
  const cases = [
    ['2x + 3 = 11', '4'], ['2x + 3 = 11', '5'], ['2(x + 3) = 14', '4'], ['3a − 4 = 11', '5'], ['x/2 = 1.5', '3'],
    ['x = 4', '4'], ['4 = x', '4'], ['2x + 3 = 11', 'สี่'], ['2x + 3 = 11', '1/2'], ['2x + 3y = 11', '4'],
    ['2x+3=11; drop table students', '4'], ['x2 = 8', '4'], ['(x+1)2 = 8', '3'], ['5 - x = -2', '7'],
    ['0.5x + 1 = 3', '4'], ['2x = 3', '1.5'], ['x / 0 = 1', '1'], ['2x + 3 == 11', '4'], ['3 ÷ x = 1', '3'], ['2 × x = 8', '4'],
  ]
  for (const [eq, x] of cases) {
    const sql = (await db.query(`select public._eq_check($1, $2) r`, [eq, x])).rows[0].r
    assert.equal(checkEquation(eq, x).status, sql, `${eq} , x = ${x}`)
  }
})

// ---------------- หลายห้องเรียน ----------------
const asTeacher = async (db) => {
  await db.query(`insert into teachers (email) values ('t@school.th') on conflict do nothing`)
  await db.query(`update auth.cur set j = '{"email":"t@school.th"}'`)
}

test('ฐานข้อมูลเดิม (ห้องเดียว) รัน migrate_classrooms แล้วข้อมูลย้ายเข้าห้องแรกครบ รันซ้ำได้', async () => {
  // ฐานข้อมูลรุ่นก่อนมีหลายห้อง (migrate_exit_story ต้องรันหลัง migrate_classrooms จึงยังไม่มีด้วย)
  const db = await newDb(MIGRATIONS.filter((f) => !['migrate_classrooms.sql', 'migrate_exit_story.sql', 'migrate_balance_check.sql'].includes(f)))
  const q = async (s, p) => (await db.query(s, p)).rows
  const before = await healthOf(db)
  assert.ok(before.issues.some((m) => /หลายห้องเรียน/.test(m)), 'หน้าครูควรเตือนว่ายังไม่รองรับหลายห้อง')
  await asTeacher(db)
  await q(`select teacher_new_session('คาบเก่า')`)
  const sid = (await q(`select id from class_sessions limit 1`))[0].id
  const stu = (await q(`select id from students order by id limit 1`))[0].id
  await q(`insert into checkins (session_id, student_id, station_id, round, status) values ($1, $2, 1, 1, 'passed')`, [sid, stu])
  const nStudents = (await q(`select count(*)::int n from students`))[0].n

  await db.exec(read('migrate_classrooms.sql')); await db.exec(read('migrate_classrooms.sql'))
  await db.exec(read('migrate_exit_story.sql')); await db.exec(read('migrate_balance_check.sql'))
  const rooms = await q(`select id, name from classrooms`)
  assert.equal(rooms.length, 1); assert.equal(rooms[0].name, 'ห้องเรียนของฉัน')
  assert.equal((await q(`select count(*)::int n from students where classroom_id = $1`, [rooms[0].id]))[0].n, nStudents)
  assert.equal((await q(`select classroom_id from class_sessions where id = $1`, [sid]))[0].classroom_id, rooms[0].id)
  assert.equal((await q(`select count(*)::int n from checkins`))[0].n, 1)
  assert.deepEqual(await healthOf(db), { ok: true, issues: [] })
})

test('สองห้องเรียน: นักเรียนเห็นและเช็คอินได้เฉพาะห้องที่กำลังเรียน', async () => {
  const db = await newDb(MIGRATIONS)
  const q = async (s, p) => (await db.query(s, p)).rows
  const one = async (s, p) => (await q(s, p))[0]?.r
  await asTeacher(db)
  await q(`delete from students`); await q(`delete from classrooms`)
  const A = (await q(`insert into classrooms (name) values ('ม.1/1') returning id`))[0].id
  const B = (await q(`insert into classrooms (name) values ('ม.1/2') returning id`))[0].id
  const add = async (room, n, name, g) => (await q(`insert into students (classroom_id, number, name, group_no) values ($1,$2,$3,$4) returning id`, [room, n, name, g]))[0].id
  const a1 = await add(A, 1, 'เอ', 1), a2 = await add(A, 2, 'บี', 1)
  const b1 = await add(B, 1, 'ซี', 1), b2 = await add(B, 2, 'ดี', 1)

  // ยังไม่มีคาบ: ไม่ส่งรายชื่อ (ไม่ให้เห็นรายชื่อห้องอื่น)
  assert.deepEqual((await one(`select student_context(null) r`)).students, [])

  const sB = (await q(`select * from teacher_new_session(null, $1)`, [B]))[0]
  assert.match(sB.title, /^ม\.1\/2 · /)
  let ctx = await one(`select student_context(null) r`)
  assert.deepEqual(ctx.classroom, { id: Number(B), name: 'ม.1/2' })
  assert.deepEqual(ctx.students.map((s) => s.name), ['ซี', 'ดี'])
  assert.deepEqual((await one(`select student_context($1) r`, [b1])).group.map((m) => m.name), ['ซี', 'ดี'])

  await q(`select teacher_next_round($1)`, [sB.id])
  const code = (await q(`select code from station_codes where session_id = $1 and round = 1 and station_id = 1`, [sB.id]))[0].code
  await assert.rejects(q(`select student_check_in($1, 1, $2)`, [a1, code]), /ไม่ได้อยู่ในห้องที่กำลังเรียน/)
  assert.ok((await one(`select student_check_in($1, 1, $2) r`, [b1, code])).checkin_id)

  // เริ่มคาบห้อง ม.1/1: คาบของ ม.1/2 จบให้เอง และนักเรียนเห็นรายชื่อ ม.1/1 แทน
  const sA = (await q(`select * from teacher_new_session(null, $1)`, [A]))[0]
  assert.equal((await q(`select status from class_sessions where id = $1`, [sB.id]))[0].status, 'ended')
  ctx = await one(`select student_context(null) r`)
  assert.equal(ctx.session.id, sA.id); assert.deepEqual(ctx.students.map((s) => s.name), ['เอ', 'บี'])
  assert.ok(a2)
  await assert.rejects(q(`select teacher_new_session(null, 999999)`), /ไม่พบห้องเรียน/)

  // เพิ่มนักเรียนโดยไม่ระบุห้อง (หน้าเว็บรุ่นเก่า) → เข้าห้องแรก
  assert.equal((await q(`insert into students (number, name, group_no) values (9, 'เก่า', 2) returning classroom_id`))[0].classroom_id, A)

  // ลบห้อง: รายชื่อห้องนั้นหายไปด้วย แต่คาบเรียนเดิมยังอยู่
  await q(`delete from classrooms where id = $1`, [B])
  assert.equal((await q(`select count(*)::int n from students where id in ($1, $2)`, [b1, b2]))[0].n, 0)
  assert.equal((await q(`select classroom_id from class_sessions where id = $1`, [sB.id]))[0].classroom_id, null)
})

test('Station 3 คลังข้อสอบจากนิทาน: แต่ละคนได้ชุดของตัวเอง คงเดิมตลอดคาบ และตรวจตามชุดนั้น', async () => {
  const db = await newDb(MIGRATIONS)
  const q = async (s, p) => (await db.query(s, p)).rows
  const one = async (s, p) => (await q(s, p))[0]?.r
  await asTeacher(db)
  await q(`delete from students`)
  const ids = []
  for (let n = 1; n <= 12; n++) ids.push((await q(`insert into students (number, name, group_no) values ($1, $2, 3) returning id`, [n, `ผึ้ง${n}`]))[0].id)
  const bank = Object.fromEntries((await q(`select * from exit_ticket_questions where active`)).map((r) => [r.id, r]))
  assert.equal(Object.keys(bank).length, 60, 'คลังข้อสอบควรมี 60 แถว (4 ข้อ × 12 แบบ โดยข้อ 4 มี 4ก กับ 4ข)')
  const s = (await q(`select * from teacher_new_session('คาบนิทาน')`))[0]

  const sets = new Set()
  for (const id of ids) {
    const ctx = await one(`select student_context($1) r`, [id])
    assert.deepEqual(ctx.questions.map((x) => x.label), ['1', '2', '3', '4ก', '4ข'])
    assert.ok(ctx.questions.every((x) => !('answer' in x) && !('correct_index' in x) && !('solution' in x)), 'ห้ามส่งคำตอบไปหน้านักเรียน')
    const [a4, b4] = ctx.questions.slice(3).map((x) => bank[x.id])
    assert.equal(a4.variant, b4.variant, 'ข้อ 4ก กับ 4ข ต้องเป็นเรื่องเดียวกัน')
    const again = await one(`select student_context($1) r`, [id])
    assert.deepEqual(again.questions.map((x) => x.id), ctx.questions.map((x) => x.id), 'ชุดเดิมทุกครั้งที่โหลด')
    sets.add(ctx.questions.map((x) => x.id).join())
  }
  assert.ok(sets.size >= 10, `12 คนควรได้ชุดต่างกันเกือบทั้งหมด (ได้ ${sets.size} ชุด)`)

  // กลุ่ม 3 รอบ 1 อยู่ S3: ส่งตามชุดของตัวเอง
  await q(`select teacher_next_round($1)`, [s.id])
  const code = (await q(`select code from station_codes where session_id = $1 and round = 1 and station_id = 3`, [s.id]))[0].code
  const [me, other] = ids
  const cid = (await one(`select student_check_in($1, 3, $2) r`, [me, code])).checkin_id
  const mine = (await one(`select student_context($1) r`, [me])).questions.map((x) => bank[x.id])
  const theirs = (await one(`select student_context($1) r`, [other])).questions.map((x) => bank[x.id])
  const ans = (set, wrong = []) => Object.fromEntries(set.map((x) => [x.id, x.kind === 'number'
    ? String(Number(x.answer) + (wrong.includes(x.label) ? 1 : 0)) : String(wrong.includes(x.label) ? (x.correct_index + 1) % 4 : x.correct_index)]))
  if (theirs.some((x, i) => x.id !== mine[i].id))
    await assert.rejects(q(`select student_submit_exit_ticket($1,$2,$3,$4,'plan')`, [cid, me, code, ans(theirs.filter((x, i) => x.id !== mine[i].id))]), /ยังตอบไม่ครบ/)
  await assert.rejects(q(`select student_submit_exit_ticket($1,$2,$3,$4,'nope')`, [cid, me, code, ans(mine)]), /ขั้นที่ยังไม่มั่นใจ/)
  let r = await one(`select student_submit_exit_ticket($1,$2,$3,$4,'plan') r`, [cid, me, code, ans(mine, ['2', '4ข'])])
  assert.equal(r.status, 'in_progress'); assert.equal(r.score, 3); assert.deepEqual(r.wrong.map((w) => w.label), ['2', '4ข'])
  assert.match(r.wrong[0].hint, /นิทานหน้า 22/)
  r = await one(`select student_submit_exit_ticket($1,$2,$3,$4,'check') r`, [cid, me, code, ans(mine, ['4ข'])])
  assert.equal(r.status, 'passed'); assert.equal(r.attempts, 2)
  const done = await one(`select student_context($1) r`, [me])
  assert.deepEqual(done.solutions.map((x) => x.id), mine.map((x) => x.id), 'เฉลยตรงกับชุดที่ได้')
  const ev = (await q(`select evidence, details from checkins where id = $1`, [cid]))[0]
  assert.match(ev.evidence, /ไม่มั่นใจ: แทนค่าตรวจคำตอบ/); assert.equal(ev.details.unsure, 'check')

  // คาบใหม่ได้ชุดใหม่ (ส่วนใหญ่)
  const s2 = (await q(`select * from teacher_new_session('คาบถัดไป')`))[0]
  let changed = 0
  for (const id of ids.slice(0, 6)) {
    const a = (await one(`select student_context($1) r`, [id])).questions.map((x) => x.id).join()
    if (!sets.has(a)) changed++
  }
  assert.ok(s2.id && changed >= 4, `คาบใหม่ควรได้โจทย์ใหม่ (เปลี่ยน ${changed}/6 คน)`)
})

test('สิทธิ์: คนนอก (anon) อ่านหรือเพิ่มห้องเรียนเองไม่ได้', async () => {
  const db = await newDb(MIGRATIONS)
  await db.query(`set role anon`)
  const read = await db.query(`select * from classrooms`).then((r) => r.rows, (e) => e)
  const write = await db.query(`insert into classrooms (name) values ('x')`).then(() => null, (e) => e)
  await db.query(`reset role`)
  assert.ok(read instanceof Error || read.length === 0)
  assert.ok(write instanceof Error)
})

// ---------------- คาบเรียนเต็ม 3 รอบ ----------------
const GAME_DIR = process.env.BEE_MATH_DIR || new URL('../../Bee-math/', import.meta.url).pathname
const hasGame = fs.existsSync(`${GAME_DIR}/js/station.js`)

test(`คาบเรียนเต็ม 3 รอบ 6 คน${hasGame ? ' (ใช้ station.js ของเกมจริง)' : ''}`, async (t) => {
  const db = await newDb(MIGRATIONS)
  const q = async (s, p) => (await db.query(s, p)).rows
  const one = async (s, p) => (await q(s, p))[0]?.r
  const fails = async (s, p, re) => {
    try { await q(s, p) } catch (e) { if (re) assert.match(e.message, re); return e.message }
    assert.fail('ควรถูกปฏิเสธ: ' + s)
  }

  await q(`insert into teachers (email) values ('t@school.th') on conflict do nothing`)
  await q(`update auth.cur set j = '{"email":"t@school.th"}'`)
  assert.equal(await one(`select is_teacher() r`), true)
  await q(`delete from students`)
  for (const [n, name, g] of [[1, 'มายด์', 1], [2, 'ฟ้า', 1], [3, 'ใบเตย', 2], [4, 'เจ', 2], [5, 'ภูมิ', 3], [6, 'ก้อง', 3]])
    await q(`insert into students (number,name,group_no) values ($1,$2,$3)`, [n, name, g])
  const S = Object.fromEntries((await q(`select id, name, group_no from students`)).map((s) => [s.name, s]))
  await q(`update stations set rules = coalesce(rules,'{}'::jsonb) || '{"min_lessons":2,"min_timed":8}' where id = 2`)
  await q(`select teacher_new_session('คาบทดสอบ')`)
  const sid = (await q(`select id from class_sessions order by created_at desc limit 1`))[0].id

  const codesOf = async (r) => Object.fromEntries((await q(`select station_id, code from station_codes where session_id=$1 and round=$2`, [sid, r])).map((c) => [c.station_id, c.code]))
  const nextRound = async () => { await q(`select teacher_next_round($1)`, [sid]); return (await q(`select current_round from class_sessions where id=$1`, [sid]))[0].current_round }
  const qs = await q(`select id, label, position, kind, answer, correct_index, hint from exit_ticket_questions where active order by position, id`)
  const answers = (wrongLabels = []) => Object.fromEntries(qs.map((x) => {
    const bad = wrongLabels.includes(x.label ?? String(x.position))
    return [x.id, x.kind === 'number' ? String(Number(x.answer) + (bad ? 1 : 0)) : String(bad ? (x.correct_index + 1) % 2 : x.correct_index)]
  }))

  // เกมส่งผล: ใช้ station.js ของเกมจริงถ้ามี ไม่มีก็เรียก game_report ตรง ๆ แบบเดียวกับที่เกมส่ง
  function openGame(token) {
    const store = {}
    if (!hasGame) return { store, report: (kind, node, passed, score, total) => q(`select game_report($1,$2,$3,$4,$5,$6)`, [token, kind, node, passed, score, total ?? null]) }
    const ctx = {
      location: { search: `?station=${token}`, pathname: '/Bee-math/', hash: '' }, history: { replaceState() {} },
      localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: (k) => { delete store[k] } },
      window: { BEEMATH_CONFIG: { stationUrl: 'https://x.supabase.co', stationKey: 'k' }, addEventListener() {} },
      fetch: async (url, opt) => {
        const b = JSON.parse(opt.body)
        const r = await one(`select game_report($1,$2,$3,$4,$5,$6) r`, [b.p_token, b.p_kind, b.p_node, b.p_passed, b.p_score, b.p_total])
        return { status: 200, ok: true, json: async () => r }
      },
      setTimeout: () => 0, clearTimeout() {}, URLSearchParams, JSON, Date, Number, showToast() {}, UI: { view: 'result' }, console,
    }
    vm.createContext(ctx)
    vm.runInContext(fs.readFileSync(`${GAME_DIR}/js/station.js`, 'utf8') + ';globalThis.R=stationReport;', ctx)
    return { store, report: async (...a) => { ctx.R(...a); await new Promise((r) => setTimeout(r, 50)) } }
  }

  const checkIn = async (name, st, code) => one(`select student_check_in($1,$2,$3) r`, [S[name].id, st, code])
  let s1checked = false
  async function doStation(name, st, code, how = 'ok') {
    const s = S[name]; const cid = (await checkIn(name, st, code)).checkin_id
    if (st === 1) {
      // ชุดโจทย์ของนักเรียนคนนี้ (หน้าเว็บไม่ได้คำตอบ) แล้วหาเฉลยจากตารางเพื่อตอบ
      const ctx = await one(`select student_context($1) r`, [s.id])
      assert.equal(ctx.balance.length, 4)
      assert.ok(ctx.balance.every((x) => !('correct_index' in x) && !('answer' in x)), 'ห้ามส่งเฉลยไปหน้านักเรียน')
      assert.equal(ctx.balance_solutions, null)
      const key = Object.fromEntries((await q(`select id, correct_index, solution from balance_questions where id = any($1)`, [ctx.balance.map((x) => x.id)])).map((r) => [r.id, r]))
      const ans = (wrong = []) => Object.fromEntries(ctx.balance.map((x) => {
        const k = key[x.id], bad = wrong.includes(x.label)
        if (x.kind === 'steps') return [x.id, bad ? [...k.solution.steps].reverse() : k.solution.steps]
        return [x.id, bad ? (k.correct_index + 1) % x.choices.length : k.correct_index]
      }))
      const submit = (a, u = 'none') => one(`select student_submit_balance_check($1,$2,$3,$4,$5) r`, [cid, s.id, code, a, u])
      if (!s1checked) {
        s1checked = true
        await fails(`select student_submit_evidence($1,$2,$3,'ข้อความอิสระ',null)`, [cid, s.id, code], /เช็กความเข้าใจ/)
        await fails(`select student_submit_balance($1,$2,$3,'2x + 3 = 11','4','เอา 3 ออกทั้งสองข้าง','same')`, [cid, s.id, code], /ไม่ได้ใช้แบบฟอร์มตาชั่ง/)
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'zzz')`, [cid, s.id, code, ans()], /ยังไม่มั่นใจ/)
        const part = ans(); delete part[ctx.balance[0].id]
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'none')`, [cid, s.id, code, part], /ตอบไม่ครบ/)
        const st3 = ctx.balance.find((x) => x.kind === 'steps')
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'none')`, [cid, s.id, code, { ...ans(), [st3.id]: ['drop'] }], /ขั้นตอนข้อ/)
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'none')`, [cid, s.id, code, { ...ans(), [ctx.balance[0].id]: 9 }], /ไม่ถูกต้อง/)
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'none')`, [cid, '-1', code, ans()])
        // ผิด 2 ข้อ (ข้อ 2 และขั้นตอนข้อ 3 สลับลำดับ) ยังไม่ผ่าน ได้ข้อที่ผิดพร้อมคำใบ้
        const r1 = await submit(ans(['2', '3']), 'order')
        assert.equal(r1.status, 'in_progress'); assert.equal(r1.score, 2); assert.equal(r1.need, 3)
        assert.deepEqual(r1.wrong.map((w) => w.label), ['2', '3']); assert.ok(r1.wrong.every((w) => w.hint))
        const row = (await q(`select details from checkins where id=$1`, [cid]))[0].details
        assert.deepEqual(row.items, { 1: true, 2: false, 3: false, 4: true }); assert.equal(row.kind, 'bal_check')
        // ผิดข้อเดียว ผ่าน (ถูก 3 จาก 4)
        const r2 = await submit(ans(['4']), 'bar')
        assert.equal(r2.status, 'passed'); assert.equal(r2.attempts, 2)
        await fails(`select student_submit_balance_check($1,$2,$3,$4,'none')`, [cid, s.id, code, ans()], /ผ่านเช็กความเข้าใจไปแล้ว/)
        const after = await one(`select student_context($1) r`, [s.id])
        assert.equal(after.balance_solutions.length, 4, 'ผ่านแล้วเห็นเฉลย')
        assert.deepEqual(after.balance.map((x) => x.id), ctx.balance.map((x) => x.id), 'โจทย์ชุดเดิมทุกครั้งที่โหลด')
      } else {
        const r = await submit(ans(), ['มายด์', 'ใบเตย', 'ภูมิ'].includes(name) ? 'same' : 'none')
        assert.equal(r.status, 'passed'); assert.equal(r.score, 4)
      }
    }
    if (st === 2) {
      const { token } = await one(`select student_game_link($1,$2,$3) r`, [cid, s.id, code])
      const g = openGame(token)
      await g.report('lesson', 'u1l1', true, 6, 6)
      if (how === 'slow') return cid
      if (how === 'ingame') { // ส่งผ่านจากในเกมด้วย token (migrate_game_submit.sql)
        const sub = (u) => one(`select game_submit($1,$2) r`, [token, u])
        assert.equal((await sub('twostep')).reason, 'rejected', 'ยังไม่ครบเกณฑ์ ส่งจากเกมไม่ได้')
        await g.report('lesson', 'u1l2', true, 6, 6)
        assert.match((await sub('zzz')).message, /ยังไม่มั่นใจ/)
        assert.deepEqual(await sub('twostep'), { ok: true, status: 'passed' })
        const row = (await q(`select status, details from checkins where id=$1`, [cid]))[0]
        assert.equal(row.status, 'passed'); assert.equal(row.details.unsure, 'twostep'); assert.equal(row.details.source, 'auto')
        assert.equal((await sub('none')).reason, 'already_passed')
        assert.equal((await one(`select game_submit($1,'none') r`, ['00000000-0000-0000-0000-000000000000'])).reason, 'unknown_token')
        return cid
      }
      await fails(`select student_submit_game_auto($1,$2,$3,'bar')`, [cid, s.id, code], /ยังส่งผลไม่ถึงเกณฑ์/)
      await g.report('lesson', 'u1l1', true, 6, 6) // บทเดิมซ้ำ ไม่นับเพิ่ม
      await g.report('lesson', 'u1l2', false, 2, 6) // ไม่ผ่าน ไม่นับ
      await g.report('lesson', 'u1l2', true, 6, 6)
      await g.report('timed', null, true, 5)
      await q(`select student_submit_game_auto($1,$2,$3,'bar')`, [cid, s.id, code])
      await g.report('lesson', 'u1l3', true, 6, 6)
      if (hasGame) {
        // ผ่านแล้ว: เกมหยุดส่งผล (คิวว่าง ไม่รับรายงานใหม่) แต่ยังจำไว้เพื่อพากลับหน้าสถานี
        const st2 = JSON.parse(g.store['beemath-station'])
        assert.equal(st2.passed, true, 'เกมควรรู้ว่าผ่านแล้ว'); assert.deepEqual(st2.queue, [])
        await g.report('lesson', 'u2l1', true, 6, 6)
        assert.deepEqual(JSON.parse(g.store['beemath-station']).queue, [], 'เกมควรเลิกส่งผลหลังผ่านแล้ว')
        assert.deepEqual(st2.have, [2, 5], 'เกมควรจำความคืบหน้าจากผลที่สถานีตอบกลับ')
      }
    }
    if (st === 3) {
      if (how === 'stuck') {
        for (let i = 0; i < 2; i++) await q(`select student_submit_exit_ticket($1,$2,$3,$4,'cut')`, [cid, s.id, code, answers(['2', '3'])])
        return cid
      }
      await q(`select student_submit_exit_ticket($1,$2,$3,$4,'cut')`, [cid, s.id, code, answers()])
    }
    return cid
  }
  const statusOf = async (name, st) => (await q(`select status, details from checkins where session_id=$1 and student_id=$2 and station_id=$3`, [sid, S[name].id, st]))[0]
  const session = async () => (await q(`select * from class_sessions where id=$1`, [sid]))[0]
  const needsAt = async (minsIn) => {
    const s = await session()
    const checkins = await q(`select * from checkins where session_id=$1`, [sid])
    const byKey = Object.fromEntries(checkins.map((c) => [`${c.student_id}-${c.station_id}`, c]))
    const startMs = new Date(s.round_started_at).getTime()
    return teacherNeeds({ active: await q(`select * from students where active`), byKey, checkins, round: s.current_round,
      running: s.status === 'running', startMs, minutes: s.round_minutes, now: startMs + minsIn * 60000, questions: qs })
  }
  const has = (N, kind, name) => N.some((n) => n.kind === kind && n.student?.name === name)
  const summary = async () => sessionSummary({ students: await q(`select * from students`), checkins: await q(`select * from checkins where session_id=$1`, [sid]),
    questions: qs, answers: await q(`select * from exit_ticket_answers`), session: await session() })
  const hive = async (name) => (await one(`select student_context($1) r`, [S[name].id])).group
  const approve = (name, st) => q(`update checkins set status='passed', approved_by_teacher=true, completed_at=now() where session_id=$1 and student_id=$2 and station_id=$3`, [sid, S[name].id, st])

  let C
  await t.test('รอบที่ 1', async () => {
    assert.equal(await nextRound(), 1); C = await codesOf(1)
    assert.equal(Object.keys(C).length, 3)
    await fails(`select student_check_in($1,2,$2)`, [S['มายด์'].id, C[2]]) // กลุ่ม 1 เข้าผิดสถานี
    await fails(`select student_check_in($1,1,'0000')`, [S['มายด์'].id]) // รหัสผิด
    await doStation('มายด์', 1, C[1]); await doStation('ฟ้า', 1, C[1])
    assert.equal((await statusOf('มายด์', 1)).status, 'passed')

    const s = await session()
    const g = groupAtS1(s.current_round, s.status === 'running')
    assert.equal(g, 1)
    const tb = stationTable({ students: await q(`select * from students`), checkins: await q(`select * from checkins where session_id=$1`, [sid]), group: g })
    assert.equal(tb.passed, 2); assert.equal(tb.sent, 2); assert.equal(tb.prompts[0].id, 'bar')
    assert.deepEqual(tb.items.map((it) => it.wrong.map((s) => s.name)), [[], [], [], ['มายด์']])

    await doStation('ใบเตย', 2, C[2])
    const g2 = (await statusOf('ใบเตย', 2)).details
    assert.deepEqual(g2.lessons, ['u1l1', 'u1l2']); assert.equal(g2.source, 'auto')
    await doStation('เจ', 2, C[2], 'slow')
    await doStation('ภูมิ', 3, C[3]); await doStation('ก้อง', 3, C[3], 'stuck')
    assert.equal((await statusOf('ก้อง', 3)).details.attempts, 2)
    const N = await needsAt(10)
    assert.ok(has(N, 'stuck', 'ก้อง')); assert.ok(has(N, 'slow', 'เจ'))
    assert.deepEqual((await hive('มายด์')).map((m) => m.passed), [[1], [1]])
  })

  await t.test('รอบที่ 2 (เปลี่ยนรอบเองเมื่อหมดเวลา)', async () => {
    await q(`update class_sessions set round_started_at = now() - interval '16 minutes' where id=$1`, [sid])
    await q(`update auth.cur set j='{}'`); await q(`select auto_advance()`); await q(`update auth.cur set j='{"email":"t@school.th"}'`)
    assert.equal((await session()).current_round, 2)
    const C1 = C; C = await codesOf(2)
    assert.notDeepEqual(C, C1)
    await fails(`select student_check_in($1,2,$2)`, [S['มายด์'].id, C1[2]], /รหัสสถานีไม่ถูกต้อง/)
    await checkIn('มายด์', 1, C1[1]) // กลับเข้าสถานีที่เคยเช็คอินด้วยรหัสเดิมได้ (เผื่อเปลี่ยนเครื่อง)
    const again = await checkIn('มายด์', 1, C1[1]) // เช็คอินซ้ำ (เน็ตหลุดแล้วกดอีกครั้ง) ไม่เกิดรายการใหม่
    assert.equal((await q(`select count(*)::int n from checkins where session_id=$1 and student_id=$2 and station_id=1`, [sid, S['มายด์'].id]))[0].n, 1)
    assert.ok(again.checkin_id)
    await doStation('มายด์', 2, C[2], 'ingame')
    await doStation('ใบเตย', 3, C[3]); await doStation('เจ', 3, C[3])
    await doStation('ภูมิ', 1, C[1])
    let N = await needsAt(5)
    assert.ok(has(N, 'late', 'ฟ้า') && has(N, 'late', 'ก้อง'))
    assert.ok(has(N, 'behind', 'เจ') && has(N, 'behind', 'ก้อง'))
    assert.equal(N[0].level, 'urgent')
    const sm = await summary()
    assert.ok(sm.follow.some((f) => f.student.name === 'ก้อง' && f.missing.some((m) => m.st === 3 && m.state === 'progress')))
    await approve('ก้อง', 3)
    await doStation('ก้อง', 1, C[1]); await doStation('ฟ้า', 2, C[2])
    N = await needsAt(6)
    assert.ok(!has(N, 'late', 'ฟ้า') && !has(N, 'behind', 'ก้อง'))
  })

  await t.test('รอบที่ 3 และจบคาบ', async () => {
    assert.equal(await nextRound(), 3); C = await codesOf(3)
    await doStation('มายด์', 3, C[3]); await doStation('ฟ้า', 3, C[3])
    await doStation('ใบเตย', 1, C[1])
    await approve('เจ', 2)
    await doStation('เจ', 1, C[1])
    await doStation('ภูมิ', 2, C[2]); await doStation('ก้อง', 2, C[2])
    for (const n of ['มายด์', 'ใบเตย', 'ภูมิ']) assert.ok((await hive(n)).every((m) => m.passed.length === 3), n)
    assert.equal((await needsAt(10)).filter((n) => n.student).length, 0)

    await q(`select teacher_end_session($1)`, [sid])
    const token = (await q(`select game_token from checkins where session_id=$1 and status='passed' and station_id=2 limit 1`, [sid]))[0].game_token
    const after = await one(`select game_report($1,'lesson','u2l1',true,6,6) r`, [token])
    assert.ok(['session_closed', 'already_passed'].includes(after.reason), after.reason)
    assert.equal((await q(`select count(*)::int n from checkins where session_id=$1 and status='passed'`, [sid]))[0].n, 18)
    const sm = await summary()
    assert.equal(sm.complete, 6); assert.equal(sm.follow.length, 0); assert.equal(sm.approved.length, 2)
    assert.ok(sm.reteach.length >= 2)
    assert.ok(sm.perQ.every((p) => p.n === 6))
  })

  await t.test('สิทธิ์: คนนอก (anon) อ่านตาราง checkins ตรง ๆ ไม่ได้', async () => {
    await q(`set role anon`)
    const rows = await q(`select * from checkins`).catch((e) => e)
    await q(`reset role`)
    assert.ok(rows instanceof Error || rows.length === 0)
  })
})

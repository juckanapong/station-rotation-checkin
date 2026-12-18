// สรุปหลังคาบ: ใครต้องตามต่อ · กลุ่มสอนซ่อมคาบหน้า · Exit Ticket รายข้อ · เวลาเฉลี่ยต่อสถานี
// คำนวณจากข้อมูลชุดเดียวกับ Dashboard (ไม่ต้องเพิ่มอะไรในฐานข้อมูล)
import { UNSURE, BAR_UNSURE_ALL, BAL_UNSURE, BAL_TOPIC, roundFor, etSlots } from './config'

const byNumber = (a, b) => a.group_no - b.group_no || a.number - b.number

// session: ถ้าคาบยังเดินอยู่ นับเฉพาะสถานีที่ถึงรอบของกลุ่มแล้ว (สถานีของรอบถัดไปยังไม่นับว่า "ไม่ได้เข้า")
export function sessionSummary({ students, checkins, questions = [], answers = [], session = null }) {
  const live = session && session.status !== 'ended'
  const due = (s, st) => !live || roundFor(s.group_no, st) <= (session.current_round || 0)
  const active = students.filter((s) => s.active).sort(byNumber)
  const ids = new Set(active.map((s) => s.id))
  const mine = checkins.filter((c) => ids.has(c.student_id))
  const byKey = {}
  mine.forEach((c) => { byKey[`${c.student_id}-${c.station_id}`] = c })

  // 1) ใครยังไม่ผ่าน · ใครครูอนุมัติแทน (ควรเช็กงานอีกครั้ง)
  const follow = [], approved = []
  let complete = 0
  active.forEach((s) => {
    const missing = []
    ;[1, 2, 3].forEach((st) => {
      const c = byKey[`${s.id}-${st}`]
      if (!c) { if (due(s, st)) missing.push({ st, state: 'none' }) }
      else if (c.status !== 'passed') missing.push({ st, state: 'progress', note: c.details?.kind === 'exit' ? `Exit Ticket ${c.score ?? 0}/${c.max_score ?? '?'}` : c.details?.kind === 'bal_check' ? `เช็กความเข้าใจ ${c.score ?? 0}/${c.max_score ?? '?'}` : '' })
      else if (c.approved_by_teacher) approved.push({ student: s, st })
    })
    if (missing.length) follow.push({ student: s, missing })
    if ([1, 2, 3].every((st) => byKey[`${s.id}-${st}`]?.status === 'passed')) complete++
  })

  // 2) กลุ่มสอนซ่อม: เรื่องที่บอกว่าไม่มั่นใจ (S2 เกม, S3 บาร์โมเดล) และข้อ Exit Ticket ที่ยังผิด
  const name = (id) => active.find((s) => s.id === id)
  const reteach = []
  const topics = (kind, list, where) => list.forEach(([id, t]) => {
    if (id === 'none') return
    const who = mine.filter((c) => [].concat(kind).includes(c.details?.kind) && c.details.unsure === id).map((c) => name(c.student_id)).filter(Boolean).sort(byNumber)
    if (who.length) reteach.push({ id: `${[].concat(kind)[0]}-${id}`, title: t, from: where, who })
  })
  topics(['balance', 'bal_check'], BAL_UNSURE, 'บอกเองที่ S1 ตาชั่ง')
  topics('game', UNSURE, 'บอกเองที่ S2 เกม')
  topics('exit', BAR_UNSURE_ALL, 'บอกเองที่ S3 บาร์โมเดล')

  const exitIds = new Set(mine.filter((c) => c.station_id === 3).map((c) => c.id))
  const ans = answers.filter((a) => exitIds.has(a.checkin_id))
  const studentOf = Object.fromEntries(mine.map((c) => [c.id, c.student_id]))
  // ข้อเดียวกันมีหลายแบบในคลังข้อสอบ: รวมทุกแบบเป็นข้อเดียว
  const perQ = etSlots(questions).map((sl) => {
    const qids = new Set(sl.qs.map((q) => q.id))
    const a = ans.filter((x) => qids.has(x.question_id))
    const wrong = a.filter((x) => !x.is_correct).map((x) => name(studentOf[x.checkin_id])).filter(Boolean).sort(byNumber)
    return { label: sl.label, topic: sl.topic, hint: sl.hint, n: a.length, right: a.length - wrong.length,
      pct: a.length ? Math.round(((a.length - wrong.length) / a.length) * 100) : null, wrong }
  })
  perQ.forEach((p) => {
    if (p.wrong.length) reteach.push({ id: `q-${p.label}`, title: `Exit Ticket ข้อ ${p.label}`, from: p.hint ? `ทบทวน ${p.hint}` : 'ยังตอบผิดอยู่', who: p.wrong, question: p.topic })
  })
  // Station 1 เช็กความเข้าใจ: ผลล่าสุดของแต่ละคน รายข้อ
  const balQ = balPerItem(mine).map((p) => ({ ...p, wrong: p.wrong.map(name).filter(Boolean).sort(byNumber) }))
  balQ.forEach((p) => {
    if (p.wrong.length) reteach.push({ id: `s1-${p.label}`, title: `S1 ข้อ ${p.label} ${p.topic}`, from: 'เช็กความเข้าใจจากตาชั่ง', who: p.wrong })
  })
  reteach.sort((a, b) => b.who.length - a.who.length)

  // 3) เวลาเฉลี่ยต่อสถานี (นาที) ไม่นับที่ครูอนุมัติแทน
  const time = [1, 2, 3].map((st) => {
    const ms = mine.filter((c) => c.station_id === st && c.status === 'passed' && !c.approved_by_teacher && c.completed_at && c.checked_in_at)
      .map((c) => new Date(c.completed_at) - new Date(c.checked_in_at)).filter((x) => x > 0)
    return { st, n: ms.length, avg: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length / 60000 : null }
  })

  return { total: active.length, complete, follow, approved, reteach, perQ, balQ, time }
}

// Station 1 เช็กความเข้าใจ: แต่ละข้อมีกี่คนทำ ถูกกี่ % ใครยังผิด (student_id)
export function balPerItem(checkins) {
  const done = checkins.filter((c) => c.details?.kind === 'bal_check' && c.details.items)
  return Object.entries(BAL_TOPIC).map(([label, topic]) => {
    const got = done.filter((c) => label in c.details.items)
    const wrong = got.filter((c) => !c.details.items[label]).map((c) => c.student_id)
    return { label, topic, n: got.length, pct: got.length ? Math.round(((got.length - wrong.length) / got.length) * 100) : null, wrong }
  })
}

// ข้อความสั้นสำหรับคัดลอกไปวางใน LINE หรือบันทึกหลังสอน
export function summaryText(sum, title) {
  const L = [`สรุปคาบ ${title}`, `ผ่านครบ 3 สถานี ${sum.complete}/${sum.total} คน`]
  if (sum.follow.length) {
    L.push('', `ต้องตามต่อ ${sum.follow.length} คน`)
    sum.follow.forEach(({ student: s, missing }) => L.push(`- ${s.name} (กลุ่ม ${s.group_no}): ${missing.map((m) => `S${m.st} ${m.state === 'none' ? 'ไม่ได้เข้า' : 'ยังไม่ผ่าน'}`).join(', ')}`))
  }
  if (sum.approved.length) L.push('', `ครูอนุมัติแทน: ${sum.approved.map((a) => `${a.student.name} S${a.st}`).join(', ')}`)
  if (sum.reteach.length) {
    L.push('', 'สอนซ่อมคาบหน้า')
    sum.reteach.slice(0, 6).forEach((r) => L.push(`- ${r.title} (${r.who.length} คน · ${r.from}): ${r.who.map((s) => s.name).join(', ')}`))
  }
  return L.join('\n')
}

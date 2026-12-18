// แท็บ "โต๊ะ S1" ของครู: Station 1 เป็นสถานีที่ครูนำอภิปรายเอง ครูยืนที่โต๊ะ ต้องการเห็นเฉพาะกลุ่มตรงหน้า
// คำนวณจากข้อมูลชุดเดียวกับ Dashboard (ไม่ต้องเพิ่มอะไรในฐานข้อมูล)
import { BAL_UNSURE, BAL_PROMPTS, BAL_TOPIC, BAL_DEMO, roundFor } from './config'

// กลุ่มที่อยู่ Station 1 ในรอบนี้ (ยังไม่เริ่มรอบหรือจบคาบแล้ว คืน null)
export const groupAtS1 = (round, running) => (running && round >= 1 && round <= 3 ? [1, 2, 3].find((g) => roundFor(g, 1) === round) : null)

const norm = (eq) => String(eq || '').toLowerCase().replace(/[−–—]/g, '-').replace(/[×·]/g, '*').replace(/\s+/g, '')
const byNumber = (a, b) => (a.number ?? 0) - (b.number ?? 0)

export function stationTable({ students, checkins, group }) {
  const members = students.filter((s) => s.active && s.group_no === group).sort(byNumber)
  const ids = new Set(members.map((s) => s.id))
  const mine = checkins.filter((c) => c.station_id === 1 && ids.has(c.student_id))
  const cOf = Object.fromEntries(mine.map((c) => [c.student_id, c]))

  const rows = members.map((s) => {
    const c = cOf[s.id]
    const bal = c?.details?.kind === 'balance' ? c.details : null
    const chk = c?.details?.kind === 'bal_check' ? c.details : null
    const state = !c ? 'none' : c.status !== 'passed' ? 'in' : c.approved_by_teacher && !bal && !chk ? 'approved' : 'passed'
    return { student: s, checkin: c || null, state, bal, chk, evidence: !bal && !chk && c?.status === 'passed' ? c.evidence : null }
  })

  // สมการที่กลุ่มเขียน: รวมสมการเดียวกัน (ไม่สนช่องว่าง) ไว้ด้วยกัน
  const eqMap = new Map()
  rows.filter((r) => r.bal).forEach((r) => {
    const k = norm(r.bal.equation)
    if (!eqMap.has(k)) eqMap.set(k, { eq: r.bal.equation, x: r.bal.x, who: [], steps: [] })
    const e = eqMap.get(k)
    e.who.push(r.student)
    if (r.bal.steps) e.steps.push({ student: r.student, text: r.bal.steps })
  })
  const equations = [...eqMap.values()].sort((a, b) => b.who.length - a.who.length)

  // เรื่องที่ยังไม่มั่นใจ → คำถามชวนคิด เรียงจากคนมากไปน้อย (ยังไม่มีใครส่ง ใช้ 2 เรื่องแรกเป็นค่าเริ่มต้น)
  const unsure = BAL_UNSURE.filter(([id]) => id !== 'none').map(([id, name]) => ({
    id, name, who: rows.filter((r) => (r.bal || r.chk)?.unsure === id).map((r) => r.student), prompts: BAL_PROMPTS[id] || [],
  }))
  const picked = unsure.filter((u) => u.who.length).sort((a, b) => b.who.length - a.who.length)
  const prompts = picked.length ? picked : unsure.slice(0, 2)

  // เช็กความเข้าใจ 4 ข้อ: ข้อไหนที่คนในกลุ่มยังพลาด (ผลส่งครั้งล่าสุด) → สาธิตจอนั้นใน PhET ซ้ำ
  const sent = rows.filter((r) => r.chk?.items)
  const items = Object.entries(BAL_TOPIC).map(([label, topic]) => ({
    label, topic, demo: BAL_DEMO[label], n: sent.length,
    wrong: sent.filter((r) => r.chk.items[label] === false).map((r) => r.student),
  }))

  const count = (st) => rows.filter((r) => r.state === st).length
  return {
    rows, equations, prompts, items, sent: sent.length, fromGroup: picked.length > 0,
    total: rows.length, passed: count('passed') + count('approved'), inside: count('in'), none: count('none'),
  }
}

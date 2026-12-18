// "สมุดผึ้งของฉัน": สรุปส่วนตัวของนักเรียนตอนจบคาบ (หรือเมื่อผ่านครบ 3 สถานี)
// ใช้ my_checkins + questions จาก student_context ที่หน้านักเรียนโหลดอยู่แล้ว ไม่ต้องเพิ่มอะไรในฐานข้อมูล
import { UNSURE_NAME, BAR_UNSURE_NAME, BAL_UNSURE_NAME, BAL_TOPIC, GAME_LESSON_NAME } from './config'

// เรื่องที่ไม่มั่นใจ → ไปฝึกต่อที่ไหน
const BAL_NEXT = {
  write: 'เล่นบท "สมการเหมือนตาชั่ง" ในเกม Bee Math แล้วลองเขียนสมการจากตาชั่งทีละข้าง',
  same: 'เล่นบท "สมการเหมือนตาชั่ง" ในเกม Bee Math สังเกตว่าทำอะไรข้างหนึ่ง ต้องทำแบบเดียวกันอีกข้าง',
  order: 'เล่นบท "สมการสองขั้นตอน" ในเกม Bee Math: เอาตัวเลขที่บวกหรือลบออกก่อน แล้วค่อยหาร',
  check: 'ทุกครั้งที่ได้ค่า x ให้แทนค่ากลับลงไปในสมการ ดูว่าสองข้างเท่ากันไหม',
  bar: 'ลองวาดบาร์โมเดลจากตาชั่ง: แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา แล้วเทียบกับเฉลยในหน้าสถานี',
}
const BAL_KINDS = ['balance', 'bal_check']
const GAME_NEXT = { addsub: ['u2l1'], muldiv: ['u2l2'], twostep: ['u2l3'], bar: ['u3l1', 'u3l3'] }
// ขั้นที่ไม่มั่นใจ → ข้อใน Exit Ticket ที่ใช้ขั้นนั้น (เอาหน้านิทานจากข้อนั้นมาแนะนำ) · draw/cut/split/write เป็นตัวเลือกชุดเดิม
const BAR_LABEL = { plan: '1', solve: '4ก', check: '4ข', draw: '1', cut: '2', split: '3', write: '4ก' }
const BAR_TODO = { read: 'อ่านนิทานหน้า 34 (สี่ขั้นตอนของคุณปู่) แล้วฝึกถามตัวเองว่ารู้อะไร กำลังหาอะไร หน่วยอะไร' }

export function myRecap({ checkins, questions, balance }) {
  const c = Object.fromEntries((checkins || []).map((x) => [x.station_id, x]))
  const hintOf = (label) => (questions || []).find((q) => q.label === label)?.hint
  const game = (ids) => `เล่นบท ${ids.map((id) => `"${GAME_LESSON_NAME[id]}"`).join(' และ ')} ในเกม Bee Math`

  const rows = [1, 2, 3].map((st) => {
    const x = c[st]
    const d = x?.details || {}
    let line = !x ? 'ยังไม่ได้เข้าสถานีนี้' : x.status !== 'passed' ? 'ยังไม่ผ่าน' : 'ผ่านแล้ว'
    if (x?.status === 'passed') {
      if (d.kind === 'balance') line = `${d.equation} ได้ x = ${d.x}`
      else if (d.kind === 'bal_check') line = `เช็กความเข้าใจ ${x.score}/${x.max_score}`
      else if (d.kind === 'game') line = [`ผ่านบทเรียน ${(d.lessons || []).length} บท`, d.timed != null ? `ผึ้งเร่งรีบ ${d.timed} ข้อ` : null].filter(Boolean).join(' · ')
      else if (x.max_score) line = `Exit Ticket ${x.score}/${x.max_score}`
      if (x.approved_by_teacher && !d.kind) line = 'ครูอนุมัติให้ผ่าน'
    } else if (x && d.kind === 'bal_check') line = `เช็กความเข้าใจ ${x.score ?? 0}/${x.max_score ?? '?'} ยังไม่ผ่าน`
    else if (x && d.kind === 'exit') line = `Exit Ticket ${x.score ?? 0}/${x.max_score ?? '?'} ยังไม่ผ่าน`
    return { st, passed: x?.status === 'passed', line }
  })

  const next = []
  const d1 = BAL_KINDS.includes(c[1]?.details?.kind) ? c[1].details : null
  if (d1?.unsure && d1.unsure !== 'none' && BAL_NEXT[d1.unsure]) next.push({ st: 1, topic: BAL_UNSURE_NAME[d1.unsure], todo: BAL_NEXT[d1.unsure] })
  // ข้อเช็กความเข้าใจที่ยังผิด (เฉพาะคนที่ยังไม่ผ่าน S1) → ดูจอไหนใน PhET
  if (d1?.kind === 'bal_check' && c[1].status !== 'passed') (d1.wrong || []).forEach((label) => {
    const h = (balance || []).find((q) => q.label === label)?.hint
    if (BAL_TOPIC[label]) next.push({ st: 1, topic: `ข้อ ${label} ${BAL_TOPIC[label]}`, todo: h || 'ลองทำบนตาชั่งใน PhET อีกครั้ง' })
  })
  const u2 = c[2]?.details?.kind === 'game' ? c[2].details.unsure : null
  if (u2 && u2 !== 'none' && GAME_NEXT[u2]) next.push({ st: 2, topic: UNSURE_NAME[u2], todo: game(GAME_NEXT[u2]) })
  const d3 = c[3]?.details?.kind === 'exit' ? c[3].details : null
  if (d3?.unsure && d3.unsure !== 'none') {
    const h = hintOf(BAR_LABEL[d3.unsure])
    next.push({ st: 3, topic: BAR_UNSURE_NAME[d3.unsure], todo: BAR_TODO[d3.unsure] || (h ? `อ่าน ${h} อีกครั้ง` : 'อ่านนิทานบาร์โมเดลอีกครั้ง') })
  }
  // ข้อ Exit Ticket ที่ยังผิดตอนส่งครั้งล่าสุด (เฉพาะคนที่ยังไม่ผ่าน S3)
  // หน้านิทานซ้ำกับเรื่องที่บอกว่าไม่มั่นใจแล้ว ไม่ต้องขึ้นซ้ำ
  const seen = new Set(d3?.unsure ? [hintOf(BAR_LABEL[d3.unsure])] : [])
  if (d3 && c[3].status !== 'passed') (d3.wrong || []).forEach((label) => {
    const h = hintOf(label)
    if (h && !seen.has(h)) { seen.add(h); next.push({ st: 3, topic: `Exit Ticket ข้อ ${label}`, todo: `อ่าน ${h}` }) }
  })

  return { rows, next, passed: rows.filter((r) => r.passed).length }
}

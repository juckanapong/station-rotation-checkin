// "ใครต้องการครูตอนนี้": คำนวณจากข้อมูลที่หน้าครูโหลดอยู่แล้ว (ไม่ต้องเพิ่มตารางหรือฟังก์ชันในฐานข้อมูล)
// level: urgent (ต้องไปดูเดี๋ยวนี้) · help (ควรไปช่วย) · info (ทั้งห้อง ใช้วางแผนรอบถัดไป)
import { expectedStation, ALERT_AFTER_MIN, UNSURE, BAR_UNSURE_ALL, BAL_UNSURE, GAME_LESSON_NAME } from './config'

const LEVEL = { urgent: 0, help: 1, info: 2 }
const mins = (from, now) => Math.max(0, Math.floor((now - new Date(from).getTime()) / 60000))

// active: นักเรียนที่ใช้งาน · byKey: { 'studentId-stationId': checkin } · questions: คำถาม Exit Ticket (มี label, hint)
export function teacherNeeds({ active, byKey, checkins, round, running, startMs, minutes, now, questions = [] }) {
  if (!running || !round || !startMs) return []
  const items = []
  const elapsed = (now - startMs) / 60000
  const slowAfter = Math.max(8, Math.round(minutes * 0.6))
  const hintOf = Object.fromEntries(questions.map((q) => [q.label ?? String(q.position), q.hint]))

  active.forEach((s) => {
    const g = s.group_no
    const exp = expectedStation(g, round)
    const c = byKey[`${s.id}-${exp}`]
    const base = { student: s, group: g }

    // 1) ยังไม่เข้าสถานีของรอบนี้
    if (!c && elapsed >= ALERT_AFTER_MIN) {
      items.push({ ...base, kind: 'late', level: 'urgent', stationId: exp, age: Math.floor(elapsed),
        tag: `ยังไม่เข้าสถานี · S${exp}`, title: `${s.name} กลุ่ม ${g} ยังไม่เข้า S${exp}`,
        sub: `เริ่มรอบมา ${Math.floor(elapsed)} นาทีแล้ว`, sig: 'none' })
    }

    // 2) ค้างหรือข้ามสถานีของรอบก่อน
    for (let r = 1; r < round; r++) {
      const st = expectedStation(g, r)
      const p = byKey[`${s.id}-${st}`]
      if (p?.status === 'passed') continue
      items.push({ ...base, kind: 'behind', level: 'help', stationId: st, age: (round - r) * minutes,
        tag: `ค้างจากรอบ ${r} · S${st}`, title: `${s.name} กลุ่ม ${g} ยังไม่ผ่าน S${st}`,
        sub: p ? `เข้าแล้วแต่ยังส่งหลักฐานไม่ผ่าน · รอบนี้ต้องอยู่ S${exp}` : `ไม่ได้เข้าสถานีนี้เลย · รอบนี้ต้องอยู่ S${exp}`,
        sig: p ? p.status + (p.details?.attempts || '') : 'none' })
    }

    if (!c || c.status === 'passed') return
    const d = c.details || {}
    const inFor = c.checked_in_at ? mins(c.checked_in_at, now) : 0

    // 3) Exit Ticket ส่งหลายครั้งแล้วยังไม่ผ่าน
    if (d.kind === 'exit' && (d.attempts || 1) >= 2) {
      const wrong = d.wrong || []
      const hints = [...new Set(wrong.map((w) => hintOf[w]).filter(Boolean))]
      items.push({ ...base, kind: 'stuck', level: 'help', stationId: exp, age: inFor + 100,
        tag: `ติดอยู่ · S${exp} Exit Ticket`,
        title: `${s.name} กลุ่ม ${g} ส่ง ${d.attempts} ครั้ง ยังผิด${wrong.length ? `ข้อ ${wrong.join(', ')}` : ''}`,
        sub: [c.score != null && c.max_score ? `ได้ ${c.score}/${c.max_score}` : '', hints.length ? `ดู ${hints.join(', ')}` : ''].filter(Boolean).join(' · '),
        sig: `a${d.attempts}` })
      return
    }

    // 4) อยู่ในสถานีนานแล้วยังไม่ผ่าน (Station 2: เกมยังไม่ส่งผลมาเลยหลัง 5 นาที ก็นับ)
    const game = d.kind === 'game_live'
    const noReports = exp === 2 && !(d.reports > 0)
    if (inFor >= slowAfter || (noReports && inFor >= 5)) {
      const lessons = game ? d.lessons || [] : []
      const last = lessons.length ? GAME_LESSON_NAME[lessons[lessons.length - 1]] : null
      const sub = exp === 2
        ? (noReports ? 'เกมยังไม่ส่งผลมาเลย อาจยังไม่ได้เปิดเกมจากปุ่มในหน้าสถานี'
          : `ผ่านบทเรียน ${lessons.length} บท${last ? ` ล่าสุด “${last}”` : ''}${d.timed != null ? ` · ผึ้งเร่งรีบ ${d.timed} ข้อ` : ''}`)
        : exp === 3 ? (d.kind === 'exit' ? `ส่งแล้ว 1 ครั้ง ได้ ${c.score ?? 0}/${c.max_score ?? '?'}` : 'ยังไม่ส่ง Exit Ticket')
        : d.kind === 'bal_check' ? `เช็กความเข้าใจแล้ว ${d.attempts || 1} ครั้ง ได้ ${c.score ?? 0}/${c.max_score ?? '?'}`
        : exp === 1 ? 'ยังไม่ส่งเช็กความเข้าใจ (อาจยังฟังครูอยู่)'
        : 'ยังไม่ส่งหลักฐาน'
      items.push({ ...base, kind: 'slow', level: 'help', stationId: exp, age: inFor,
        tag: `อยู่ S${exp} มา ${inFor} นาที`, title: `${s.name} กลุ่ม ${g} ยังไม่ผ่าน S${exp}`,
        sub, sig: `${Math.floor(inFor / 5)}-${d.reports || 0}` })
    }
  })

  // 5) ทั้งห้อง: เรื่องที่หลายคนบอกว่ายังไม่มั่นใจ (เกม S2 และขั้นบาร์โมเดล S3)
  const need = Math.max(3, Math.ceil(active.length * 0.2))
  const name = Object.fromEntries(active.map((s) => [s.id, s.name]))
  const topic = (kind, list, label, where) => list.forEach(([id, t]) => {
    if (id === 'none') return
    const who = checkins.filter((c) => [].concat(kind).includes(c.details?.kind) && c.details.unsure === id && name[c.student_id])
    if (who.length < need) return
    items.push({ kind: 'topic', level: 'info', stationId: where, age: who.length, badge: String(who.length),
      tag: `ทั้งห้อง · ${label}`, title: `${who.length} คนยังไม่มั่นใจ “${t}”`,
      sub: who.map((c) => name[c.student_id]).join(', '), sig: String(who.length), id: `topic-${[].concat(kind)[0]}-${id}` })
  })
  topic(['balance', 'bal_check'], BAL_UNSURE, 'ตาชั่ง S1', 1)
  topic('game', UNSURE, 'เกม S2', 2)
  topic('exit', BAR_UNSURE_ALL, 'บาร์โมเดล S3', 3)

  return items
    .map((it) => ({ ...it, id: it.id || `${it.kind}-${it.student.id}-${it.stationId}`, badge: it.badge || [...(it.student?.name || '?').replace(/^[เแโใไ]/, '')][0] }))
    .sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || b.age - a.age)
}

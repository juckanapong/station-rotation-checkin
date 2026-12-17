// วางรายชื่อนักเรียนจาก Excel/Sheets/LINE: รับได้หลายแบบต่อบรรทัด
//   เลขที่,ชื่อ,กลุ่ม   ·   เลขที่,ชื่อ   ·   1. ชื่อ   ·   ชื่อ อย่างเดียว   ·   ชื่อ,กลุ่ม
// ไม่มีเลขที่ → เรียงให้ต่อจาก startNumber · ไม่มีกลุ่ม → แบ่ง 3 กลุ่มตามลำดับเลขที่ (กลุ่มละเท่า ๆ กัน)
export const PLACEHOLDER = /^นักเรียน\s*\d+$/

// existing = จำนวนคนเดิมในกลุ่ม 1–3 (ตอนเพิ่มต่อท้าย) → คนที่ไม่ได้ระบุกลุ่มจะเติมเข้ากลุ่มที่คนน้อยที่สุด
export function parseRoster(text, startNumber = 1, existing = null) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const errors = []
  const rows = lines.map((l, i) => {
    const p = l.split(/\t|,/).map((x) => x.trim()).filter((x, j, a) => x !== '' || j < a.length - 1)
    let number = null, name = '', group = null
    // "1. สมชาย" หรือ "1 สมชาย"
    const m = p.length <= 2 && p[0].match(/^(\d+)[.)\s]+(\S.*)$/)
    if (m) { p.splice(0, 1, m[1], m[2]) }
    if (/^\d+$/.test(p[0]) && p.length >= 2) {
      number = Number(p[0]); name = p[1] || ''
      if (p[2] !== undefined && p[2] !== '') group = Number(p[2])
    } else {
      name = p[0]
      if (p[1] !== undefined && /^\d+$/.test(p[1])) group = Number(p[1])
    }
    name = name.replace(/\s+/g, ' ')
    if (!name) errors.push(`บรรทัด ${i + 1}: ไม่มีชื่อ`)
    if (group !== null && ![1, 2, 3].includes(group)) errors.push(`บรรทัด ${i + 1}: กลุ่มต้องเป็น 1, 2 หรือ 3`)
    return { number, name, group_no: group }
  })
  let n = startNumber
  rows.forEach((r) => { if (r.number == null) r.number = n; n = Math.max(n, r.number) + 1 })
  const dup = rows.map((r) => r.number).filter((x, i, a) => a.indexOf(x) !== i)
  if (dup.length) errors.push(`เลขที่ซ้ำ: ${[...new Set(dup)].join(', ')}`)
  const auto = rows.some((r) => r.group_no == null)
  if (auto && existing) {
    const n = [0, 1, 2].map((i) => (existing[i] || 0) + rows.filter((r) => r.group_no === i + 1).length)
    rows.forEach((r) => {
      if (r.group_no != null) return
      const g = n.indexOf(Math.min(...n)); r.group_no = g + 1; n[g]++
    })
  } else if (auto) {
    const sorted = [...rows].sort((a, b) => a.number - b.number)
    // แบ่งตามลำดับเลขที่ให้กลุ่มต่างกันไม่เกิน 1 คน เช่น 7 คน → 3/2/2, 14 คน → 5/5/4
    sorted.forEach((r, i) => { if (r.group_no == null) r.group_no = Math.floor((i * 3) / sorted.length) + 1 })
  }
  const sizes = [1, 2, 3].map((g) => rows.filter((r) => r.group_no === g).length)
  return { rows, errors, auto, fill: auto && !!existing, sizes }
}

// เช็กความพร้อมของรายชื่อก่อนเริ่มคาบ
export function rosterReady(students) {
  const active = students.filter((s) => s.active)
  const sizes = [1, 2, 3].map((g) => active.filter((s) => s.group_no === g).length)
  const placeholder = active.filter((s) => PLACEHOLDER.test(s.name || '')).length
  const issues = []
  if (!active.length) issues.push('ยังไม่มีรายชื่อนักเรียน')
  else {
    if (placeholder) issues.push(`ยังเป็นชื่อตัวอย่าง "นักเรียน 1, 2, …" อยู่ ${placeholder} คน`)
    if (sizes.some((n) => n === 0)) issues.push(`มีกลุ่มที่ไม่มีสมาชิก (กลุ่ม 1–3: ${sizes.join(' / ')} คน)`)
    else if (Math.max(...sizes) - Math.min(...sizes) > 2) issues.push(`กลุ่มมีจำนวนคนต่างกันมาก (${sizes.join(' / ')} คน)`)
  }
  return { ok: issues.length === 0, issues, sizes, total: active.length }
}

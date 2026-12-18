// ตรวจว่าฐานข้อมูล Supabase ตรงกับหน้าเว็บรุ่นนี้ไหม (เคยเกิด: รัน schema.sql ไม่ครบ แล้ว Station 2 กลายเป็นช่องกรอกคะแนน)
// ใช้แค่สิ่งที่หน้าครูโหลดอยู่แล้ว + เรียกฟังก์ชันด้วยค่าปลอม 3 ครั้ง (ไม่เขียนข้อมูลใด ๆ)
// ทุกข้อซ่อมได้ด้วย supabase/repair_all.sql (ไม่ลบข้อมูล รันซ้ำได้)
export const REPAIR_FILE = 'supabase/repair_all.sql'
const ZERO = '00000000-0000-0000-0000-000000000000'
const missingFn = (error) => error?.code === 'PGRST202' || /could not find the function|schema cache/i.test(error?.message || '')

export async function checkDb(supabase, { stations, questions }) {
  const issues = []
  const st = Object.fromEntries((stations || []).map((s) => [s.id, s]))
  if (st[1]?.evidence_kind !== 'balance_check') issues.push('Station 1 ยังเป็นแบบฟอร์มเดิม ไม่ใช่เช็กความเข้าใจจากตาชั่ง 4 ข้อ')
  if (st[2]?.evidence_kind !== 'game') issues.push('Station 2 ยังเป็นช่องกรอกคะแนน นักเรียนจะไม่เห็นปุ่มเปิดเกม')
  else if (!st[2]?.rules?.game_url) issues.push('Station 2 ยังไม่มีลิงก์เกมและเกณฑ์ผ่าน')
  if (st[3]?.evidence_kind !== 'exit_ticket' || !st[3]?.rules?.min_correct || !(questions || []).some((q) => q.kind && q.label === '4ข'))
    issues.push('Station 3 ยังเป็น Exit Ticket ชุดเดิม ไม่ใช่บาร์โมเดล 5 ข้อ')
  else if (!(questions || []).some((q) => q.slot != null))
    issues.push('Station 3 ยังไม่มีคลังข้อสอบจากนิทานบาร์โมเดล (นักเรียนทุกคนได้โจทย์ชุดเดียวกัน)')

  const [rep, ctx, bal, sub] = await Promise.all([
    supabase.rpc('game_report', { p_token: ZERO, p_kind: 'lesson', p_node: 'u1l1', p_passed: false }),
    supabase.rpc('student_context', { p_student_id: null }),
    supabase.rpc('student_submit_balance_check', { p_checkin_id: -1, p_student_id: -1, p_code: '0', p_answers: {}, p_unsure: 'none' }),
    supabase.rpc('game_submit', { p_token: ZERO, p_unsure: 'none' }),
  ])
  // เน็ตหลุดหรือเซิร์ฟเวอร์ล่ม ไม่ใช่ฐานข้อมูลผิดรุ่น: ไม่เตือน
  const offline = [rep, ctx, bal, sub].some((r) => r.error && !r.error.code && /fetch|network/i.test(r.error.message || ''))
  if (offline) return { ok: true, issues: [], offline: true }
  if (rep.error || rep.data?.reason !== 'unknown_token') issues.push('เกม Bee Math ส่งผลเข้าระบบเองไม่ได้')
  if (ctx.error || !ctx.data || !('group' in ctx.data)) issues.push('หน้านักเรียนไม่แสดงรวงผึ้งของกลุ่ม')
  else if (!('classroom' in ctx.data)) issues.push('ฐานข้อมูลยังไม่รองรับหลายห้องเรียน (นักเรียนจะเห็นรายชื่อทุกห้องปนกัน)')
  else if (!('balance' in ctx.data)) issues.push('หน้านักเรียนยังไม่มีโจทย์เช็กความเข้าใจของ Station 1')
  if (missingFn(bal.error)) issues.push('ไม่มีฟังก์ชันรับเช็กความเข้าใจของ Station 1')
  if (sub.error || sub.data?.reason !== 'unknown_token') issues.push('เกม Bee Math ยังส่งผ่าน Station 2 จากในเกมไม่ได้ (นักเรียนต้องกลับมาส่งที่หน้าสถานี)')
  return { ok: issues.length === 0, issues }
}

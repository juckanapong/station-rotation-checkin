// ตัวเรียกฟังก์ชันในฐานข้อมูลแบบเบา สำหรับหน้านักเรียน (หน้าสถานีเรียกแค่ฟังก์ชันใน Supabase ไม่ใช้ล็อกอินหรือ realtime)
// ส่งคำขอแบบเดียวกับ supabase.rpc() ของ @supabase/supabase-js แต่ไม่ต้องโหลดไลบรารีทั้งก้อน (~60 kB) ลงมือถือ
// คืนค่า { data, error } รูปแบบเดียวกัน · หน้าครูและจอห้องเรียนยังใช้ไลบรารีเต็มใน src/supabase.js
const env = import.meta.env || {} // ตอนรันทดสอบด้วย Node ไม่มี import.meta.env
const url = env.VITE_SUPABASE_URL
const key = env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)

// Wi-Fi ห้องเรียนบางทีค้าง: ถ้าเซิร์ฟเวอร์ไม่ตอบใน 15 วินาที ให้ยกเลิก ปุ่มจะได้ไม่ค้าง "กำลังส่ง…" ตลอดไป
const TIMEOUT_MS = 15000

async function rpc(fn, args = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null
  let res, text
  try {
    res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(args),
      signal: ctl?.signal,
    })
    text = await res.text()
  } catch (e) {
    return e?.name === 'AbortError'
      ? { data: null, error: { message: 'สัญญาณช้ามาก เซิร์ฟเวอร์ยังไม่ตอบ ลองกดอีกครั้ง', code: 'timeout' } }
      : { data: null, error: { message: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ตรวจ Wi-Fi แล้วลองอีกครั้ง', code: 'network' } }
  } finally {
    if (timer) clearTimeout(timer)
  }
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  if (!res.ok) {
    const e = body && typeof body === 'object' && body.message ? body : { message: `เซิร์ฟเวอร์ตอบกลับผิดพลาด (${res.status}) ลองอีกครั้ง`, code: String(res.status) }
    return { data: null, error: e }
  }
  return { data: body, error: null }
}

export const api = { rpc }

// ถ้ารอบ 1 หรือ 2 หมดเวลาแล้ว ขอให้เซิร์ฟเวอร์เปลี่ยนรอบ (เซิร์ฟเวอร์ตรวจเวลาเองอีกครั้ง)
// ลองซ้ำได้ทุก 3 วินาที คืนค่า true เมื่อเรียกสำเร็จ
let lastTry = ''
export async function advanceIfDue(session, nowMs) {
  if (!session || session.status !== 'running' || !session.round_started_at) return false
  if (session.current_round < 1 || session.current_round >= 3) return false
  const endsAt = new Date(session.round_started_at).getTime() + session.round_minutes * 60000
  if (nowMs < endsAt) return false
  const k = `${session.id}-${session.current_round}-${Math.floor(nowMs / 3000)}`
  if (k === lastTry) return false
  lastTry = k
  const { error } = await rpc('auto_advance')
  return !error
}

// error นี้เกิดจากสัญญาณ ไม่ใช่จากคำตอบผิด (คำตอบที่กรอกไว้ยังอยู่ กดส่งซ้ำได้)
export const isNetErr = (e) => e?.code === 'network' || e?.code === 'timeout'

// ดึงข้อความ error ที่อ่านได้จาก Supabase
export function errMsg(e) {
  if (!e) return ''
  return e.message || e.error_description || String(e)
}

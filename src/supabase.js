import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key) : null

// ถ้ารอบ 1 หรือ 2 หมดเวลาแล้ว ขอให้เซิร์ฟเวอร์เปลี่ยนรอบ (เซิร์ฟเวอร์ตรวจเวลาเองอีกครั้ง)
// ลองซ้ำได้ทุก 3 วินาที คืนค่า true เมื่อเรียกสำเร็จ
let lastTry = ''
export async function advanceIfDue(session, nowMs) {
  if (!session || session.status !== 'running' || !session.round_started_at) return false
  if (session.current_round < 1 || session.current_round >= 3) return false
  const endsAt = new Date(session.round_started_at).getTime() + session.round_minutes * 60000
  if (nowMs < endsAt) return false
  const key = `${session.id}-${session.current_round}-${Math.floor(nowMs / 3000)}`
  if (key === lastTry) return false
  lastTry = key
  const { error } = await supabase.rpc('auto_advance')
  return !error
}

// ดึงข้อความ error ที่อ่านได้จาก Supabase
export function errMsg(e) {
  if (!e) return ''
  return e.message || e.error_description || String(e)
}

// ไลบรารี Supabase เต็ม (ล็อกอิน realtime ตาราง) สำหรับหน้าครู จอห้องเรียน และจอสถานี
// หน้านักเรียนใช้ตัวเรียกแบบเบาใน src/api.js แทน
import { createClient } from '@supabase/supabase-js'
import { configured } from './api'

export { configured, advanceIfDue, errMsg } from './api'
export const supabase = configured ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY) : null

// สีและไอคอนของแต่ละสถานี (ตรงกับแผนภาพ Station Rotation)
export const THEME = {
  1: { color: '#2f6fdb', soft: '#e3edfc', label: 'Station 1' },
  2: { color: '#d0433f', soft: '#fce6e6', label: 'Station 2' },
  3: { color: '#3b8f3f', soft: '#e2f2e4', label: 'Station 3' },
}

// สีสถานีสำหรับหน้าครูและจอห้องเรียน (ธีม Bee Math)
// แดงและเขียวเข้มกว่า THEME เล็กน้อย เพื่อให้ตัวอักษรสีขาวบนสีนี้อ่านชัด
export const BEE = {
  1: { color: '#2f6fdb', soft: '#eaf1fd', line: '#c9dbf8', short: 'ชั่ง (มันส์) เถอะ' },
  2: { color: '#c73d39', soft: '#fcebea', line: '#f4cfcd', short: 'Bee Math Game' },
  3: { color: '#2f7f35', soft: '#e8f4e9', line: '#c6e3c9', short: 'สมการนี้มีรัก' },
}

// กลุ่ม g ในรอบ r ต้องอยู่สถานีไหน (ตรงกับฟังก์ชัน expected_station ใน SQL)
export const expectedStation = (g, r) => ((g - 1 + r - 1) % 3) + 1

// สถานี s ของกลุ่ม g อยู่ในรอบที่เท่าไร
export const roundFor = (g, s) => ((s - g + 3) % 3) + 1

// ลิงก์ใน QR ที่เปลี่ยนทุกรอบ: สแกนแล้วเข้าสถานีพร้อมรหัสของรอบนั้น ไม่ต้องพิมพ์ (ใช้ใน DisplayPage และ ScreenPage)
export const checkinUrl = (stationId, code) =>
  `${window.location.href.split('#')[0]}#/station/${stationId}${code ? `?c=${encodeURIComponent(code)}` : ''}`

export const ALERT_AFTER_MIN = 3 // แจ้งเตือนเมื่อยังไม่เช็คอินหลังเริ่มรอบกี่นาที

// นับถอยหลังถึง 00:00 แล้วหยุด (ไม่นับเวลาเกิน)
export function fmtClock(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(t / 60), s = t % 60
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
}

export function fmtTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
}

// Station 2: บทเรียนในเกม Bee Math (ชื่อตรงกับในเกม) · id ต้องตรงกับ allowed ใน supabase/migrate_game_station.sql
export const GAME_URL = 'https://juckanapong.github.io/Bee-math/'
export const GAME_LESSONS = [
  { unit: 'เริ่มต้น', items: [['placement', 'ทดสอบวัดระดับ (10 ข้อ)']] },
  { unit: 'บทที่ 1 รู้จักสมการตัวแปรเดียว', items: [['u1l1', 'สมการคืออะไร?'], ['u1l2', 'คำตอบของสมการ'], ['u1l3', 'สมการเหมือนตาชั่ง'], ['u1-test', 'ด่านทดสอบบทที่ 1']] },
  { unit: 'บทที่ 2 การแก้สมการแบบพื้นฐาน', items: [['u2l1', 'บวกและลบ'], ['u2l2', 'คูณและหาร'], ['u2l3', 'สมการสองขั้นตอน'], ['u2-test', 'ด่านทดสอบบทที่ 2']] },
  { unit: 'บทที่ 3 บาร์โมเดลช่วยแก้สมการ', items: [['u3l1', 'อ่านบาร์โมเดล'], ['u3l2', 'สร้างบาร์โมเดล'], ['u3l3', 'แก้สมการด้วยบาร์โมเดล'], ['u3-test', 'ด่านทดสอบบทที่ 3']] },
  { unit: 'บทที่ 4 ขึ้นไป', items: [['u4plus', 'เล่นบทที่ 4 ขึ้นไปแล้ว']] },
]
export const GAME_LESSON_NAME = Object.fromEntries(GAME_LESSONS.flatMap((g) => g.items))
export const UNSURE = [
  ['addsub', 'บวก/ลบ'], ['muldiv', 'คูณ/หาร'], ['twostep', 'สองขั้นตอน'], ['bar', 'บาร์โมเดล'], ['none', 'มั่นใจทุกเรื่อง'],
]
export const UNSURE_NAME = Object.fromEntries(UNSURE)

// Station 3 (Bee Book): ขั้นของบาร์โมเดลที่นักเรียนยังไม่มั่นใจ (ข้อ 5 ของ Exit Ticket)
export const BAR_UNSURE = [
  ['draw', 'วาดบาร์จากโจทย์'], ['cut', 'ตัดส่วนที่เท่ากัน'], ['split', 'แบ่งส่วนเท่ากัน'],
  ['write', 'เขียนสมการจากโจทย์'], ['none', 'มั่นใจทุกขั้น'],
]
export const BAR_UNSURE_NAME = Object.fromEntries(BAR_UNSURE)

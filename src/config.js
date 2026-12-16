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

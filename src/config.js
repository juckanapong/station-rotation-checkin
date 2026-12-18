// สีและไอคอนของแต่ละสถานี (ตรงกับแผนภาพ Station Rotation)
export const THEME = {
  1: { color: '#2f5bb7', soft: '#e9effb', label: 'Station 1' },
  2: { color: '#c22f45', soft: '#fcecee', label: 'Station 2' },
  3: { color: '#3a7535', soft: '#eaf3e6', label: 'Station 3' },
}

// สีสถานีสำหรับหน้าครูและจอห้องเรียน (ธีม Bee Math)
// สีสถานีปรับให้เข้ากับโทนน้ำผึ้ง (น้ำเงินคราม แดงทับทิม เขียวใบไม้) ตัวอักษรขาวบนสีนี้ผ่าน 4.5:1 · แต่ละสถานีมีไอคอนของตัวเอง ไม่พึ่งสีอย่างเดียว
// รูปแบบสถานีจากฐานข้อมูล (stations.mode): Online แสดงเป็นภาษาไทย · Face-to-Face คงคำเดิมตามที่ครูใช้ในแผนการสอน
export const MODE_TH = { 'Face-to-Face': 'Face-to-Face', Online: 'ออนไลน์' }
export const modeTh = (m) => MODE_TH[m] || m

export const BEE = {
  1: { color: '#2f5bb7', soft: '#e9effb', line: '#c9d6f2', short: 'ชั่ง (มันส์) เถอะ', icon: 'scale' },
  2: { color: '#c22f45', soft: '#fcecee', line: '#f3c9cf', short: 'Bee Math Game', icon: 'game' },
  3: { color: '#3a7535', soft: '#eaf3e6', line: '#c8e0c2', short: 'สมการนี้มีรัก', icon: 'book' },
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

// Station 3 (นิทานบาร์โมเดล): ขั้นที่นักเรียนยังไม่มั่นใจ ตามสี่ขั้นตอนของคุณปู่ในนิทาน (ข้อ 5 ของ Exit Ticket)
// id ต้องตรงกับ supabase/migrate_exit_story.sql
export const BAR_UNSURE = [
  ['read', 'อ่านเรื่องให้เข้าใจ'], ['plan', 'วาดแท่งจากเรื่อง'], ['solve', 'เขียนสมการและแก้สมการ'],
  ['check', 'แทนค่าตรวจคำตอบ'], ['none', 'มั่นใจทุกขั้น'],
]
// ตัวเลือกชุดเดิม (ก่อนใช้นิทาน) ยังต้องแสดงชื่อได้ในคาบเก่า
const BAR_UNSURE_OLD = [['draw', 'วาดบาร์จากโจทย์'], ['cut', 'ตัดส่วนที่เท่ากัน'], ['split', 'แบ่งส่วนเท่ากัน'], ['write', 'เขียนสมการจากโจทย์']]
export const BAR_UNSURE_ALL = [...BAR_UNSURE.slice(0, -1), ...BAR_UNSURE_OLD, BAR_UNSURE[BAR_UNSURE.length - 1]]
export const BAR_UNSURE_NAME = Object.fromEntries(BAR_UNSURE_ALL)

// ชื่อเรื่องของแต่ละข้อใน Exit Ticket (ข้อเดียวกันมีหลายแบบในคลัง หน้าครูจึงสรุปตามข้อ ไม่ใช่ตามโจทย์)
export const ET_TOPIC = {
  1: 'อ่านแท่งแล้วเขียนสมการ', 2: 'ต่อกันหรือเทียบกัน', 3: 'หาจำนวนเดิม',
  '4ก': 'เขียนสมการจากเรื่อง', '4ข': 'แก้สมการและตรวจคำตอบ',
}
// รวมคำถามที่เป็นข้อเดียวกัน (label เดียวกัน) ไว้ด้วยกัน คงลำดับตาม position
export function etSlots(questions = []) {
  const m = new Map()
  for (const q of questions) {
    const label = q.label ?? String(q.position)
    if (!m.has(label)) m.set(label, { label, topic: ET_TOPIC[label] || q.question, hint: q.hint, qs: [] })
    m.get(label).qs.push(q)
  }
  return [...m.values()]
}

// Station 1 (ตาชั่ง PhET): เรื่องที่ยังไม่มั่นใจ · id ต้องตรงกับ supabase/migrate_station1.sql
export const BAL_UNSURE = [
  ['write', 'เขียนสมการจากตาชั่ง'], ['same', 'ทำเหมือนกันทั้งสองข้าง'], ['order', 'ลำดับขั้นตอน'],
  ['check', 'แทนค่าตรวจคำตอบ'], ['bar', 'ตาชั่งกับบาร์โมเดล'], ['none', 'มั่นใจทุกเรื่อง'],
]
export const BAL_UNSURE_NAME = Object.fromEntries(BAL_UNSURE)
// Station 1 เช็กความเข้าใจ (supabase/migrate_balance_check.sql): ชื่อเรื่องของแต่ละข้อ
export const BAL_TOPIC = { 1: 'อ่านตาชั่งแล้วเขียนสมการ', 2: 'ทำเหมือนกันทั้งสองข้าง', 3: 'แก้สมการทีละขั้น', 4: 'ตาชั่งกับบาร์โมเดล' }

// คำถามชวนคิดที่โต๊ะ Station 1 เรียงตามเรื่องที่กลุ่มบอกว่ายังไม่มั่นใจ (ใช้ในแท็บ "โต๊ะ S1" ของครู)
// โต๊ะ S1: ข้อที่กลุ่มพลาด → สาธิตอะไรใน PhET ซ้ำ
export const BAL_DEMO = {
  1: 'จอ Variables วางกล่อง x กับลูกตุ้มทีละข้าง ให้กลุ่มพูดสมการตามทีละข้าง',
  2: 'จอ Operations ลบลูกตุ้มข้างเดียวให้เห็นตาชั่งเอียง แล้วทำซ้ำอีกข้างให้กลับมาสมดุล',
  3: 'จอ Solve It! ให้กลุ่มทายขั้นถัดไปก่อนกด: เอาตัวเลขที่บวกหรือลบออกก่อน แล้วค่อยแบ่ง',
  4: 'วาดบาร์โมเดลข้างตาชั่งบนกระดาน: แท่งบนคือจานซ้าย แท่งล่างคือจานขวา ยาวเท่ากันเพราะสมดุล',
}
export const BAL_PROMPTS = {
  write: ['ชี้ที่ตาชั่ง: ข้างซ้ายมีกล่อง x กี่กล่อง ลูกตุ้มกี่ลูก ข้างขวามีอะไรบ้าง', 'เขียนทีละข้างของตาชั่ง แล้วค่อยใส่เครื่องหมาย = ตรงกลาง'],
  same: ['ถ้าเอาลูกตุ้มออก 3 ลูกจากข้างซ้ายข้างเดียว ตาชั่งจะเอียงไปทางไหน', 'ต้องทำอะไรกับข้างขวา ตาชั่งจึงกลับมาสมดุล'],
  order: ['จะเอาลูกตุ้มออกก่อน หรือแบ่งกล่อง x ก่อน ลองทั้งสองแบบใน PhET', 'แบบไหนทำให้ตัวเลขง่ายกว่า เพราะอะไร'],
  check: ['ใส่ค่า x ที่ได้ลงในกล่องทุกกล่อง แล้วนับน้ำหนักทั้งสองข้าง', 'ถ้าสองข้างไม่เท่ากัน ค่า x ควรมากขึ้นหรือน้อยลง'],
  bar: ['ตาชั่งสมดุลแปลว่าแท่งบนกับแท่งล่างต้องเป็นอย่างไร', 'กล่อง x 2 กล่องกับลูกตุ้ม 4 วาดเป็นแท่งบนได้กี่ท่อน'],
}

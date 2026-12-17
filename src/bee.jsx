// กราฟิกธีม Bee Math ที่ใช้ร่วมกันระหว่างหน้าครูและจอห้องเรียน
import { useState, useEffect, useCallback, useRef } from 'react'
import QRCode from 'qrcode'
import { BEE, expectedStation, checkinUrl } from './config'

export function BeeLogo({ size = 34 }) {
  return (
    <svg width={size} height={size * 38 / 34} viewBox="0 0 34 38" aria-hidden="true">
      <polygon points="17,1 33,10 33,28 17,37 1,28 1,10" fill="#f5b70a" />
      <ellipse cx="17" cy="21" rx="7" ry="8.5" fill="#2a2112" />
      <path d="M10.5 18h13M10 23h14" stroke="#f5b70a" strokeWidth="2.4" />
      <ellipse cx="11" cy="11.5" rx="5" ry="3.4" fill="#fff" opacity=".9" />
      <ellipse cx="23" cy="11.5" rx="5" ry="3.4" fill="#fff" opacity=".9" />
    </svg>
  )
}

// ผึ้งประจำห้อง บอกสถานะแทนข้อความยาว: wait = รอครู · happy = ผ่าน/รวงเต็ม · confused = ยังไม่ถูก ลองใหม่
const MOODS = {
  wait: { eyes: 'M46 62h4M70 62h4', mouth: 'M52 76h16' },
  happy: { eyes: 'M41 64q6-7 12 0M67 64q6-7 12 0', mouth: 'M48 73q12 12 24 0' },
  confused: { eyes: 'M46 58v6M74 60v4', mouth: 'M50 77q5-5 10 0q5 5 10 0' },
}
export function Bee({ mood = 'wait', size = 96, className = '' }) {
  const m = MOODS[mood] || MOODS.wait
  return (
    <svg className={'bee-mascot ' + mood + ' ' + className} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <g className="bee-wings">
        <ellipse cx="40" cy="32" rx="20" ry="14" fill="#fff" stroke="#2a2112" strokeWidth="4" />
        <ellipse cx="80" cy="32" rx="20" ry="14" fill="#fff" stroke="#2a2112" strokeWidth="4" />
      </g>
      <ellipse cx="60" cy="70" rx="36" ry="34" fill="#f5b70a" stroke="#2a2112" strokeWidth="4" />
      <path d="M31 86h58M37 97h46" stroke="#2a2112" strokeWidth="7" />
      <path d={m.eyes} fill="none" stroke="#2a2112" strokeWidth="5" strokeLinecap="round" />
      <path d={m.mouth} fill="none" stroke="#2a2112" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

// ไอคอนสถานี (เส้น 24×24): S1 ตาชั่ง · S2 จอยเกม · S3 หนังสือ Bee Book
const ICONS = {
  scale: 'M12 3v18M5 21h14M4 7h16M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z',
  game: 'M7 7h10a5 5 0 0 1 0 11H7A5 5 0 0 1 7 7zM7 11v3M5.5 12.5h3M16 12h.01M18 14h.01',
  book: 'M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2zM20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z',
}
export function StationIcon({ id, size = 20, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[BEE[id]?.icon]} /></svg>
  )
}

// หกเหลี่ยม: kind = 'pass' (ทึบ) | 'prog' (เส้นรอบ) | 'late' (เส้นประดำ) | 'none' (จาง)
export function Hex({ color, kind = 'pass', size = 16, title }) {
  const fill = kind === 'pass' ? color : kind === 'none' ? '#f3e6bf' : '#fff'
  const stroke = kind === 'late' ? '#2a2112' : kind === 'none' ? '#e8d7a6' : color
  return (
    <svg width={size} height={size * 18 / 16} viewBox="0 0 16 18" role={title ? 'img' : undefined}
      aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <polygon points="8,1.5 14.5,5 14.5,13 8,16.5 1.5,13 1.5,5" fill={fill} stroke={stroke}
        strokeWidth="1.6" strokeDasharray={kind === 'late' ? '2.5 2' : undefined} />
    </svg>
  )
}

// หกเหลี่ยมประจำสถานี · ใส่ id เพื่อวาดไอคอนของสถานีไว้ข้างใน (สีขาวบนสีสถานี หรือสีสถานีเมื่อ color เป็นสีขาว)
export function StationHex({ color, size = 26, id }) {
  const light = /^#fff(fff)?$/i.test(color)
  return (
    <svg width={size} height={size * 30 / 26} viewBox="0 0 26 30" aria-hidden="true">
      <polygon points="13,1 25,8 25,22 13,29 1,22 1,8" fill={color} />
      {id && size >= 18 && (
        <path d={ICONS[BEE[id]?.icon]} transform="translate(5.8 7.8) scale(.6)" fill="none"
          stroke={light ? BEE[id].color : '#fff'} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

// แถบ 3 ขีดบอกความคืบหน้าของรอบ
export function RoundMarks({ round, pct, className = 'b-marks' }) {
  return (
    <span className={className} aria-hidden="true">
      {[1, 2, 3].map((r) => (
        <i key={r}><u style={{ transform: `scaleX(${r < round ? 1 : r === round ? pct / 100 : 0})` }} /></i>
      ))}
    </span>
  )
}

// เครื่องหมายถูก (แทนอีโมจิ ✓) ใช้สีตามตัวอักษร
export function Check({ size = 14, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ตัวเลขนาฬิกา: Mitr ไม่มีตัวเลขกว้างเท่ากัน จึงจัดให้แต่ละหลักกว้างเท่ากันเอง ตัวจับเวลาจะไม่ขยับไปมา
export function Digits({ text }) {
  return (
    <span className="digits">
      <span className="sr">{text}</span>
      {[...String(text)].map((ch, i) => (
        <span key={i} aria-hidden="true" className={/\d/.test(ch) ? 'dg' : 'dg-sep'}>{ch}</span>
      ))}
    </span>
  )
}

// โครงร่างระหว่างโหลด: กันหน้ากระโดด และบอกโปรแกรมอ่านหน้าจอว่ากำลังโหลด
export function Skeleton({ rows = [70, 100, 85], label = 'กำลังโหลด', className = '' }) {
  return (
    <div className={'skel ' + className} role="status" aria-busy="true">
      <span className="sr">{label}…</span>
      {rows.map((w, i) => <i key={i} aria-hidden="true" style={{ '--w': w + '%' }} />)}
    </div>
  )
}

// ข้อความยืนยันสั้น ๆ ที่หายไปเองใน 3.5 วินาที
export function useToast() {
  const [toast, setToast] = useState(null)
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(id)
  }, [toast])
  const show = useCallback((text, kind = 'ok') => setToast({ text, kind, id: Date.now() }), [])
  const node = (
    <div className="toast-slot" role="status" aria-live="polite">
      {toast && <div key={toast.id} className={'toast ' + toast.kind}><Check size={16} />{toast.text}</div>}
    </div>
  )
  return [show, node]
}

// ตารางหมุนสถานี: กลุ่มไหนอยู่สถานีไหนในแต่ละรอบ (สูตรเดียวกับที่ระบบใช้)
export function RotationMap({ caption = 'รอบละ 15 นาที ระบบเปลี่ยนรอบและรหัสให้เอง' }) {
  return (
    <figure className="h-rot" aria-label="ลำดับการหมุนสถานีของแต่ละกลุ่ม">
      <table>
        <thead><tr><th scope="col"><span className="sr">กลุ่ม</span></th>{[1, 2, 3].map((r) => <th key={r} scope="col">รอบ {r}</th>)}</tr></thead>
        <tbody>
          {[1, 2, 3].map((g) => (
            <tr key={g}>
              <th scope="row">กลุ่ม {g}</th>
              {[1, 2, 3].map((r) => {
                const st = expectedStation(g, r)
                return <td key={r}><span className="h-rot-cell" style={{ '--c': BEE[st].color }}>S{st}</span></td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}

// หน้าต่างซ้อน: กด Esc เพื่อปิด, ย้ายโฟกัสเข้าไปตอนเปิด และคืนโฟกัสเดิมตอนปิด
export function useDialog(onClose) {
  const ref = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const prev = document.activeElement
    ref.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.() }
  }, [])
  return ref
}

// QR เช็คอินของรอบนี้ (มีรหัสอยู่ในลิงก์) · เปลี่ยนเองเมื่อรหัสเปลี่ยน · สีเข้มบนพื้นขาวให้กล้องอ่านง่าย
export function CodeQr({ stationId, code, className = '' }) {
  const [src, setSrc] = useState(null)
  useEffect(() => {
    if (!code) { setSrc(null); return }
    let live = true
    QRCode.toDataURL(checkinUrl(stationId, code), { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2a2112', light: '#ffffff' } })
      .then((u) => { if (live) setSrc(u) })
    return () => { live = false }
  }, [stationId, code])
  if (!code) return null
  return (
    <span className={'code-qr ' + className}>
      {src ? <img src={src} alt={`QR เช็คอิน Station ${stationId} รอบนี้`} /> : <i aria-hidden="true" />}
    </span>
  )
}

// รวงผึ้งของกลุ่ม: แถวละ 1 สถานี (เรียงตามลำดับที่กลุ่มหมุน) ช่องละ 1 คน · ผ่านสถานีแล้ว = เติมน้ำผึ้ง
// members: [{ id, number, name, passed: [station_id] }] · fresh: Set ของ `${student_id}-${station_id}` ที่เพิ่งเติม (เล่นอนิเมชัน)
export const hiveCount = (members) => ({
  got: members.reduce((n, m) => n + (m.passed?.length || 0), 0),
  total: members.length * 3,
})
export function Hive({ members, group, meId, fresh, className = '' }) {
  const order = [1, 2, 3].map((r) => expectedStation(group, r))
  const { got, total } = hiveCount(members)
  return (
    <div className={'hive ' + className} role="img" aria-label={`รวงของกลุ่ม ${group} เติมแล้ว ${got} จาก ${total} ช่อง`}
      style={{ '--n': members.length }}>
      {order.map((st, i) => (
        <div key={st} className={'hive-row' + (i === 1 ? ' off' : '')} style={{ '--c': BEE[st].color }}>
          <span className="hive-lbl">S{st}</span>
          {members.map((m) => {
            const on = m.passed?.includes(st)
            const cls = 'hive-cell' + (on ? ' on' : '') + (m.id === meId ? ' me' : '') + (fresh?.has(`${m.id}-${st}`) ? ' fresh' : '')
            return <span key={m.id} className={cls}>{m.number}</span>
          })}
        </div>
      ))}
    </div>
  )
}

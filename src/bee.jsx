// กราฟิกธีม Bee Math ที่ใช้ร่วมกันระหว่างหน้าครูและจอห้องเรียน
import { useState, useEffect, useCallback, useRef, useId } from 'react'
import { BEE, expectedStation, checkinUrl } from './config'

// โลโก้: น้องผึ้งตัวเดียวกับในเกม Bee Math อยู่ในหกเหลี่ยมน้ำผึ้ง ปีกกระพือเบา ๆ
export function BeeLogo({ size = 34 }) {
  return (
    <svg className="bee-logo" width={size} height={size * 38 / 34} viewBox="0 0 34 38" aria-hidden="true">
      <polygon points="17,1 33,10 33,28 17,37 1,28 1,10" fill="#f5b70a" />
      <g transform="translate(5.5 7.5) scale(.19)">
        <g className="bee-wings">
          <ellipse cx="42" cy="34" rx="16" ry="22" transform="rotate(-30 42 34)" fill="#DDF1FF" stroke="#2A1F14" strokeWidth="7" />
          <ellipse cx="78" cy="34" rx="16" ry="22" transform="rotate(30 78 34)" fill="#DDF1FF" stroke="#2A1F14" strokeWidth="7" />
        </g>
        <ellipse cx="60" cy="72" rx="36" ry="32" fill="#FFC21A" stroke="#2A1F14" strokeWidth="7" />
        <circle cx="48" cy="66" r="6" fill="#2A1F14" /><circle cx="72" cy="66" r="6" fill="#2A1F14" />
        <path d="M50 82 Q60 90 70 82" stroke="#2A1F14" strokeWidth="6" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

// น้องผึ้ง (หน้าตาเดียวกับในเกม Bee Math js/app.js bee()) บอกสถานะแทนข้อความยาว
//   wait = รอครู (ลอยไปมา) · happy = ผ่าน/รวงเต็ม (ชูแขน กระโดด มีน้ำผึ้งเด้ง) · confused = ยังไม่ถูก (ส่ายหัว คอตก) · wow = ตื่นเต้น
// ลูกเล่น: กระพริบตา ตามองตามนิ้ว/เมาส์ แตะแล้วหมุนตัว มีหัวใจลอย และพูดประโยคสั้น ๆ · outfit: cap (หมวกรับปริญญา) | bow | flower
// ลดการเคลื่อนไหว (prefers-reduced-motion) แล้วหยุดทุกอย่าง
const SAY = {
  wait: ['รอแป๊บนะ ครูกำลังจะเริ่ม', 'บินรอเพื่อน ๆ อยู่', 'พร้อมลุยสมการยัง?'],
  happy: ['เก่งมาก!', 'เยี่ยมไปเลย!', 'หวานเหมือนน้ำผึ้ง!', 'สุดยอด!'],
  confused: ['ไม่เป็นไร ลองอีกที', 'ค่อย ๆ คิดนะ', 'ผิดได้ เรียนรู้ได้'],
  wow: ['ว้าว!', 'ไปกันเลย!'],
}
const OUTFITS = {
  cap: <><path d="M28 36 L60 22 L92 36 L60 50 Z" fill="#2A1F14" /><path d="M44 43 v9 q16 8 32 0 v-9" fill="#2A1F14" /><path d="M88 38 v14" stroke="#FFC21A" strokeWidth="3" strokeLinecap="round" /><circle cx="88" cy="54" r="3.5" fill="#FFC21A" /></>,
  bow: <><path d="M70 40 L82 47 L70 54 Z M94 40 L82 47 L94 54 Z" fill="#F0484E" stroke="#2A1F14" strokeWidth="2.5" strokeLinejoin="round" /><circle cx="82" cy="47" r="4" fill="#F0484E" stroke="#2A1F14" strokeWidth="2.5" /></>,
  flower: <g stroke="#2A1F14" strokeWidth="2"><circle cx="84" cy="36" r="6" fill="#FF8FA3" /><circle cx="94" cy="42" r="6" fill="#FF8FA3" /><circle cx="90" cy="53" r="6" fill="#FF8FA3" /><circle cx="78" cy="53" r="6" fill="#FF8FA3" /><circle cx="74" cy="42" r="6" fill="#FF8FA3" /><circle cx="84" cy="45" r="5" fill="#FFC21A" /></g>,
}
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const pick = (a) => a[Math.floor(Math.random() * a.length)]

export function Bee({ mood = 'wait', size = 96, className = '', outfit, quiet = false }) {
  const uid = useId().replace(/:/g, '')
  const ref = useRef(null)
  const [look, setLook] = useState({ x: 0, y: 0 })
  const [tap, setTap] = useState(0)
  const [line, setLine] = useState('')
  const cheer = mood === 'happy'

  // ตามองตามนิ้ว/เมาส์ (เฉพาะตัวใหญ่ และไม่ได้ลดการเคลื่อนไหว)
  useEffect(() => {
    if (size < 56 || reduceMotion()) return
    let raf = 0
    const onMove = (e) => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const r = ref.current?.getBoundingClientRect()
        if (!r) return
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height * 0.55)
        const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260)
        setLook({ x: (dx / d) * 2.4 * k, y: (dy / d) * 2.2 * k })
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf) }
  }, [size])

  useEffect(() => {
    if (!line) return
    const t = setTimeout(() => setLine(''), 2200)
    return () => clearTimeout(t)
  }, [line, tap])

  const poke = () => {
    setTap((n) => n + 1)
    if (!quiet) setLine(pick(SAY[mood] || SAY.wait))
  }
  const wa = cheer ? 45 : 30, wx = cheer ? 36 : 40, wy = cheer ? 30 : 32
  const dy = mood === 'confused' ? 1 : 0
  const eye = (cx) => (
    <>
      <ellipse cx={cx} cy="64" rx="7" ry="8" fill="#fff" stroke="#2A1F14" strokeWidth="2.5" />
      <g className="bee-pupil" style={{ transform: `translate(${look.x}px, ${look.y}px)` }}>
        <circle cx={cx + 1.5} cy={65.5 + dy} r="3.6" fill="#2A1F14" />
        <circle cx={cx + 3} cy={63.5 + dy} r="1.2" fill="#fff" />
      </g>
    </>
  )
  const mouth = {
    happy: <><path d="M49 72 Q60 88 71 72 Z" fill="#2A1F14" /><path d="M54 80 Q60 84 66 80" stroke="#FF8FA3" strokeWidth="3" fill="none" strokeLinecap="round" /></>,
    confused: <path d="M52 82 Q60 76 68 82" stroke="#2A1F14" strokeWidth="3.5" fill="none" strokeLinecap="round" />,
    wow: <ellipse cx="60" cy="80" rx="4.5" ry="5.5" fill="#2A1F14" />,
    wait: <path d="M52 77 Q60 85 68 77" stroke="#2A1F14" strokeWidth="3.5" fill="none" strokeLinecap="round" />,
  }[mood] || null

  return (
    <span ref={ref} className={'bee-wrap ' + className} style={{ width: size, height: size, '--bs': `${size}px` }}
      role="button" tabIndex={0} aria-label="น้องผึ้ง แตะเพื่อทักทาย"
      onClick={poke} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poke() } }}>
      {cheer && <span className="bee-sparks" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ '--a': `${i * 60 + 15}deg` }} />)}</span>}
      <svg key={tap} className={'bee-mascot ' + mood + (tap ? ' poked' : '')} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
        <defs><clipPath id={'bc' + uid}><ellipse cx="60" cy="74" rx="36" ry="32" /></clipPath></defs>
        <g className="bee-wings">
          <ellipse cx={wx} cy={wy} rx="15" ry="22" transform={`rotate(-${wa} ${wx} ${wy})`} fill="#DDF1FF" stroke="#2A1F14" strokeWidth="3.5" />
          <ellipse cx={120 - wx} cy={wy} rx="15" ry="22" transform={`rotate(${wa} ${120 - wx} ${wy})`} fill="#DDF1FF" stroke="#2A1F14" strokeWidth="3.5" />
        </g>
        <g className="bee-antennae">
          <path d="M50 46 Q44 30 36 24" stroke="#2A1F14" strokeWidth="3.5" fill="none" strokeLinecap="round" /><circle cx="36" cy="24" r="5" fill="#2A1F14" />
          <path d="M70 46 Q76 30 84 24" stroke="#2A1F14" strokeWidth="3.5" fill="none" strokeLinecap="round" /><circle cx="84" cy="24" r="5" fill="#2A1F14" />
        </g>
        {cheer && (
          <g className="bee-arms">
            <path className="arm-l" d="M26 70 Q12 58 14 44" stroke="#2A1F14" strokeWidth="5" fill="none" strokeLinecap="round" />
            <path className="arm-r" d="M94 70 Q108 58 106 44" stroke="#2A1F14" strokeWidth="5" fill="none" strokeLinecap="round" />
          </g>
        )}
        <ellipse cx="60" cy="74" rx="36" ry="32" fill="#FFC21A" />
        <g clipPath={`url(#bc${uid})`} fill="#2A1F14"><rect x="20" y="88" width="80" height="8" /><rect x="20" y="101" width="80" height="8" /></g>
        <ellipse cx="60" cy="74" rx="36" ry="32" fill="none" stroke="#2A1F14" strokeWidth="3.5" />
        {cheer
          ? <path d="M41 63 Q48 56 55 63M65 63 Q72 56 79 63" stroke="#2A1F14" strokeWidth="3.5" fill="none" strokeLinecap="round" />
          : <g className="bee-eyes">{eye(48)}{eye(72)}</g>}
        <ellipse className="bee-blush" cx="38" cy="75" rx="5" ry="3.5" fill="#FF8FA3" opacity=".75" />
        <ellipse className="bee-blush" cx="82" cy="75" rx="5" ry="3.5" fill="#FF8FA3" opacity=".75" />
        {mouth}
        {outfit && OUTFITS[outfit]}
      </svg>
      {tap > 0 && <span key={'h' + tap} className="bee-hearts" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} style={{ '--x': `${(i - 1) * 22}px`, '--d': `${i * 90}ms` }} />)}</span>}
      {line && <span key={'s' + tap} className="bee-say" role="status">{line}</span>}
    </span>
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
// ลายเซ็นการเคลื่อนไหวของแต่ละสถานี: แยกไอคอนเป็นชิ้นให้ขยับได้
// S1 ตาชั่งเอียงไปมาแล้วสมดุล · S2 จอยเกมส่ายพร้อมปุ่มกระพริบไล่กัน · S3 หนังสือกางออกแล้วพลิกหน้า
const SIG = {
  scale: ['M12 3v18M5 21h14', 'M4 7h16', 'M7 7l-3 7a3 3 0 0 0 6 0z', 'M17 7l-3 7a3 3 0 0 0 6 0z'],
  game: ['M7 7h10a5 5 0 0 1 0 11H7A5 5 0 0 1 7 7z', 'M7 11v3M5.5 12.5h3', 'M16 12h.01', 'M18 14h.01'],
  book: ['M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2z', 'M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z', 'M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z'],
}
// play = เล่นลายเซ็นครั้งเดียวตอนแสดงขึ้นมา (delay เป็นมิลลิวินาที)
export function StationHex({ color, size = 26, id, play = false, delay = 0 }) {
  const light = /^#fff(fff)?$/i.test(color)
  const icon = BEE[id]?.icon
  const stroke = { fill: 'none', stroke: light ? BEE[id]?.color : '#fff', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' }
  return (
    <svg width={size} height={size * 30 / 26} viewBox="0 0 26 30" aria-hidden="true">
      <polygon points="13,1 25,8 25,22 13,29 1,22 1,8" fill={color} />
      {id && size >= 18 && (play && SIG[icon] ? (
        <g transform="translate(5.8 7.8) scale(.6)" {...stroke}>
          <g className={'sig sig-' + icon} style={{ '--sd': `${delay}ms` }}>
            {SIG[icon].map((d, i) => <path key={i} d={d} className={'p' + i} />)}
          </g>
        </g>
      ) : (
        <path d={ICONS[icon]} transform="translate(5.8 7.8) scale(.6)" {...stroke} />
      ))}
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

// ตัวเลขที่ไล่นับไปหาค่าใหม่เมื่อข้อมูลเปลี่ยน (ครั้งแรกแสดงค่าเลย) · เพิ่มขึ้น → เด้งเป็นสีน้ำผึ้งครู่หนึ่ง
export function CountUp({ value }) {
  const [shown, setShown] = useState(value)
  const [up, setUp] = useState(0)
  const cur = useRef(value)
  useEffect(() => {
    const from = cur.current
    if (typeof value !== 'number' || typeof from !== 'number' || from === value) { cur.current = value; setShown(value); return }
    if (value > from) setUp((n) => n + 1)
    if (reduceMotion()) { cur.current = value; setShown(value); return }
    const t0 = performance.now(), dur = Math.min(900, 300 + Math.abs(value - from) * 70)
    let raf = 0
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur)
      const v = Math.round(from + (value - from) * (1 - (1 - k) ** 3))
      cur.current = v; setShown(v)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf) // ค่าเปลี่ยนอีกระหว่างนับ: นับต่อจากตัวเลขที่แสดงอยู่
  }, [value])
  return <span className={'count' + (up ? ' up' : '')} key={up}>{shown}</span>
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
    // โหลดตัวสร้าง QR เฉพาะจอที่แสดง QR (หน้านักเรียนไม่ต้องโหลด)
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(checkinUrl(stationId, code), { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2a2112', light: '#ffffff' } }))
      .then((u) => { if (live) setSrc(u) })
      .catch(() => {})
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
          {members.map((m, j) => {
            const on = m.passed?.includes(st)
            const cls = 'hive-cell' + (on ? ' on' : '') + (m.id === meId ? ' me' : '') + (fresh?.has(`${m.id}-${st}`) ? ' fresh' : '')
            return <span key={m.id} className={cls} data-k={`${m.id}-${st}`} style={{ '--k': i * members.length + j }}>{m.number}</span>
          })}
        </div>
      ))}
    </div>
  )
}

// กราฟิกธีม Bee Math ที่ใช้ร่วมกันระหว่างหน้าครูและจอห้องเรียน

export function BeeLogo({ size = 34 }) {
  return (
    <svg width={size} height={size * 38 / 34} viewBox="0 0 34 38" aria-hidden="true">
      <polygon points="17,1 33,10 33,28 17,37 1,28 1,10" fill="#f7b500" />
      <ellipse cx="17" cy="21" rx="7" ry="8.5" fill="#1e1a12" />
      <path d="M10.5 18h13M10 23h14" stroke="#f7b500" strokeWidth="2.4" />
      <ellipse cx="11" cy="11.5" rx="5" ry="3.4" fill="#fff" opacity=".9" />
      <ellipse cx="23" cy="11.5" rx="5" ry="3.4" fill="#fff" opacity=".9" />
    </svg>
  )
}

// หกเหลี่ยม: kind = 'pass' (ทึบ) | 'prog' (เส้นรอบ) | 'late' (เส้นประดำ) | 'none' (จาง)
export function Hex({ color, kind = 'pass', size = 16, title }) {
  const fill = kind === 'pass' ? color : kind === 'none' ? '#f3ead4' : '#fff'
  const stroke = kind === 'late' ? '#1e1a12' : kind === 'none' ? '#e3d8bd' : color
  return (
    <svg width={size} height={size * 18 / 16} viewBox="0 0 16 18" role={title ? 'img' : undefined}
      aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <polygon points="8,1.5 14.5,5 14.5,13 8,16.5 1.5,13 1.5,5" fill={fill} stroke={stroke}
        strokeWidth="1.6" strokeDasharray={kind === 'late' ? '2.5 2' : undefined} />
    </svg>
  )
}

export function StationHex({ color, size = 26 }) {
  return (
    <svg width={size} height={size * 30 / 26} viewBox="0 0 26 30" aria-hidden="true">
      <polygon points="13,1 25,8 25,22 13,29 1,22 1,8" fill={color} />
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

// ตัวเลขนาฬิกา: Kanit ไม่มีตัวเลขกว้างเท่ากัน จึงจัดให้แต่ละหลักกว้างเท่ากันเอง ตัวจับเวลาจะไม่ขยับไปมา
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

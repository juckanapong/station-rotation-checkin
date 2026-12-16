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

export function Honeycomb({ className }) {
  return (
    <svg className={className} width="220" height="190" viewBox="0 0 220 190" aria-hidden="true">
      <g fill="none" stroke="#f7d873" strokeWidth="1.5">
        <polygon points="50,2 92,26 92,74 50,98 8,74 8,26" />
        <polygon points="134,2 176,26 176,74 134,98 92,74 92,26" />
        <polygon points="92,74 134,98 134,146 92,170 50,146 50,98" />
      </g>
      <polygon points="176,74 218,98 218,146 176,170 134,146 134,98" fill="#fff3cc" />
    </svg>
  )
}

// แถบ 3 ขีดบอกความคืบหน้าของรอบ
export function RoundMarks({ round, pct, className = 'b-marks' }) {
  return (
    <span className={className} aria-hidden="true">
      {[1, 2, 3].map((r) => (
        <i key={r} style={{
          background: r < round ? '#f7b500'
            : r === round ? `linear-gradient(90deg,#f7b500 ${pct}%,#ede3cc ${pct}%)` : undefined,
        }} />
      ))}
    </span>
  )
}

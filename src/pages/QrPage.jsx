import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { THEME } from '../config'

const INFO = {
  1: { name: 'ชั่ง (มันส์) เถอะ Station', mode: 'Face-to-Face' },
  2: { name: 'Bee Math Game Station', mode: 'Online' },
  3: { name: 'สมการนี้มีรัก Station', mode: 'Online' },
}

export default function QrPage() {
  const base = window.location.href.split('#')[0]
  const [imgs, setImgs] = useState({})
  useEffect(() => {
    Promise.all([1, 2, 3].map((i) => QRCode.toDataURL(`${base}#/station/${i}`, { width: 600, margin: 1, color: { dark: THEME[i].color } })))
      .then((r) => setImgs({ 1: r[0], 2: r[1], 3: r[2] }))
  }, [base])
  return (
    <div className="qr-page">
      <div className="no-print wrap">
        <Link to="/teacher">← กลับ Dashboard</Link>
        <button className="btn primary" onClick={() => window.print()}>พิมพ์</button>
        <p className="muted small">พิมพ์แล้วติดไว้ที่แต่ละสถานี (1 หน้า ต่อ 1 สถานี)</p>
      </div>
      {[1, 2, 3].map((i) => (
        <section key={i} className="qr-sheet" style={{ '--c': THEME[i].color, '--soft': THEME[i].soft }}>
          <div className="qr-tag">{THEME[i].label} · {INFO[i].mode}</div>
          <h1>{INFO[i].name}</h1>
          {imgs[i] && <img src={imgs[i]} alt={`QR Code ${THEME[i].label}`} />}
          <p>สแกนเพื่อเช็คอิน แล้วกรอกรหัสสถานีของรอบนี้</p>
          <div className="qr-code-slot">รหัสรอบนี้: <span>_ _ _ _</span></div>
          <small className="muted">{base}#/station/{i}</small>
        </section>
      ))}
    </div>
  )
}

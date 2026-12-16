import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { BEE } from '../config'
import { BeeLogo, StationHex } from '../bee.jsx'

const INFO = {
  1: { name: 'ชั่ง (มันส์) เถอะ Station', mode: 'Face-to-Face' },
  2: { name: 'Bee Math Game Station', mode: 'Online' },
  3: { name: 'สมการนี้มีรัก Station', mode: 'Online' },
}

export default function QrPage() {
  const base = window.location.href.split('#')[0]
  const [imgs, setImgs] = useState({})
  useEffect(() => {
    // QR สีเข้มของสถานี บนพื้นขาว เพื่อให้กล้องมือถือสแกนได้ง่าย
    Promise.all([1, 2, 3].map((i) => QRCode.toDataURL(`${base}#/station/${i}`, { width: 600, margin: 1, color: { dark: BEE[i].color, light: '#ffffff' } })))
      .then((r) => setImgs({ 1: r[0], 2: r[1], 3: r[2] }))
  }, [base])
  return (
    <div className="bee qr-bee">
      <div className="no-print qr-bar">
        <div className="qr-bar-in">
          <Link to="/teacher" className="b-brand" style={{ textDecoration: 'none' }}><BeeLogo /><div><b>Bee Math</b><small>STATION ROTATION</small></div></Link>
          <span className="muted small" style={{ flex: 1 }}>พิมพ์แล้วติดไว้ที่แต่ละสถานี (1 หน้า ต่อ 1 สถานี)</span>
          <Link to="/teacher" className="btn">← กลับ Dashboard</Link>
          <button className="btn primary" onClick={() => window.print()}>พิมพ์</button>
        </div>
      </div>
      {[1, 2, 3].map((i) => (
        <section key={i} className="qr-sheet" style={{ '--c': BEE[i].color, '--soft': BEE[i].soft, '--line-c': BEE[i].line }}>
          <div className="qr-brand"><BeeLogo size={30} /><b className="kanit">Bee Math</b><span className="mono">STATION ROTATION</span></div>
          <div className="qr-tag mono"><StationHex color={BEE[i].color} size={24} />S{i}<span>{INFO[i].mode}</span></div>
          <h1>{INFO[i].name}</h1>
          <div className="qr-img">{imgs[i] && <img src={imgs[i]} alt={`QR Code Station ${i}`} />}</div>
          <p>สแกนเพื่อเช็คอิน แล้วกรอกรหัสสถานีของรอบนี้</p>
          <div className="qr-slots" aria-label="ช่องเขียนรหัสรอบนี้">
            <span className="lbl">รหัสรอบนี้</span>
            <span className="qr-boxes"><i /><i /><i /><i /></span>
          </div>
          <small className="mono">{base}#/station/{i}</small>
        </section>
      ))}
    </div>
  )
}

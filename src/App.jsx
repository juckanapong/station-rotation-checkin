import { HashRouter, Routes, Route, Link } from 'react-router-dom'
import { configured } from './supabase'
import StationPage from './pages/StationPage.jsx'
import TeacherPage from './pages/TeacherPage.jsx'
import QrPage from './pages/QrPage.jsx'
import DisplayPage from './pages/DisplayPage.jsx'
import ScreenPage from './pages/ScreenPage.jsx'
import { BEE, expectedStation } from './config'
import { BeeLogo, StationHex } from './bee.jsx'

const MODE = { 1: 'Face-to-Face', 2: 'Online', 3: 'Online' }

// ตารางหมุนสถานี: กลุ่มไหนอยู่สถานีไหนในแต่ละรอบ (สูตรเดียวกับที่ระบบใช้)
function RotationMap() {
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
      <figcaption>รอบละ 15 นาที ระบบเปลี่ยนรอบและรหัสให้เอง</figcaption>
    </figure>
  )
}

function Home() {
  return (
    <div className="bee">
      <main className="h-wrap">
        <div className="b-brand"><BeeLogo size={44} /><div><b>Bee Math</b><small>Station Rotation</small></div></div>
        <section className="h-hero">
          <div>
            <h1 className="h-title">สมการเชิงเส้น<span className="nowrap">ตัวแปรเดียว</span></h1>
            <p className="h-lead">3 สถานี สถานีละ 15 นาที ทุกกลุ่มหมุนจนครบ นักเรียนเลือกสถานีที่กลุ่มตัวเองอยู่ แล้วกรอกรหัส 4 หลักที่สถานี</p>
          </div>
          <RotationMap />
        </section>

        <h2 className="h-h2">เช็คอินสถานี</h2>
        <div className="h-stations">
          {[1, 2, 3].map((i) => (
            <Link key={i} to={`/station/${i}`} className="h-st" style={{ '--c': BEE[i].color, '--soft': BEE[i].soft, '--line-c': BEE[i].line }}>
              <span className="h-st-top"><StationHex color={BEE[i].color} size={30} /><b className="mono">S{i}</b><span className="mono">{MODE[i]}</span></span>
              <span className="h-st-name">{BEE[i].short}</span>
              <span className="h-st-go">เช็คอิน
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 7h10M8 3l4 4-4 4" /></svg>
              </span>
            </Link>
          ))}
        </div>

        <h2 className="h-h2">สำหรับครู</h2>
        <div className="h-teacher">
          <Link to="/teacher" className="h-t primary">
            <b>Dashboard ครู</b><small>ควบคุมคาบ ดูสถานะนักเรียน</small>
          </Link>
          <Link to="/screen" className="h-t">
            <b>จอห้องเรียน</b><small>เปิดบนโปรเจกเตอร์</small>
          </Link>
          <Link to="/qr" className="h-t">
            <b>พิมพ์ QR Code</b><small>ติดไว้ที่แต่ละสถานี</small>
          </Link>
        </div>
      </main>
    </div>
  )
}

function NotConfigured() {
  return (
    <div className="wrap narrow">
      <h1 className="title">ยังไม่ได้ตั้งค่า Supabase</h1>
      <p>สร้างไฟล์ <code>.env</code> จาก <code>.env.example</code> แล้วใส่ <code>VITE_SUPABASE_URL</code> และ <code>VITE_SUPABASE_ANON_KEY</code></p>
      <p className="muted">ถ้าเป็นเว็บบน GitHub Pages ให้ใส่ค่าทั้งสองเป็น Repository secrets แล้ว deploy ใหม่ (ดู README.md)</p>
    </div>
  )
}

export default function App() {
  if (!configured) return <NotConfigured />
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/station/:id" element={<StationPage />} />
        <Route path="/teacher" element={<TeacherPage />} />
        <Route path="/qr" element={<QrPage />} />
        <Route path="/display/:id" element={<DisplayPage />} />
        <Route path="/screen" element={<ScreenPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
    </HashRouter>
  )
}

import { HashRouter, Routes, Route, Link } from 'react-router-dom'
import { configured } from './supabase'
import StationPage from './pages/StationPage.jsx'
import TeacherPage from './pages/TeacherPage.jsx'
import QrPage from './pages/QrPage.jsx'
import DisplayPage from './pages/DisplayPage.jsx'
import { THEME } from './config'

function Home() {
  return (
    <div className="wrap narrow">
      <h1 className="title">Station Rotation Check-in</h1>
      <p className="muted">สมการเชิงเส้นตัวแปรเดียว · 3 สถานี × 15 นาที</p>
      <div className="stack-list">
        {[1, 2, 3].map((i) => (
          <Link key={i} to={`/station/${i}`} className="home-link" style={{ borderColor: THEME[i].color, color: THEME[i].color }}>
            เช็คอิน {THEME[i].label}
          </Link>
        ))}
        <Link to="/teacher" className="home-link dark">Dashboard ครู</Link>
        <Link to="/qr" className="home-link plain">พิมพ์ QR Code ของสถานี</Link>
      </div>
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
        <Route path="*" element={<Home />} />
      </Routes>
    </HashRouter>
  )
}

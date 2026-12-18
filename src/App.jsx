import { HashRouter, Routes, Route } from 'react-router-dom'
import { configured } from './api'
import { lazy, Suspense } from 'react'
import StationPage from './pages/StationPage.jsx'
// หน้าที่นักเรียนไม่ได้ใช้ โหลดแยกเมื่อเปิดหน้านั้น (มือถือนักเรียนโหลดเฉพาะหน้าสถานี)
const TeacherPage = lazy(() => import('./pages/TeacherPage.jsx'))
const QrPage = lazy(() => import('./pages/QrPage.jsx'))
const DisplayPage = lazy(() => import('./pages/DisplayPage.jsx'))
const ScreenPage = lazy(() => import('./pages/ScreenPage.jsx'))
import Home from './Home.jsx'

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
      <Suspense fallback={<div className="bee" style={{ minHeight: '100svh' }} />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/station/:id" element={<StationPage />} />
        <Route path="/teacher" element={<TeacherPage />} />
        <Route path="/qr" element={<QrPage />} />
        <Route path="/display/:id" element={<DisplayPage />} />
        <Route path="/screen" element={<ScreenPage />} />
        <Route path="*" element={<Home />} />
      </Routes>
      </Suspense>
    </HashRouter>
  )
}

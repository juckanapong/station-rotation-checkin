import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { BEE, MODE_TH, expectedStation, fmtClock } from './config'
import { useNow } from './hooks'
import { BeeLogo, StationHex, RotationMap, Digits } from './bee.jsx'

const MODE = { 1: MODE_TH['Face-to-Face'], 2: MODE_TH.Online, 3: MODE_TH.Online }
const POLL_MS = 30000

// หน้าแรก: บอกสถานะคาบตอนนี้ (รอบไหน เหลือกี่นาที กลุ่มไหนอยู่สถานีไหน) แทนคำอธิบายทั่วไป
// ใช้ student_context แบบไม่ระบุนักเรียน (ฟังก์ชันเบาตัวเดียวกับหน้าสถานี) · เครื่องที่เคยเลือกชื่อไว้จะเห็นว่าตัวเองต้องไปสถานีไหน
export default function Home() {
  const [ctx, setCtx] = useState(null)
  const [skew, setSkew] = useState(0)
  const now = useNow(1000) + skew
  const meId = (() => { try { return JSON.parse(localStorage.getItem('src_student_id')) } catch { return null } })()

  useEffect(() => {
    let alive = true
    const load = () => api.rpc('student_context', { p_student_id: null }).then(({ data }) => {
      if (!alive || !data) return
      setCtx(data)
      if (data.server_now) setSkew(new Date(data.server_now).getTime() - Date.now())
    })
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, POLL_MS)
    return () => { alive = false; clearInterval(t) }
  }, [])

  const s = ctx?.session
  const running = s?.status === 'running' && s.current_round > 0
  const round = running ? s.current_round : 0
  const endsAt = running && s.round_started_at ? new Date(s.round_started_at).getTime() + s.round_minutes * 60000 : null
  const left = endsAt ? Math.max(0, endsAt - now) : null
  const me = running ? ctx.students?.find((x) => x.id === meId) : null
  const myStation = me ? expectedStation(me.group_no, round) : null
  const groupAt = (st) => [1, 2, 3].find((g) => expectedStation(g, round) === st)
  const room = ctx?.classroom?.name

  return (
    <div className="bee">
      <main className="h-wrap">
        <div className="b-brand"><BeeLogo size={44} /><div><b>Bee Math</b><small>Station Rotation</small></div></div>

        <section className={'h-hero' + (running ? ' live' : '')} aria-live="polite">
          {running ? (
            <div className="h-now">
              <p className="h-now-meta">{room ? `${room} · ` : ''}รอบที่ {round} จาก 3</p>
              <h1 className="h-title">
                {me ? <>{me.name} ไปที่ <span style={{ color: BEE[myStation].color }}>S{myStation}</span></>
                  : <>เหลือเวลารอบนี้</>}
              </h1>
              <p className="h-clock mono"><Digits text={left === null ? '--:--' : fmtClock(left)} /></p>
              <p className="h-lead">{me ? `กลุ่ม ${me.group_no} รอบนี้อยู่ ${BEE[myStation].short} แตะการ์ดสถานีด้านล่างเพื่อเข้าสถานี`
                : 'แตะสถานีที่กลุ่มของเธออยู่ตอนนี้ แล้วกรอกรหัส 4 หลักที่สถานี'}</p>
            </div>
          ) : (
            <div>
              <h1 className="h-title"><span className="nowrap">สมการเชิงเส้น</span><span className="nowrap">ตัวแปรเดียว</span></h1>
              <p className="h-lead">{!ctx ? 'กำลังดูว่ามีคาบเรียนอยู่ไหม…'
                : s?.status === 'ended' ? `คาบ${room ? `ของ ${room} ` : ''}จบแล้ว ดูผลของตัวเองได้ที่หน้าสถานี`
                : 'ยังไม่เริ่มคาบ พอครูเริ่ม หน้านี้จะบอกว่าแต่ละกลุ่มอยู่สถานีไหน 3 สถานี สถานีละ 15 นาที ทุกกลุ่มหมุนจนครบ'}</p>
            </div>
          )}
          {!running && <RotationMap />}
        </section>

        <h2 className="h-h2">{running ? 'สถานีตอนนี้' : 'เข้าสถานี'}</h2>
        <div className="h-stations">
          {[1, 2, 3].map((i) => {
            const g = running ? groupAt(i) : null
            const mine = myStation === i
            return (
              <Link key={i} to={`/station/${i}`} className={'h-st' + (mine ? ' mine' : '')}
                style={{ '--c': BEE[i].color, '--soft': BEE[i].soft, '--line-c': BEE[i].line }}
                aria-label={`Station ${i} ${BEE[i].short}${g ? ` ตอนนี้กลุ่ม ${g} อยู่ที่นี่` : ''}`}>
                <span className="h-st-top"><StationHex color={BEE[i].color} size={30} id={i} /><b className="mono">S{i}</b><span>{MODE[i]}</span></span>
                <span className="h-st-name">{BEE[i].short}</span>
                {g && <span className="h-st-now">{mine ? `กลุ่ม ${g} · กลุ่มของเธอ` : `กลุ่ม ${g} อยู่ที่นี่`}</span>}
                <span className="h-st-go">เข้าสถานี</span>
              </Link>
            )
          })}
        </div>

        <nav className="h-teacher" aria-label="สำหรับครู">
          <span>สำหรับครู</span>
          <Link to="/teacher">หน้าครู</Link>
          <Link to="/screen">จอห้องเรียน</Link>
          <Link to="/qr">พิมพ์ QR Code</Link>
        </nav>
      </main>
    </div>
  )
}

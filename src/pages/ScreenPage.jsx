import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, advanceIfDue } from '../supabase'
import { BEE, expectedStation, fmtClock } from '../config'
import { useNow } from '../hooks'
import { BeeLogo, StationHex, RoundMarks, Hex, Digits, CodeQr } from '../bee.jsx'

const clockAt = (ms) => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })

// จอห้องเรียน: เปิดบนโปรเจกเตอร์ แสดงเวลา รหัสทั้ง 3 สถานี และกลุ่มที่อยู่แต่ละสถานี (ต้องล็อกอินครู)
export default function ScreenPage() {
  const [authed, setAuthed] = useState(null)
  const [d, setD] = useState(null)
  const now = useNow()

  const load = useCallback(async () => {
    const { data: ses } = await supabase.from('class_sessions').select('*').order('created_at', { ascending: false }).limit(1)
    const s = ses?.[0] || null
    let codes = [], checkins = []
    if (s && s.current_round > 0) {
      const [k, c] = await Promise.all([
        supabase.from('station_codes').select('station_id, code').eq('session_id', s.id).eq('round', s.current_round),
        supabase.from('checkins').select('student_id, station_id, round').eq('session_id', s.id).eq('round', s.current_round),
      ])
      codes = k.data || []; checkins = c.data || []
    }
    const { data: students } = await supabase.from('students').select('id, group_no').eq('active', true)
    setD({ s, codes, checkins, students: students || [] })
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(Boolean(data.session)))
  }, [])
  useEffect(() => {
    if (!authed) return
    load()
    const ch = supabase.channel('class-screen')
    ;['class_sessions', 'station_codes', 'checkins', 'students'].forEach((table) =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, load))
    ch.subscribe()
    const t = setInterval(load, 10000)
    return () => { supabase.removeChannel(ch); clearInterval(t) }
  }, [authed, load])

  const s = d?.s
  const running = s?.status === 'running'
  const round = s?.current_round || 0
  const startMs = s?.round_started_at ? new Date(s.round_started_at).getTime() : null
  const endsAt = startMs ? startMs + s.round_minutes * 60000 : null
  const remaining = endsAt ? endsAt - now : null
  const timeUp = running && remaining !== null && remaining <= 0
  const pct = running && startMs ? Math.min(100, Math.max(0, ((now - startMs) / (s.round_minutes * 60000)) * 100)) : 0

  // หมดเวลารอบ 1–2 → เปลี่ยนรอบอัตโนมัติ แล้วโหลดรหัสใหม่
  useEffect(() => {
    if (timeUp && round < 3) advanceIfDue(s, now).then((ok) => ok && load())
  }, [timeUp, round, s, now, load])

  if (authed === false) {
    return (
      <div className="bee"><div className="wrap narrow" style={{ paddingTop: 60 }}>
        <h1 className="title">ต้องล็อกอินครูก่อน</h1>
        <p>จอห้องเรียนแสดงรหัสสถานี จึงเปิดได้เฉพาะเครื่องที่ล็อกอินครูไว้</p>
        <Link className="btn primary" to="/teacher">ไปหน้าล็อกอิน</Link>
      </div></div>
    )
  }

  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())

  if (!d || !running) {
    const [title, sub] = !d ? ['กำลังโหลด…', '']
      : !s || s.status === 'ended' ? ['Bee Math Station Rotation', 'รอครูเริ่มคาบเรียน']
      : ['เตรียมตัวให้พร้อม', 'สแกน QR ที่สถานี แล้วเลือกชื่อของตัวเองรอไว้']
    return (
      <div className="screen">
        <div className="sc-wait">
          <BeeLogo size={96} />
          <h1 className="kanit">{title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        <button className="sc-full" onClick={fullscreen}>เต็มจอ</button>
      </div>
    )
  }

  const groupAt = (st, r) => [1, 2, 3].find((g) => expectedStation(g, r) === st)
  const showNext = round < 3

  return (
    <div className="screen">
      <div className="sc-top">
        <div className="sc-round kanit">
          <BeeLogo size={44} />
          <h1 className="sc-h1">รอบที่ {round} จาก 3</h1>
          <RoundMarks round={round} pct={pct} className="sc-marks" />
        </div>
        <span className="sc-hint">สแกน QR ของสถานีตัวเอง เข้าได้ทันที</span>
      </div>

      <div className="sc-mid">
        <div className="sc-timer-wrap">
          <div className={'mono sc-timer' + (timeUp ? ' over' : remaining < 60000 ? ' soon' : '')} role="timer"><Digits text={fmtClock(remaining)} /></div>
          <div className="sc-track"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
        </div>
        <div className="sc-next">
          <div className="sc-next-lbl mono">{showNext ? `รอบ ${round + 1} เริ่มเอง ${clockAt(endsAt)}` : `รอบสุดท้าย · หมดเวลา ${clockAt(endsAt)}`}</div>
          {[1, 2, 3].map((g) => {
            const st = expectedStation(g, showNext ? round + 1 : round)
            return (
              <div key={g} className="sc-next-row">
                <span>กลุ่ม {g}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {showNext && <svg viewBox="0 0 22 14" fill="none" stroke="#c9bfa6" strokeWidth="1.8" aria-hidden="true"><path d="M1 7h19M14 1l6 6-6 6" /></svg>}
                  <b className="mono" style={{ '--c': BEE[st].color }}>S{st}</b>
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <div className="sc-stations">
        {[1, 2, 3].map((st) => {
          const g = groupAt(st, round)
          const members = d.students.filter((x) => x.group_no === g)
          const inCount = d.checkins.filter((c) => c.station_id === st && members.some((m) => m.id === c.student_id)).length
          const code = d.codes.find((c) => c.station_id === st)?.code
          return (
            <div key={st} className="sc-st" style={{ '--c': BEE[st].color, '--soft': BEE[st].soft, '--line-c': BEE[st].line }}>
              <div className="sc-st-top">
                <span className="sc-st-tag mono"><StationHex color={BEE[st].color} size={34} />S{st}</span>
                <span className="sc-st-group kanit">กลุ่ม {g}</span>
              </div>
              <div className="sc-codeqr">
                <CodeQr stationId={st} code={code} className="sc-qr" />
                <div className="sc-code mono" key={code || 'none'}>{code || '----'}</div>
              </div>
              <div className="sc-dots" aria-label={`กลุ่ม ${g} เข้าแล้ว ${inCount} จาก ${members.length} คน`}>
                {members.map((m) => {
                  const c = d.checkins.find((x) => x.student_id === m.id && x.station_id === st)
                  return <Hex key={m.id} color={BEE[st].color} kind={c ? 'pass' : 'none'} size={30} />
                })}
              </div>
              <div className="sc-st-foot"><span>{BEE[st].short}</span><span className="mono">เข้าแล้ว {inCount}/{members.length}</span></div>
            </div>
          )
        })}
      </div>
      <button className="sc-full" onClick={fullscreen}>เต็มจอ</button>
    </div>
  )
}

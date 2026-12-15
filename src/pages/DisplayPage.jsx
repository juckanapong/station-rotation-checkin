import { useCallback, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase, advanceIfDue } from '../supabase'
import { THEME, expectedStation, fmtClock } from '../config'
import { useNow } from '../hooks'

// จอแสดงรหัสของสถานี (เปิดบนแท็บเล็ต/โน้ตบุ๊กของครูที่วางไว้ที่สถานี ต้องล็อกอินครู)
export default function DisplayPage() {
  const id = Number(useParams().id)
  const [s, setS] = useState(null)
  const [code, setCode] = useState(null)
  const [authed, setAuthed] = useState(null)
  const now = useNow()

  const load = useCallback(async () => {
    const { data: ses } = await supabase.from('class_sessions').select('*').order('created_at', { ascending: false }).limit(1)
    const cur = ses?.[0] || null
    setS(cur)
    if (cur && cur.current_round > 0) {
      const { data } = await supabase.from('station_codes').select('code').eq('session_id', cur.id).eq('round', cur.current_round).eq('station_id', id)
      setCode(data?.[0]?.code || null)
    } else setCode(null)
  }, [id])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuthed(Boolean(data.session)))
  }, [])
  useEffect(() => {
    if (!authed) return
    load()
    const ch = supabase.channel('display-' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_sessions' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'station_codes' }, load)
      .subscribe()
    const t = setInterval(load, 10000)
    return () => { supabase.removeChannel(ch); clearInterval(t) }
  }, [authed, id, load])

  // หมดเวลารอบ 1–2 → เปลี่ยนรอบอัตโนมัติ แล้วโหลดรหัสใหม่
  const endsAt = s?.round_started_at ? new Date(s.round_started_at).getTime() + s.round_minutes * 60000 : null
  const timeUp = s?.status === 'running' && endsAt !== null && now >= endsAt
  useEffect(() => {
    if (timeUp && s.current_round < 3) advanceIfDue(s, now).then((ok) => ok && load())
  }, [timeUp, s, now, load])

  const th = THEME[id]
  if (!th) return <p className="wrap">ไม่พบสถานี</p>
  if (authed === false) return <div className="wrap narrow"><p>ต้องล็อกอินครูก่อน</p><Link to="/teacher">ไปหน้าล็อกอิน</Link></div>

  const running = s?.status === 'running'
  const group = running ? [1, 2, 3].find((g) => expectedStation(g, s.current_round) === id) : null

  return (
    <div className="display" style={{ '--c': th.color }}>
      <div className="d-label">{th.label}</div>
      {running ? (
        <>
          <div className="d-sub">รอบที่ {s.current_round}/3 · กลุ่ม {group}</div>
          <div className="d-code">{code || '----'}</div>
          <div className="d-timer">{endsAt ? fmtClock(endsAt - now) : ''}</div>
        </>
      ) : <div className="d-sub">รอครูเริ่มรอบ</div>}
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase, advanceIfDue } from '../supabase'
import { BEE, expectedStation, fmtClock } from '../config'
import { useNow } from '../hooks'
import { BeeLogo, StationHex, Digits, CodeQr } from '../bee.jsx'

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

  const bee = BEE[id]
  if (!bee) return <div className="bee"><p className="wrap">ไม่พบสถานี</p></div>
  if (authed === false) {
    return (
      <div className="bee"><div className="wrap narrow" style={{ paddingTop: 60 }}>
        <h1 className="title">ต้องล็อกอินครูก่อน</h1>
        <p>จอนี้แสดงรหัสสถานี จึงเปิดได้เฉพาะเครื่องที่ล็อกอินครูไว้</p>
        <Link className="btn primary" to="/teacher">ไปหน้าล็อกอิน</Link>
      </div></div>
    )
  }

  const running = s?.status === 'running'
  const group = running ? [1, 2, 3].find((g) => expectedStation(g, s.current_round) === id) : null
  const pct = running && endsAt ? Math.min(100, Math.max(0, 100 - ((endsAt - now) / (s.round_minutes * 60000)) * 100)) : 0

  return (
    <div className="dsp" style={{ '--c': bee.color, '--soft': bee.soft, '--line-c': bee.line }}>
      <div className="dsp-top">
        <span className="dsp-brand kanit"><BeeLogo size={40} />Bee Math</span>
        {running && <span className="dsp-round mono">รอบที่ {s.current_round}/3</span>}
      </div>
      <div className="dsp-tag mono"><StationHex color={bee.color} size={48} />S{id}<span className="kanit">{bee.short}</span></div>
      {running ? (
        <>
          <div className="dsp-group kanit">กลุ่ม {group} อยู่ที่นี่</div>
          <div className="dsp-codeqr">
            <CodeQr stationId={id} code={code} className="dsp-qr" />
            <div className="dsp-code-col">
              <span className="dsp-qr-lbl">สแกนเพื่อเข้าสถานี หรือพิมพ์รหัส</span>
              <div className="dsp-code mono">{code || '----'}</div>
            </div>
          </div>
          <div className="dsp-timer">
            <b className={'mono' + (timeUp ? ' over' : '')}>{endsAt ? <Digits text={fmtClock(endsAt - now)} /> : ''}</b>
            <div className="dsp-track"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
          </div>
        </>
      ) : <div className="dsp-wait kanit">รอครูเริ่มรอบ</div>}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errMsg, advanceIfDue } from '../supabase'
import { BEE, modeTh, expectedStation, roundFor, fmtClock, fmtTime, ALERT_AFTER_MIN, UNSURE, UNSURE_NAME, GAME_LESSON_NAME, BAR_UNSURE_ALL, BAR_UNSURE_NAME, BAL_UNSURE, BAL_UNSURE_NAME, BAL_TOPIC, etSlots } from '../config'
import { useNow, useLocal } from '../hooks'
import { teacherNeeds } from '../needs'
import { sessionSummary, summaryText, balPerItem } from '../summary'
import { stationTable, groupAtS1 } from '../table1'
import { checkDb, REPAIR_FILE } from '../health'
import { parseRoster, rosterReady } from '../roster'
import { BeeLogo, Bee, Hex, StationHex, RoundMarks, Check, Digits, Skeleton, useToast, RotationMap, useDialog, CountUp } from '../bee.jsx'

// บรรทัดรองของการ์ด "ใครต้องการครู": ป้ายประเภท + รายละเอียด (ยังไม่เข้าสถานี: ชื่อการ์ดบอกครบแล้ว)
const needMeta = (it) => [it.kind === 'late' ? null : it.tag, it.sub].filter(Boolean).join(' · ')
const stVars = (id) => ({ '--c': BEE[id].color, '--soft': BEE[id].soft, '--line-c': BEE[id].line })
const fmtDur = (ms) => fmtClock(ms)
const clockAt = (ms) => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })

export default function TeacherPage() {
  const [session, setSession] = useState(undefined)
  const [isTeacher, setIsTeacher] = useState(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) { setIsTeacher(null); return }
    supabase.rpc('is_teacher').then(({ data }) => setIsTeacher(Boolean(data)))
  }, [session])

  let body
  if (session === undefined) body = <div className="wrap narrow" style={{ paddingTop: 60 }}><Skeleton className="card" /></div>
  else if (!session) body = <Login />
  else if (isTeacher === null) body = <div className="wrap narrow" style={{ paddingTop: 60 }}><Skeleton className="card" label="กำลังตรวจสิทธิ์" /></div>
  else if (!isTeacher) {
    body = (
      <div className="wrap narrow">
        <h1 className="title">บัญชีนี้ไม่มีสิทธิ์ครู</h1>
        <p>เพิ่มอีเมล <b>{session.user.email}</b> ในตาราง <code>teachers</code> ของ Supabase ก่อน</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
      </div>
    )
  } else return <Dashboard email={session.user.email} />
  return <div className="bee">{body}</div>
}

// แปลข้อความ error ของ Supabase Auth ที่พบบ่อยเป็นภาษาไทย
function loginMsg(e) {
  const m = errMsg(e)
  if (/invalid login credentials/i.test(m)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  if (/email not confirmed/i.test(m)) return 'อีเมลนี้ยังไม่ได้ยืนยัน ให้เปิดลิงก์ยืนยันในอีเมลก่อน'
  if (/rate limit|too many/i.test(m)) return 'ลองเข้าสู่ระบบบ่อยเกินไป รอสักครู่แล้วลองใหม่'
  if (/failed to fetch|network/i.test(m)) return 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง'
  return m
}

function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (!email.trim() || !pw) return setErr('กรอกอีเมลและรหัสผ่านให้ครบ')
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
    setBusy(false)
    if (error) setErr(loginMsg(error))
  }
  return (
    <div className="lg">
      <section className="lg-side" aria-label="Bee Math Station Rotation">
        <Link to="/" className="b-brand" style={{ textDecoration: 'none' }}><BeeLogo /><div><b>Bee Math</b><small>Station Rotation</small></div></Link>
        <h2 className="lg-h">3 สถานี 3 กลุ่ม หมุนครบในคาบเดียว</h2>
        <RotationMap caption="ครูเริ่มคาบ แล้วระบบเปลี่ยนรอบและรหัสให้ทุก 15 นาที" />
      </section>
      <form className="card lg-form" onSubmit={submit} aria-describedby={err ? 'login-err' : undefined}>
        <h1 className="title">เข้าสู่ระบบครู</h1>
        <label className="field">อีเมล<input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErr('') }} autoComplete="email" /></label>
        <label className="field">รหัสผ่าน
          <span className="pw">
            <input type={show ? 'text' : 'password'} value={pw} onChange={(e) => { setPw(e.target.value); setErr('') }} autoComplete="current-password" />
            <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                <path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10Z" /><circle cx="10" cy="10" r="2.6" />
                {show && <path d="M3 17L17 3" />}
              </svg>
            </button>
          </span>
        </label>
        {err && <div className="alert" id="login-err" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy} style={{ justifyContent: 'center' }}>{busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}</button>
        <Link to="/" className="lg-back">กลับหน้าแรก</Link>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------

// เช็คอิน รหัสสถานี และคำตอบ Exit Ticket ของคาบหนึ่ง
async function loadSession(sessionId) {
  const [c, k] = await Promise.all([
    supabase.from('checkins').select('*').eq('session_id', sessionId),
    supabase.from('station_codes').select('*').eq('session_id', sessionId),
  ])
  if (c.error || k.error) return { error: c.error || k.error }
  let answers = []
  const ids = c.data.map((x) => x.id)
  if (ids.length) {
    const a = await supabase.from('exit_ticket_answers').select('*').in('checkin_id', ids)
    if (!a.error) answers = a.data
  }
  return { checkins: c.data, codes: k.data, answers }
}

// ห้องที่ครูเลือก: เลือกเองในหน้านี้ › ห้องที่กำลังเรียนอยู่ › ห้องที่เลือกไว้ครั้งก่อน › ห้องแรก
// legacy = ฐานข้อมูลยังไม่ได้รัน migrate_classrooms.sql (ไม่มีตาราง classrooms) → ทำงานแบบห้องเดียวเหมือนเดิม
function useTeacherData() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const timer = useRef(null)
  const [saved, setSaved] = useLocal('src_classroom', null)
  const [picked, setPicked] = useState(null)
  const want = useRef({ picked: null, saved })
  want.current = { picked, saved }

  const load = useCallback(async () => {
    const [rooms, act, sta, q] = await Promise.all([
      supabase.from('classrooms').select('*').order('id'),
      supabase.from('class_sessions').select('*').neq('status', 'ended').order('created_at', { ascending: false }).limit(1),
      supabase.from('stations').select('*').order('id'),
      supabase.from('exit_ticket_questions').select('*').eq('active', true).order('position'),
    ])
    const e = act.error || sta.error || q.error
    if (e) { setErr(errMsg(e)); return }
    const legacy = Boolean(rooms.error)
    const classrooms = legacy ? [] : rooms.data
    const activeSession = act.data[0] || null
    const has = (id) => id != null && classrooms.some((r) => r.id === id)
    const { picked: p, saved: sv } = want.current
    const room = legacy ? null
      : has(p) ? p : has(activeSession?.classroom_id) ? activeSession.classroom_id : has(sv) ? sv : classrooms[0]?.id ?? null

    let sq = supabase.from('class_sessions').select('*').order('created_at', { ascending: false }).limit(1)
    let tq = supabase.from('students').select('*').order('group_no').order('number')
    if (room != null) { sq = sq.eq('classroom_id', room); tq = tq.eq('classroom_id', room) }
    const [ses, stu] = await Promise.all([sq, tq])
    if (ses.error || stu.error) { setErr(errMsg(ses.error || stu.error)); return }
    const session = ses.data[0] || null
    let checkins = [], codes = [], answers = []
    if (session) {
      const r = await loadSession(session.id)
      if (r.error) { setErr(errMsg(r.error)); return }
      ;({ checkins, codes, answers } = r)
    }
    setErr('')
    setD({ session, students: stu.data, stations: sta.data, questions: q.data, checkins, codes, answers,
      legacy, classrooms, room, classroom: classrooms.find((r) => r.id === room) || null,
      // คาบที่ยังเปิดอยู่ของห้องอื่น (สอนได้ทีละห้อง)
      elsewhere: activeSession && room != null && activeSession.classroom_id !== room ? activeSession : null })
  }, [])

  const reloadSoon = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(load, 300)
  }, [load])

  useEffect(() => {
    load()
    const ch = supabase.channel('teacher-dashboard')
    ;['checkins', 'class_sessions', 'station_codes', 'students', 'classrooms'].forEach((table) =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, reloadSoon))
    ch.subscribe()
    const poll = setInterval(load, 15000) // สำรองกรณี realtime หลุด
    return () => { supabase.removeChannel(ch); clearInterval(poll); clearTimeout(timer.current) }
  }, [load, reloadSoon])

  // เปลี่ยนห้อง: จำไว้ใช้ครั้งหน้า แล้วโหลดใหม่ทันที
  const pickRoom = useCallback((id) => {
    want.current = { picked: id, saved: id }
    setPicked(id); setSaved(id)
    setD((x) => (x ? { ...x, room: id } : x))
    load()
  }, [load, setSaved])

  return { d, err, reload: load, pickRoom }
}

function Dashboard({ email }) {
  const { d, err, reload, pickRoom } = useTeacherData()
  const [tab, setTab] = useState('dash')
  const [toast, toastNode] = useToast()

  return (
    <div className="bee">
      <header className="b-head">
        <div className="b-head-in">
          <div className="b-brand"><BeeLogo /><div><b>Bee Math</b><small>Station Rotation</small></div></div>
          <nav className="b-nav" aria-label="เมนูครู">
            <button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>ภาพรวม</button>
            <button className={tab === 'table1' ? 'on' : ''} onClick={() => setTab('table1')}>โต๊ะ S1</button>
            <button className={tab === 'summary' ? 'on' : ''} onClick={() => setTab('summary')}>สรุปหลังคาบ</button>
            <button className={tab === 'students' ? 'on' : ''} onClick={() => setTab('students')}>รายชื่อ</button>
            <Link to="/qr">พิมพ์ QR</Link>
          </nav>
          <div className="b-user">
            <Link className="b-screen-btn" to="/screen" target="_blank">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="9" rx="1" /><path d="M5 14.5h6" /></svg>
              เปิดจอห้องเรียน
            </Link>
            <span className="mono">{email}</span>
            <button className="btn ghost small" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
          </div>
        </div>
      </header>
      <main className="b-main">
        {err && <div className="alert">{err}</div>}
        {d && <DbHealth d={d} reload={reload} />}
        {d && !d.legacy && <RoomBar d={d} pickRoom={pickRoom} reload={reload} toast={toast} />}
        {!d ? <Skeleton className="panel" rows={[40, 90, 75, 60]} label="กำลังโหลดข้อมูล" />
          : tab === 'dash' ? <DashView key={d.room ?? 'one'} d={d} reload={reload} toast={toast} onRoster={() => setTab('students')} />
          : tab === 'summary' ? <SummaryView key={d.room ?? 'one'} d={d} toast={toast} />
          : tab === 'table1' ? <TableView key={d.room ?? 'one'} d={d} reload={reload} toast={toast} />
          : <StudentsView d={d} students={d.students} reload={reload} pickRoom={pickRoom} toast={toast} />}
      </main>
      {toastNode}
    </div>
  )
}

// ---------------------------------------------------------------------
// ตรวจว่าฐานข้อมูลตรงกับเว็บรุ่นนี้ ไม่ตรงแล้วบอกครูว่าต้องรันไฟล์ไหน (ตรวจครั้งเดียวตอนเปิดหน้า และเมื่อกดตรวจอีกครั้ง)

function DbHealth({ d, reload }) {
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [n, setN] = useState(0)
  const latest = useRef(d)
  latest.current = d
  useEffect(() => {
    let alive = true
    checkDb(supabase, latest.current).then((r) => alive && setRes(r)).finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [n])
  async function again() { setBusy(true); await reload(); setN((x) => x + 1) }
  if (!res || res.ok) return null
  return (
    <section className="b-health" role="alert">
      <div>
        <h2>ฐานข้อมูลยังไม่ตรงกับหน้าเว็บรุ่นนี้</h2>
        <ul>{res.issues.map((t) => <li key={t}>{t}</li>)}</ul>
        <p>วิธีแก้: เปิด Supabase › SQL Editor › New query วางไฟล์ <code>{REPAIR_FILE}</code> ทั้งไฟล์แล้วกด Run (ไม่ลบข้อมูล รันซ้ำได้)</p>
      </div>
      <button className="btn" disabled={busy} onClick={again}>{busy ? 'กำลังตรวจ…' : 'รันแล้ว ตรวจอีกครั้ง'}</button>
    </section>
  )
}

// แถบเลือกห้องเรียน: ทุกแท็บแสดงข้อมูลของห้องที่เลือก · จุดเขียว = ห้องที่กำลังเรียนอยู่
function RoomBar({ d, pickRoom, reload, toast }) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const liveRoom = d.elsewhere ? d.elsewhere.classroom_id : d.session && d.session.status !== 'ended' ? d.room : null
  async function add(e) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (d.classrooms.some((r) => r.name === n)) { setMsg(`มีห้อง ${n} อยู่แล้ว`); return }
    setBusy(true); setMsg('')
    const { data, error } = await supabase.from('classrooms').insert({ name: n }).select().single()
    setBusy(false)
    if (error) { setMsg(errMsg(error)); return }
    setName(''); setAdding(false)
    toast(`เพิ่มห้อง ${n} แล้ว วางรายชื่อนักเรียนของห้องนี้ได้เลย`)
    pickRoom(data.id)
    reload()
  }
  return (
    <nav className="b-rooms" aria-label="ห้องเรียน">
      <span className="b-rooms-lbl">ห้อง</span>
      {d.classrooms.map((r) => (
        <button key={r.id} type="button" className={r.id === d.room ? 'on' : ''} aria-pressed={r.id === d.room} onClick={() => r.id !== d.room && pickRoom(r.id)}>
          {r.name}{r.id === liveRoom && <i className="b-rooms-live" title="กำลังเรียนอยู่" aria-label="กำลังเรียนอยู่" />}
        </button>
      ))}
      {adding ? (
        <form className="b-rooms-add" onSubmit={add}>
          <input autoFocus value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setMsg('') }} placeholder="เช่น ม.1/3" aria-label="ชื่อห้องใหม่" />
          <button className="btn primary small" disabled={busy || !name.trim()}>เพิ่ม</button>
          <button type="button" className="btn ghost small" onClick={() => { setAdding(false); setName(''); setMsg('') }}>ยกเลิก</button>
        </form>
      ) : (
        <button type="button" className="b-rooms-new" onClick={() => setAdding(true)}>+ เพิ่มห้อง</button>
      )}
      {msg && <span className="b-rooms-msg" role="alert">{msg}</span>}
    </nav>
  )
}

// ก่อนเริ่มคาบ: รายชื่อพร้อมไหม
function Ready({ students, onRoster }) {
  const r = rosterReady(students)
  if (r.ok) return <p className="b-ready ok"><Check size={16} /> รายชื่อพร้อม {r.total} คน · กลุ่ม 1–3: {r.sizes.join(' / ')} คน</p>
  return (
    <div className="b-ready">
      <b>ก่อนเริ่มคาบ</b>
      <ul>{r.issues.map((t) => <li key={t}>{t}</li>)}</ul>
      <button className="btn small" onClick={onRoster}>แก้รายชื่อนักเรียน</button>
    </div>
  )
}

function DashView({ d, reload, toast, onRoster }) {
  const { session, students, stations, checkins, codes, questions, answers } = d
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ask, setAsk] = useState(false) // ยืนยันจบคาบ
  const [detail, setDetail] = useState(null) // { student, stationId }
  // เปิดลูกเล่นเคลื่อนไหวหลังโหลดครั้งแรก เพื่อให้ขยับเฉพาะตอนข้อมูลเปลี่ยนจริง
  const [live, setLive] = useState(false)
  useEffect(() => { const t = setTimeout(() => setLive(true), 1200); return () => clearTimeout(t) }, [])

  const active = students.filter((s) => s.active)
  const byKey = useMemo(() => {
    const m = {}
    checkins.forEach((c) => { m[`${c.student_id}-${c.station_id}`] = c })
    return m
  }, [checkins])
  const nameOf = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s.name])), [students])

  const status = session?.status || 'none'
  const running = status === 'running'
  const round = session?.current_round || 0
  const minutes = session?.round_minutes || 15
  const startMs = session?.round_started_at ? new Date(session.round_started_at).getTime() : null
  const endsAt = startMs ? startMs + minutes * 60000 : null
  const remaining = endsAt ? endsAt - now : null
  const elapsedMin = startMs ? (now - startMs) / 60000 : 0
  const timeUp = running && remaining !== null && remaining <= 0
  const roundPct = running && startMs ? Math.min(100, Math.max(0, (elapsedMin / minutes) * 100)) : status === 'ended' ? 100 : 0

  // รอบเปลี่ยนสด ๆ (ครูกดข้าม/หมดเวลา) → แถบ "ตอนนี้" ในตารางเส้นทางเลื่อนไปคอลัมน์ถัดไป
  const seenRound = useRef(null)
  const [shift, setShift] = useState(null)
  useEffect(() => {
    const prev = seenRound.current
    seenRound.current = session ? { id: session.id, round } : null
    if (!prev || !session || prev.id !== session.id || round <= prev.round) return
    setShift({ from: prev.round, id: Date.now() })
    const t = setTimeout(() => setShift(null), 1800)
    return () => clearTimeout(t)
  }, [session?.id, round]) // eslint-disable-line react-hooks/exhaustive-deps

  // หมดเวลารอบ 1–2 → เปลี่ยนรอบอัตโนมัติ (ลองซ้ำทุก 3 วินาทีจนกว่าจะเปลี่ยนสำเร็จ)
  useEffect(() => {
    if (timeUp && round < 3) advanceIfDue(session, now).then((ok) => ok && reload())
  }, [timeUp, round, session, now, reload])

  async function run(fn, okText) {
    setBusy(true); setMsg(''); setAsk(false)
    const { error } = await fn()
    setBusy(false)
    if (error) setMsg(errMsg(error))
    else if (okText) toast(okText)
    reload()
  }
  const roomName = d.classroom?.name
  const otherName = d.elsewhere ? d.classrooms.find((r) => r.id === d.elsewhere.classroom_id)?.name || 'ห้องอื่น' : null
  const [askNew, setAskNew] = useState(false) // ยืนยันเริ่มคาบใหม่ ทั้งที่ห้องอื่นยังเปิดคาบอยู่
  const newSession = () => {
    if (d.elsewhere && !askNew) { setAskNew(true); return }
    setAskNew(false)
    return run(() => supabase.rpc('teacher_new_session', d.legacy ? { p_title: null } : { p_title: null, p_classroom_id: d.room }),
      roomName ? `เริ่มคาบใหม่ของ ${roomName} แล้ว` : 'เริ่มคาบใหม่แล้ว')
  }
  const nextRound = () => run(() => supabase.rpc('teacher_next_round', { p_session_id: session.id }), `เริ่มรอบที่ ${round + 1} แล้ว รหัสใหม่ขึ้นบนจอห้องเรียน`)
  const endSession = () => run(() => supabase.rpc('teacher_end_session', { p_session_id: session.id }), 'จบคาบแล้ว')

  const here = (s) => byKey[`${s.id}-${expectedStation(s.group_no, round)}`]
  const alertOn = running && elapsedMin >= ALERT_AFTER_MIN
  const late = alertOn ? active.filter((s) => !here(s)) : []
  const lateIds = new Set(late.map((s) => s.id))

  const passedCount = (s) => [1, 2, 3].filter((i) => byKey[`${s.id}-${i}`]?.status === 'passed').length
  const totalPassed = active.reduce((n, s) => n + passedCount(s), 0)
  const checkedNow = round ? active.filter((s) => here(s)).length : 0

  // Exit Ticket
  const et = checkins.filter((c) => c.station_id === 3 && c.max_score)
  const avg = et.length ? et.reduce((n, c) => n + c.score, 0) / et.length : null
  // แต่ละข้อมีหลายแบบในคลัง: รวมคำตอบของทุกแบบในข้อเดียวกัน
  const slots = etSlots(questions)
  const perQ = slots.map((sl) => {
    const ids = new Set(sl.qs.map((q) => q.id))
    const a = answers.filter((x) => ids.has(x.question_id))
    return { sl, pct: a.length ? Math.round((a.filter((x) => x.is_correct).length / a.length) * 100) : 0 }
  })

  // Station 1 (ตาชั่ง): เรื่องที่ยังไม่มั่นใจ
  const bals = checkins.filter((c) => c.details?.kind === 'balance' || c.details?.kind === 'bal_check')
  const balQ = balPerItem(checkins)
  const balChecks = checkins.filter((c) => c.details?.kind === 'bal_check')
  const balCount = BAL_UNSURE.map(([id, name]) => ({ id, name, n: bals.filter((c) => c.details.unsure === id).length }))

  // Station 2 (เกม): เรื่องที่ยังไม่มั่นใจ และคะแนนผึ้งเร่งรีบ
  const games = checkins.filter((c) => c.details?.kind === 'game')
  const unsureCount = UNSURE.map(([id, name]) => ({ id, name, n: games.filter((c) => c.details.unsure === id).length }))
  const timedList = games.map((c) => c.details.timed).filter((v) => v !== null && v !== undefined)
  const timedAvg = timedList.length ? timedList.reduce((a, b) => a + b, 0) / timedList.length : null

  // Station 3 (Bee Book): ขั้นของบาร์โมเดลที่ยังไม่มั่นใจ และจำนวนครั้งที่ส่ง
  const exits = checkins.filter((c) => c.details?.kind === 'exit')
  const barCount = BAR_UNSURE_ALL.map(([id, name]) => ({ id, name, n: exits.filter((c) => c.details.unsure === id).length }))
  const retried = exits.filter((c) => (c.details.attempts || 1) > 1).length
  const notYet = exits.filter((c) => c.status !== 'passed').length

  // ต้องทบทวนท้ายคาบ: เรื่องที่นักเรียนเลือกว่ายังไม่มั่นใจ จากทั้ง 3 สถานี เรียงจากมากไปน้อย (ไม่นับ "มั่นใจ")
  const reviewRows = [[1, balCount], [2, unsureCount], [3, barCount]]
    .flatMap(([st, rows]) => rows.filter((u) => u.id !== 'none' && u.n > 0).map((u) => ({ ...u, st })))
    .sort((x, y) => y.n - x.n)

  // เวลาที่ใช้ต่อสถานี (ไม่นับที่ครูอนุมัติแทน)
  const durations = checkins
    .filter((c) => c.status === 'passed' && c.completed_at && !c.approved_by_teacher)
    .map((c) => ({ c, ms: new Date(c.completed_at) - new Date(c.checked_in_at) }))
    .filter((x) => x.ms > 0)
  const avgMs = durations.length ? durations.reduce((n, x) => n + x.ms, 0) / durations.length : null
  const fastest = durations.reduce((m, x) => (!m || x.ms < m.ms ? x : m), null)
  const pending = checkins.filter((c) => c.status === 'in_progress').length

  // ใครต้องการครูตอนนี้ (เรียงตามความเร่งด่วน)
  const needs = useMemo(() => teacherNeeds({ active, byKey, checkins, round, running, startMs, minutes, now, questions }),
    // คำนวณใหม่ทุก 15 วินาทีพอ ไม่ต้องทุกวินาที
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, byKey, checkins, round, running, startMs, minutes, Math.floor(now / 15000), questions])

  // เหตุการณ์ล่าสุด
  const feed = checkins
    .map((c) => ({ c, at: c.completed_at || c.checked_in_at }))
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 3)
    .map(({ c, at }) => ({
      key: c.id, t: fmtTime(at), color: BEE[c.station_id].color,
      text: c.status === 'passed'
        ? `${nameOf[c.student_id] || '?'} ผ่าน S${c.station_id}${c.evidence ? ` · ${c.evidence}` : ''}`
        : `${nameOf[c.student_id] || '?'} เช็คอิน S${c.station_id}`,
    }))

  function exportCsv() {
    const head = ['เลขที่', 'ชื่อ', 'กลุ่ม']
    ;[1, 2, 3].forEach((i) => head.push(`S${i} สถานะ`, `S${i} เข้า`, `S${i} ผ่าน`, `S${i} หลักฐาน`))
    head.push('Exit Ticket')
    const rows = active.map((s) => {
      const r = [s.number, s.name, s.group_no]
      ;[1, 2, 3].forEach((i) => {
        const c = byKey[`${s.id}-${i}`]
        r.push(c ? (c.status === 'passed' ? 'ผ่าน' : 'อยู่ในสถานี') : 'ยังไม่เริ่ม', fmtTime(c?.checked_in_at), fmtTime(c?.completed_at), c?.evidence || '')
      })
      const e = byKey[`${s.id}-3`]
      r.push(e?.max_score ? `${e.score}/${e.max_score}` : '')
      return r
    })
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `station-rotation-${roomName ? roomName.replace(/[\\/:*?"<>|\s]+/g, '-') + '-' : ''}${new Date().toLocaleDateString('sv-SE')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    toast(`ดาวน์โหลดไฟล์ ${a.download} แล้ว`)
  }

  // ข้อความส่วนหัวตามสถานะคาบ
  const hero = status === 'none' ? ['ยังไม่มีคาบเรียน', 'กดเริ่มคาบใหม่เมื่อพร้อม']
    : status === 'ended' ? ['จบคาบแล้ว', 'ดาวน์โหลด CSV เก็บผลไว้ได้']
    : round === 0 ? ['พร้อมเริ่มรอบที่ 1', 'ให้นักเรียนสแกน QR เลือกชื่อรอไว้']
    : [`รอบที่ ${round} จาก 3`, late.length
        ? `ยังไม่เช็คอิน ${late.length} คน หลังเริ่มรอบ ${Math.floor(elapsedMin)} นาที`
        : `เช็คอินแล้ว ${checkedNow} จาก ${active.length} คน${round === 3 ? ' · รอบสุดท้าย' : ''}`]
  const timerText = running ? fmtClock(remaining) : `${String(minutes).padStart(2, '0')}:00`
  const lead = running
    ? (round < 3 ? `หมดเวลาแล้วระบบเริ่มรอบที่ ${round + 1} ให้ทันที พร้อมรหัสสถานีชุดใหม่ ไม่ต้องกดอะไร` : 'หมดเวลาแล้วตัวจับเวลาจะหยุดที่ 00:00 นักเรียนยังส่งหลักฐานได้จนกว่าจะกดจบคาบ')
    : status === 'waiting' ? `กดเริ่มรอบที่ 1 แล้วรอบต่อไปจะเปลี่ยนเองทุก ${minutes} นาที` : `คาบละ 3 รอบ รอบละ ${minutes} นาที`

  return (
    <div className={'b-dash' + (live ? ' live' : '')}>
      <section className="b-hero">
        <div className="b-hero-left">
          <div className="b-title-row">
            <RoundMarks round={round} pct={roundPct} />
            <span className="lbl">{session ? session.title : 'Station Rotation'}</span>
          </div>
          <div>
            <h1 className="b-h1" key={`${status}-${round}`}>{hero[0]}</h1>
            <p className={'b-finding' + (late.length ? ' warn' : '')}>{hero[1]}</p>
          </div>
          {(running || status === 'waiting') && (
            <div>
              <div className={'mono b-timer' + (timeUp ? ' over' : running && remaining < 60000 ? ' soon' : '')} role="timer" aria-live="off"><Digits text={timerText} /></div>
              <div className={'b-track' + (running && !timeUp && remaining < 60000 ? ' soon' : '')}><i style={{ transform: `scaleX(${roundPct / 100})` }} /></div>
              {running && (
                <div className="b-track-lbl lbl">
                  <span>เริ่ม {clockAt(startMs)}</span>
                  <span>{round < 3 ? `รอบ ${round + 1} เริ่มเอง ${clockAt(endsAt)}` : `หมดเวลา ${clockAt(endsAt)}`}</span>
                </div>
              )}
            </div>
          )}
          {!running && <p className="b-lead">{lead}</p>}
          <div className="b-actions">
            {(!session || status === 'ended') && (askNew
              ? <><span className="muted">คาบของ {otherName} จะจบ ยืนยันไหม?</span><button className="btn primary" disabled={busy} onClick={newSession}>เริ่มคาบ {roomName}</button><button className="btn" onClick={() => setAskNew(false)}>ยกเลิก</button></>
              : <button className="btn primary" disabled={busy} onClick={newSession}>{roomName ? `เริ่มคาบใหม่ ${roomName}` : 'เริ่มคาบใหม่'}</button>)}
            {session && status !== 'ended' && round < 3 && (
              <button className="btn primary" disabled={busy} onClick={nextRound}>
                {round === 0 ? 'เริ่มรอบที่ 1' : `ข้ามไปรอบที่ ${round + 1}`}
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M2 7h10M8 3l4 4-4 4" /></svg>
              </button>
            )}
            {session && status !== 'ended' && (ask
              ? <><span className="muted">ยืนยันจบคาบ?</span><button className="btn danger" onClick={endSession}>จบคาบ</button><button className="btn" onClick={() => setAsk(false)}>ยกเลิก</button></>
              : <button className="btn" disabled={busy} onClick={() => setAsk(true)}>จบคาบ</button>)}
            <button className="btn ghost" onClick={exportCsv} disabled={!session}>ดาวน์โหลด CSV</button>
          </div>
          {msg && <div className="alert" role="alert">{msg}</div>}
          {d.elsewhere && <p className="b-ready">ตอนนี้ {otherName} กำลังเรียนอยู่ (สอนได้ทีละห้อง) · เลือก {otherName} ที่แถบห้องด้านบนเพื่อดูคาบนั้น</p>}
          {!running && round === 0 && <Ready students={students} onRoster={onRoster} />}
        </div>

        <div className="panel b-map">
          <div className="b-map-top">
            <span className="lbl">สถานีตอนนี้ · หมุนตามเข็มนาฬิกา</span>
            <span className="b-key">
              <span><Hex color="#6e6553" kind="pass" size={12} />ผ่าน</span>
              <span><Hex color="#6e6553" kind="prog" size={12} />กำลังทำ</span>
              <span><Hex kind="late" size={12} />ยังไม่เข้า</span>
            </span>
          </div>
          <div className="b-stations">
            {stations.map((st) => {
              const code = codes.find((c) => c.round === round && c.station_id === st.id)?.code
              const g = round ? [1, 2, 3].find((x) => expectedStation(x, round) === st.id) : null
              const members = g ? active.filter((s) => s.group_no === g) : []
              const cs = members.map((s) => byKey[`${s.id}-${st.id}`])
              return (
                <div key={st.id} className="b-st" style={stVars(st.id)}>
                  <div className="b-st-top">
                    <span className="b-st-tag mono"><StationHex color={BEE[st.id].color} id={st.id} />S{st.id}</span>
                    <span className="b-st-mode">{modeTh(st.mode)}</span>
                  </div>
                  <div className="b-st-name">{st.name}</div>
                  <div className="b-code"><div className="lbl">รหัสรอบนี้</div><b className="mono" key={running && code ? code : 'none'}>{running && code ? code : '----'}</b></div>
                  <div className="b-st-group">{g ? `กลุ่ม ${g} อยู่ที่นี่` : 'รอเริ่มรอบ'}</div>
                  <div className="b-dots">
                    {members.map((s, i) => {
                      const c = cs[i]
                      const kind = c?.status === 'passed' ? 'pass' : c ? 'prog' : lateIds.has(s.id) ? 'late' : 'none'
                      return <Hex key={s.id} color={BEE[st.id].color} kind={kind} title={s.name} />
                    })}
                  </div>
                  {g && <div className="b-st-meta mono">เช็คอิน {cs.filter(Boolean).length}/{members.length} · ผ่าน {cs.filter((c) => c?.status === 'passed').length}</div>}
                </div>
              )
            })}
          </div>
          <div className="b-feed">
            <span className="lbl">ล่าสุด</span>
            {feed.length === 0 && <div className="b-feed-row"><span className="muted">ยังไม่มีใครเช็คอิน</span></div>}
            {feed.map((f) => (
              <div key={f.key} className="b-feed-row"><span className="mono">{f.t}</span><i style={{ background: f.color }} /><span>{f.text}</span></div>
            ))}
          </div>
        </div>
      </section>

      {running && round > 0 && (
        <NeedsPanel key={session.id} sessionId={session.id} items={needs} total={active.length}
          onOpen={(it) => setDetail({ student: it.student, stationId: it.stationId })} />
      )}


      <section className="b-bottom">
        <div className="panel" id="status-table">
          <div className="b-panel-head"><h2>สถานะรายคน</h2><span className="lbl">กดช่องเพื่ออนุมัติหรือรีเซ็ต</span></div>
          <div className="scroll">
            <table className="b-matrix">
              <thead>
                <tr><th>นักเรียน</th>{[1, 2, 3].map((i) => <th key={i} className="st-h" style={stVars(i)}>S{i}</th>)}<th className="tot">รวม</th></tr>
              </thead>
              <tbody>
                {[1, 2, 3].map((g) => (
                  <GroupRows key={g} g={g} students={active.filter((s) => s.group_no === g)} byKey={byKey} round={round}
                    lateIds={lateIds} onCell={(student, stationId) => setDetail({ student, stationId })} passedCount={passedCount} />
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="b-side">
          <div className="panel">
            <h2 style={{ marginBottom: 16 }}>ความคืบหน้ารายกลุ่ม</h2>
            {[1, 2, 3].map((g) => {
              const list = active.filter((s) => s.group_no === g)
              const done = list.reduce((n, s) => n + passedCount(s), 0)
              const pct = list.length ? Math.round((done / (list.length * 3)) * 100) : 0
              return (
                <div key={g} className="b-bar-row">
                  <span>กลุ่ม {g} <small className="mono muted">{list.length} คน</small></span>
                  <div className="b-bar"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
                  <b className="mono" style={{ textAlign: 'right' }}><CountUp value={pct} />%</b>
                </div>
              )
            })}
            <p className="muted small" style={{ margin: '4px 0 0' }}>ทั้งห้องผ่านแล้ว <CountUp value={totalPassed} /> จาก {active.length * 3} สถานี{running && round > 0 ? ` · รอบนี้เช็คอินแล้ว ${checkedNow}/${active.length} คน` : ''}</p>
          </div>

          <div className="panel">
            <h2>Exit Ticket</h2>
            {et.length === 0 ? <p className="muted">ยังไม่มีคนส่ง</p> : (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '4px 0 16px' }}>
                  <span className="mono b-big">{avg.toFixed(1)}</span>
                  <span className="muted small">/ {slots.length} คะแนนเฉลี่ย · ส่งแล้ว {et.length} คน</span>
                </div>
                {perQ.map(({ sl, pct }) => (
                  <div key={sl.label} className="b-q">
                    <div className="b-q-top"><span title={sl.qs.length > 1 ? `${sl.qs.length} แบบในคลังข้อสอบ` : sl.topic}>ข้อ {sl.label} · {sl.topic}</span><b className="mono">{pct}%</b></div>
                    <div className="b-bar green"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
                  </div>
                ))}
                <p className="muted small" style={{ margin: '4px 0 0' }}>% คือสัดส่วนคนที่ตอบถูกในแต่ละข้อ</p>
              </>
            )}
          </div>

          {balChecks.length > 0 && (
            <div className="panel">
              <h2>S1 เช็กความเข้าใจ</h2>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '4px 0 16px' }}>
                <span className="mono b-big">{balChecks.filter((c) => c.status === 'passed').length}</span>
                <span className="muted small">/ {balChecks.length} คนผ่านแล้ว (ถูก 3 จาก 4 ข้อ)</span>
              </div>
              {balQ.map((p) => (
                <div key={p.label} className="b-q">
                  <div className="b-q-top"><span>ข้อ {p.label} · {p.topic}</span><b className="mono">{p.pct ?? '–'}%</b></div>
                  <div className="b-bar green"><i style={{ transform: `scaleX(${(p.pct || 0) / 100})` }} /></div>
                </div>
              ))}
              <p className="muted small" style={{ margin: '4px 0 0' }}>ผลส่งครั้งล่าสุดของแต่ละคน ข้อไหนต่ำ สาธิตจอนั้นใน PhET ซ้ำให้กลุ่มถัดไป</p>
            </div>
          )}

          <ReviewPanel rows={reviewRows} sent={[bals.length, games.length, exits.length]} timedAvg={timedAvg} timedN={timedList.length} notYet={notYet} retried={retried} />
        </div>
      </section>

      {session && round > 0 && (
        <section className="b-sec">
          <div className="b-sec-head">
            <h2 className="b-h2">เส้นทางของแต่ละกลุ่ม</h2>
            <a className="btn" href="#status-table" onClick={(e) => { e.preventDefault(); document.getElementById('status-table')?.scrollIntoView({ behavior: 'smooth' }) }}>
              ดูรายคน
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 4l4 4 4-4" /></svg>
            </a>
          </div>
          <div className="panel" style={{ overflowX: 'auto' }}>
            <div className={'b-lanes' + (shift ? ' shifting' : '')}>
              <span style={{ gridArea: '1 / 1' }} />
              {running && <i key={shift?.id || 'band'} className={'b-lane-band' + (shift ? (shift.from ? ' glide' : ' drop') : '')} style={{ gridColumn: round + 1 }} aria-hidden="true" />}
              {[1, 2, 3].map((r) => (
                <span key={r} className="lbl" style={{ gridArea: `1 / ${r + 1}`, ...(r === round && running ? { color: 'var(--ink)' } : {}) }}>
                  รอบ {r}{r === round && running ? ' · ตอนนี้' : r < round ? ' · จบแล้ว' : startMs ? ` · ${clockAt(startMs + (r - round) * minutes * 60000)}` : ''}
                </span>
              ))}
              {[1, 2, 3].map((g) => {
                const members = active.filter((s) => s.group_no === g)
                return [
                  <div key={`n${g}`} className="b-lane-name" style={{ gridArea: `${g + 1} / 1` }}><b>กลุ่ม {g}</b><small className="mono">{members.length} คน</small></div>,
                  ...[1, 2, 3].map((r) => {
                    const st = expectedStation(g, r)
                    const passed = members.filter((s) => byKey[`${s.id}-${st}`]?.status === 'passed').length
                    const state = r < round || (r === round && !running) ? 'done' : r === round ? 'now' : 'next'
                    const label = state === 'next'
                      ? (running && startMs ? `เริ่ม ${clockAt(startMs + (r - round) * minutes * 60000)}` : 'ยังไม่ถึง')
                      : `ผ่าน ${passed}/${members.length}`
                    const moved = shift && (r === round ? ' arrive' : r === shift.from ? ' leave' : '')
                    return (
                      <div key={`${g}-${r}`} className={`b-seg ${state}${moved || ''}`} style={{ ...stVars(st), gridArea: `${g + 1} / ${r + 1}`, '--g': g - 1 }}>
                        {state === 'now' && <i className="fill" style={{ transform: `scaleX(${members.length ? passed / members.length : 0})` }} />}
                        <div className="b-seg-top"><b className="mono">S{st}</b><span>{label}</span></div>
                        <div className="b-seg-name">{BEE[st].short}</div>
                        {state === 'now' && <i className="now-line" style={{ left: `${roundPct}%` }} />}
                      </div>
                    )
                  }),
                ]
              })}
            </div>
            <div className="b-stats">
              <div><div className="lbl">ใช้เวลาเฉลี่ยต่อสถานี</div><b className="mono">{avgMs ? fmtDur(avgMs) : '–'}</b></div>
              <div><div className="lbl">ผ่านเร็วสุด</div><b className="mono">{fastest ? fmtDur(fastest.ms) : '–'} {fastest && <small>{nameOf[fastest.c.student_id]} · S{fastest.c.station_id}</small>}</b></div>
              <div><div className="lbl">ยังไม่ส่งหลักฐาน</div><b className="mono">{pending} <small>คน</small></b></div>
            </div>
          </div>
        </section>
      )}

      {detail && (
        <Detail detail={detail} session={session} checkin={byKey[`${detail.student.id}-${detail.stationId}`]}
          answers={answers} questions={questions} onClose={() => setDetail(null)} reload={reload} toast={toast} />
      )}
    </div>
  )
}

function GroupRows({ g, students, byKey, round, lateIds, onCell, passedCount }) {
  return (
    <>
      <tr className="g-row"><td colSpan={5}>กลุ่ม {g}{round > 0 && <span className="muted"> · รอบนี้อยู่ S{expectedStation(g, round)} {BEE[expectedStation(g, round)].short}</span>}</td></tr>
      {students.map((s) => (
        <tr key={s.id}>
          <td className="nm"><span className="mono">{s.number}</span>{s.name}</td>
          {[1, 2, 3].map((i) => {
            const c = byKey[`${s.id}-${i}`]
            const isLate = !c && lateIds.has(s.id) && expectedStation(s.group_no, round) === i
            const cls = c?.status === 'passed' ? 'pass' : c ? 'prog' : isLate ? 'late' : 'none'
            const text = c?.status === 'passed' ? (c.max_score ? `${c.score}/${c.max_score}` : <Check />) : c ? fmtTime(c.checked_in_at) : isLate ? 'ยังไม่เข้า' : ''
            return (
              <td key={i}>
                <button className={'b-cell ' + cls} style={stVars(i)} onClick={() => onCell(s, i)} aria-label={`${s.name} Station ${i}`}>{text}</button>
              </td>
            )
          })}
          <td className="mono tot">{passedCount(s)}/3</td>
        </tr>
      ))}
    </>
  )
}

function Detail({ detail, session, checkin, answers, questions, onClose, reload, toast }) {
  const { student, stationId } = detail
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const myAns = checkin ? answers.filter((a) => a.checkin_id === checkin.id) : []
  const dialog = useDialog(onClose)

  async function approve() {
    setBusy(true); setErr('')
    const now = new Date().toISOString()
    const res = checkin
      ? await supabase.from('checkins').update({ status: 'passed', approved_by_teacher: true, completed_at: checkin.completed_at || now }).eq('id', checkin.id)
      : await supabase.from('checkins').insert({
          session_id: session.id, student_id: student.id, station_id: stationId,
          round: roundFor(student.group_no, stationId), status: 'passed', approved_by_teacher: true,
          completed_at: now, evidence: 'ครูอนุมัติ',
        })
    setBusy(false)
    if (res.error) return setErr(errMsg(res.error))
    toast(`อนุมัติ ${student.name} ผ่าน S${stationId} แล้ว`)
    reload(); onClose()
  }
  async function reset() {
    setBusy(true); setErr('')
    const res = await supabase.from('checkins').delete().eq('id', checkin.id)
    setBusy(false)
    if (res.error) return setErr(errMsg(res.error))
    toast(`รีเซ็ต S${stationId} ของ ${student.name} แล้ว`)
    reload(); onClose()
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="detail-title" tabIndex={-1} ref={dialog}>
        <button className="x" onClick={onClose} aria-label="ปิด">×</button>
        <small className="mono" style={{ color: BEE[stationId].color, fontWeight: 600 }}>S{stationId} · {BEE[stationId].short}</small>
        <h2 id="detail-title">{student.number}. {student.name} <span className="muted">· กลุ่ม {student.group_no}</span></h2>
        {!checkin ? <p className="muted">ยังไม่ได้เช็คอินสถานีนี้</p> : (
          <dl className="dl">
            <dt>สถานะ</dt><dd>{checkin.status === 'passed' ? 'ผ่านแล้ว' : 'อยู่ในสถานี'}{checkin.approved_by_teacher && ' (ครูอนุมัติ)'}</dd>
            <dt>เวลาเข้า</dt><dd>{fmtTime(checkin.checked_in_at)} (รอบที่ {checkin.round})</dd>
            {checkin.completed_at && <><dt>เวลาผ่าน</dt><dd>{fmtTime(checkin.completed_at)}</dd></>}
            {checkin.details?.kind === 'game' || checkin.details?.kind === 'game_live' ? (
              <>
                <dt>ที่มา</dt><dd>{checkin.details.kind === 'game_live' ? 'เกมกำลังส่งผล (ยังไม่กดส่ง)' : checkin.details.source === 'auto' ? 'เกมส่งผลเอง' : 'นักเรียนกรอกเอง'}</dd>
                <dt>บทเรียนที่ผ่าน</dt><dd>{checkin.details.lessons?.length ? checkin.details.lessons.map((id) => GAME_LESSON_NAME[id] || id).join(', ') : '-'}</dd>
                {checkin.details.equation && <><dt>สมการที่แก้</dt><dd className="mono">{checkin.details.equation} ได้ x = {checkin.details.x} <Check size={14} /></dd></>}
                <dt>ผึ้งเร่งรีบ</dt><dd>{checkin.details.timed ?? '-'}{checkin.details.timed != null && ' ข้อ'}</dd>
                {checkin.details.kind === 'game' && <><dt>ยังไม่มั่นใจ</dt><dd>{UNSURE_NAME[checkin.details.unsure] || '-'}</dd></>}
              </>
            ) : checkin.details?.kind === 'balance' ? (
              <>
                <dt>สมการจากตาชั่ง</dt><dd className="mono">{checkin.details.equation} ได้ x = {checkin.details.x} <Check size={14} /></dd>
                <dt>สิ่งที่ทำ</dt><dd className="ev">{checkin.details.steps || '-'}</dd>
                <dt>ยังไม่มั่นใจ</dt><dd>{BAL_UNSURE_NAME[checkin.details.unsure] || '-'}</dd>
              </>
            ) : checkin.details?.kind === 'bal_check' ? (
              <>
                <dt>เช็กความเข้าใจ</dt><dd>{checkin.score}/{checkin.max_score}{checkin.status !== 'passed' && ` (ต้องถูก ${checkin.details.need} ข้อ)`}</dd>
                <dt>ส่งแล้ว</dt><dd>{checkin.details.attempts || 1} ครั้ง</dd>
                <dt>รายข้อ</dt><dd>
                  <ul className="bal-items">
                    {Object.entries(BAL_TOPIC).map(([label, topic]) => {
                      const ok = checkin.details.items?.[label]
                      return <li key={label} className={ok ? 'ok' : 'no'}>{ok ? <Check size={14} /> : <svg className="bal-no" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>} ข้อ {label} {topic}<span className="sr-only">{ok ? ' ถูก' : ' ยังผิด'}</span></li>
                    })}
                  </ul>
                </dd>
                {checkin.details.steps && <><dt>ขั้นที่เลือก (ข้อ 3)</dt><dd className="mono">{checkin.details.steps}</dd></>}
                <dt>ยังไม่มั่นใจ</dt><dd>{BAL_UNSURE_NAME[checkin.details.unsure] || '-'}</dd>
              </>
            ) : checkin.details?.kind === 'exit' ? (
              <>
                <dt>Exit Ticket</dt><dd>{checkin.score}/{checkin.max_score}{checkin.status !== 'passed' && ` (ต้องถูก ${checkin.details.need} ข้อ)`}</dd>
                <dt>ส่งแล้ว</dt><dd>{checkin.details.attempts || 1} ครั้ง</dd>
                <dt>ยังไม่มั่นใจ</dt><dd>{BAR_UNSURE_NAME[checkin.details.unsure] || '-'}</dd>
              </>
            ) : (
              <><dt>หลักฐาน</dt><dd className="ev">{checkin.evidence || '-'}</dd></>
            )}
          </dl>
        )}
        {myAns.length > 0 && (
          <ol className={"ans" + (questions.some((q) => q.label) ? " labeled" : "")}>
            {/* เฉพาะข้อที่นักเรียนคนนี้ได้ (แต่ละคนได้แบบไม่เหมือนกัน) */}
            {questions.filter((q) => myAns.some((x) => x.question_id === q.id)).map((q) => {
              const a = myAns.find((x) => x.question_id === q.id)
              return <li key={q.id} className={a?.is_correct ? 'ok' : 'bad'}>{q.label ? `${q.label}. ` : ''}{q.question}<br /><b>{!a ? '–' : q.kind === 'number' ? `${a.answer_text ?? '–'}${q.unit ? ` ${q.unit}` : ''}` : q.choices?.[a.answer_index]}</b> <span className="ans-tag">{a?.is_correct ? 'ถูก' : 'ผิด'}</span></li>
            })}
          </ol>
        )}
        {err && <div className="alert" role="alert">{err}</div>}
        {session && session.status !== 'ended' && (
          <div className="actions">
            {checkin?.status !== 'passed' && <button className="btn primary" disabled={busy} onClick={approve}>อนุมัติให้ผ่าน</button>}
            {checkin && <button className="btn danger" disabled={busy} onClick={reset}>รีเซ็ตสถานีนี้</button>}
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------

function StudentsView({ d, students, reload, pickRoom, toast }) {
  const room = d.room // null = ฐานข้อมูลห้องเดียวแบบเดิม
  const roomName = d.classroom?.name
  const [bulk, setBulk] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(s, patch) {
    const { error } = await supabase.from('students').update(patch).eq('id', s.id)
    if (error) setMsg(errMsg(error)); else reload()
  }
  async function remove(s) {
    const { error } = await supabase.from('students').delete().eq('id', s.id)
    if (error) setMsg(errMsg(error)); else reload()
  }
  const [confirmReplace, setConfirmReplace] = useState(false)
  const nextNo = Math.max(0, ...students.map((s) => s.number || 0)) + 1
  const sizesNow = [1, 2, 3].map((g) => students.filter((s) => s.active && s.group_no === g).length)
  const parse = (replace) => parseRoster(bulk, replace ? 1 : nextNo, replace || !students.length ? null : sizesNow)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const preview = useMemo(() => (bulk.trim() ? parse(confirmReplace) : null), [bulk, students, confirmReplace])
  async function importBulk(replace) {
    const p = parse(replace)
    if (!p.rows.length || p.errors.length) { setMsg(p.errors[0] || 'ยังไม่มีรายชื่อ'); return }
    if (replace && !confirmReplace) { setConfirmReplace(true); return }
    setBusy(true); setMsg('')
    if (replace) {
      // แทนที่เฉพาะรายชื่อของห้องนี้ ห้องอื่นไม่เกี่ยว
      const del = room != null
        ? await supabase.from('students').delete().eq('classroom_id', room)
        : await supabase.from('students').delete().gte('id', 0)
      if (del.error) { setBusy(false); setConfirmReplace(false); setMsg(errMsg(del.error)); return }
    }
    const { error } = await supabase.from('students').insert(room != null ? p.rows.map((r) => ({ ...r, classroom_id: room })) : p.rows)
    setBusy(false); setConfirmReplace(false)
    if (error) setMsg(errMsg(error)); else { setBulk(''); setMsg(`เพิ่ม ${p.rows.length} คนแล้ว · กลุ่ม 1–3: ${p.sizes.join(' / ')} คน`); reload() }
  }

  return (
    <section className="b-bottom">
      <div className="panel">
        <div className="b-panel-head"><h2>รายชื่อนักเรียน{roomName ? ` ${roomName}` : ''} ({students.length} คน)</h2></div>
        {students.length === 0 && <p className="muted">ยังไม่มีรายชื่อ{roomName ? `ของ ${roomName}` : ''} วางรายชื่อที่ช่องด้านขวาได้เลย</p>}
        <div className="scroll">
          <table className="roster">
            <thead><tr><th>เลขที่</th><th>ชื่อ</th><th>กลุ่ม</th><th>ใช้งาน</th><th></th></tr></thead>
            <tbody>
              {students.map((s) => <StudentRow key={s.id} s={s} onSave={save} onRemove={remove} />)}
            </tbody>
          </table>
        </div>
      </div>
      <div className="b-side">
        <div className="panel">
          <h2>เพิ่มหลายคนพร้อมกัน{roomName ? ` · ${roomName}` : ''}</h2>
          <p className="muted small">วางรายชื่อบรรทัดละ 1 คน (คัดลอกจาก Excel, Sheets หรือ LINE ได้) ใส่แค่ชื่อก็ได้ ระบบเรียงเลขที่และแบ่ง 3 กลุ่มให้เอง หรือใส่ <code>เลขที่,ชื่อ,กลุ่ม</code> เพื่อกำหนดเอง</p>
          <textarea rows={10} value={bulk} onChange={(e) => { setBulk(e.target.value); setConfirmReplace(false) }} aria-label="รายชื่อที่จะเพิ่ม" placeholder={'ด.ช.สมชาย ใจดี\nด.ญ.สมหญิง รักเรียน\n\nหรือ 1,ด.ช.สมชาย ใจดี,1'} />
          {preview && (preview.errors.length
            ? <div className="alert" role="alert">{preview.errors.join(' · ')}</div>
            : <div className="b-preview">
                <p><b>{preview.rows.length} คน</b> · {preview.fill ? 'เพิ่มเข้า' : ''}กลุ่ม 1–3: {preview.sizes.join(' / ')} คน{preview.fill ? ' (เติมกลุ่มที่คนน้อยก่อน)' : preview.auto ? ' (แบ่งกลุ่มให้ตามเลขที่)' : ''}</p>
                <ol>{preview.rows.slice(0, 6).map((r) => <li key={r.number}><span className="mono">{r.number}</span> {r.name} <small>กลุ่ม {r.group_no}</small></li>)}</ol>
                {preview.rows.length > 6 && <p className="muted small">และอีก {preview.rows.length - 6} คน</p>}
              </div>)}
          <div className="actions">
            <button className="btn primary" disabled={busy || !preview || preview.errors.length > 0} onClick={() => importBulk(false)}>เพิ่มต่อท้าย</button>
            {confirmReplace ? (
              <>
                <button className="btn danger" disabled={busy} onClick={() => importBulk(true)}>ยืนยัน ลบรายชื่อเดิม {students.length} คน</button>
                <button className="btn" onClick={() => setConfirmReplace(false)}>ยกเลิก</button>
              </>
            ) : (
              <button className="btn danger" disabled={busy || !preview || preview.errors.length > 0} onClick={() => importBulk(true)}>แทนที่รายชื่อทั้งหมด</button>
            )}
          </div>
          <p className="muted small">"แทนที่ทั้งหมด" จะลบรายชื่อเดิม{roomName ? `ของ ${roomName}` : ''}และผลเช็คอินของรายชื่อเดิมด้วย{roomName ? ' ห้องอื่นไม่เปลี่ยน' : ''}</p>
          {msg && <div className="alert info">{msg}</div>}
        </div>
        {room != null && <RoomSettings d={d} count={students.length} reload={reload} pickRoom={pickRoom} toast={toast} />}
      </div>
    </section>
  )
}

// เปลี่ยนชื่อห้อง / ลบห้อง (ลบได้เมื่อมีมากกว่า 1 ห้อง · รายชื่อและผลทุกคาบของห้องนั้นหายไปด้วย)
function RoomSettings({ d, count, reload, pickRoom, toast }) {
  const r = d.classroom
  const [name, setName] = useState(r?.name || '')
  const [ask, setAsk] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setName(r?.name || ''); setAsk(false); setMsg('') }, [r?.id, r?.name])
  if (!r) return null
  const live = d.session && d.session.status !== 'ended'
  async function rename(e) {
    e.preventDefault()
    const n = name.trim()
    if (!n || n === r.name) return
    if (d.classrooms.some((x) => x.id !== r.id && x.name === n)) { setMsg(`มีห้อง ${n} อยู่แล้ว`); return }
    setBusy(true)
    const { error } = await supabase.from('classrooms').update({ name: n }).eq('id', r.id)
    setBusy(false)
    if (error) setMsg(errMsg(error)); else { toast(`เปลี่ยนชื่อห้องเป็น ${n} แล้ว`); reload() }
  }
  async function remove() {
    setBusy(true)
    const { error } = await supabase.from('classrooms').delete().eq('id', r.id)
    setBusy(false); setAsk(false)
    if (error) { setMsg(errMsg(error)); return }
    toast(`ลบห้อง ${r.name} แล้ว`)
    pickRoom(d.classrooms.find((x) => x.id !== r.id)?.id ?? null)
  }
  return (
    <div className="panel">
      <h2>ห้อง {r.name}</h2>
      <form className="b-room-name" onSubmit={rename}>
        <input value={name} maxLength={40} onChange={(e) => { setName(e.target.value); setMsg('') }} aria-label="ชื่อห้อง" />
        <button className="btn small" disabled={busy || !name.trim() || name.trim() === r.name}>เปลี่ยนชื่อ</button>
      </form>
      {d.classrooms.length > 1 && (ask ? (
        <div className="actions">
          <span className="muted small">ลบห้อง {r.name} พร้อมรายชื่อ {count} คน และผลทุกคาบของห้องนี้? ย้อนกลับไม่ได้</span>
          <button className="btn danger small" disabled={busy} onClick={remove}>ยืนยันลบห้อง</button>
          <button className="btn small" onClick={() => setAsk(false)}>ยกเลิก</button>
        </div>
      ) : (
        <button className="btn ghost small" disabled={live} onClick={() => setAsk(true)} title={live ? 'จบคาบของห้องนี้ก่อน' : undefined}>ลบห้องนี้</button>
      ))}
      {msg && <div className="alert" role="alert">{msg}</div>}
    </div>
  )
}

function StudentRow({ s, onSave, onRemove }) {
  const [v, setV] = useState({ number: s.number, name: s.name, group_no: s.group_no })
  const [ask, setAsk] = useState(false)
  useEffect(() => setV({ number: s.number, name: s.name, group_no: s.group_no }), [s.number, s.name, s.group_no])
  const dirty = v.number !== s.number || v.name !== s.name || v.group_no !== s.group_no
  return (
    <tr>
      <td><input className="sm" type="number" value={v.number} onChange={(e) => setV({ ...v, number: Number(e.target.value) })} aria-label="เลขที่" /></td>
      <td><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} aria-label="ชื่อ" /></td>
      <td>
        <select value={v.group_no} onChange={(e) => setV({ ...v, group_no: Number(e.target.value) })} aria-label="กลุ่ม">
          {[1, 2, 3].map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </td>
      <td><input type="checkbox" checked={s.active} onChange={(e) => onSave(s, { active: e.target.checked })} aria-label="ใช้งาน" /></td>
      <td className="row-actions">
        {dirty && <button className="btn small primary" onClick={() => onSave(s, v)}>บันทึก</button>}
        {ask
          ? <><button className="btn small danger" onClick={() => onRemove(s)}>ลบ</button><button className="btn small" onClick={() => setAsk(false)}>ยกเลิก</button></>
          : <button className="btn small" onClick={() => setAsk(true)}>ลบ</button>}
      </td>
    </tr>
  )
}

// แผง "ใครต้องการครูตอนนี้": เรียงด่วนก่อน · กด "รับทราบ" เพื่อซ่อน (จะกลับมาเองเมื่อสถานะของคนนั้นเปลี่ยน)
const NEED_LIMIT = 6

// คนที่ยังไม่เข้าสถานีเดียวกัน (กลุ่มเดียวกันในรอบนี้) รวมเป็นการ์ดเดียว: ครูเดินไปตามทั้งกลุ่มทีเดียว
function groupLate(items) {
  const out = [], late = {}
  items.forEach((it) => {
    if (it.kind !== 'late') return out.push(it)
    if (late[it.stationId]) return late[it.stationId].members.push(it)
    late[it.stationId] = { ...it, members: [it] }
    out.push(late[it.stationId])
  })
  return out.map((it) => {
    if (!it.members || it.members.length < 2) return it.members ? it.members[0] : it
    const names = it.members.map((m) => m.student.name)
    return { ...it, id: `late-${it.stationId}`, student: null, badge: String(names.length),
      title: `${names.join(', ')} ยังไม่เข้า S${it.stationId}`, tag: null,
      sub: `กลุ่ม ${it.group} · ${it.sub}` }
  })
}
function NeedsPanel({ sessionId, items, total, onOpen }) {
  const [hidden, setHidden] = useLocal(`src_needs_${sessionId}`, {})
  const [all, setAll] = useState(false)
  const shown = items.filter((it) => hidden[it.id] !== it.sig)
  const muted = items.length - shown.length
  const people = new Set(items.filter((it) => it.student).map((it) => it.student.id)).size
  const fine = Math.max(0, total - people)
  const cards = groupLate(shown)
  const list = all ? cards : cards.slice(0, NEED_LIMIT)
  const count = shown.filter((it) => it.level !== 'info').length

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, '')
    document.title = count ? `(${count}) ${base}` : base
    return () => { document.title = base }
  }, [count])

  return (
    <section className="panel b-needs" aria-labelledby="needs-h">
      <div className="b-needs-head">
        <h2 id="needs-h">ใครต้องการครูตอนนี้</h2>
        <span className="lbl">เรียงตามความเร่งด่วน · อัปเดตเอง</span>
      </div>
      {shown.length === 0 ? (
        <div className="b-needs-empty">
          <Bee mood="happy" size={56} />
          <p><b>ตอนนี้ยังไม่มีใครต้องการครู</b><span>ทุกคนอยู่ในสถานีของตัวเองและยังไม่ติดอะไร</span></p>
        </div>
      ) : (
        <ul className="b-needs-list">
          {list.map((it) => (
            <li key={it.id} className={'b-need ' + it.level}>
              <span className="b-need-hex" aria-hidden="true">{it.badge}</span>
              <div className="b-need-txt">
                <b>{it.title}</b>
                {needMeta(it) && <span>{needMeta(it)}</span>}
              </div>
              <div className="b-need-act">
                {it.student && <button className="btn small" onClick={() => onOpen(it)}>ดู / อนุมัติ</button>}
                <button className="btn small ghost" onClick={() => setHidden({ ...hidden, ...Object.fromEntries((it.members || [it]).map((m) => [m.id, m.sig])) })} aria-label={`รับทราบ: ${it.title}`}>รับทราบ</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="b-needs-foot">
        {cards.length > NEED_LIMIT && <button className="link" onClick={() => setAll(!all)}>{all ? 'ย่อรายการ' : `ดูอีก ${cards.length - NEED_LIMIT} รายการ`}</button>}
        {fine > 0 && <span className="muted">อีก {fine} คนเรียบร้อยดี ไม่ต้องทำอะไร</span>}
        {muted > 0 && <button className="link" onClick={() => setHidden({})}>แสดงที่รับทราบแล้ว ({muted})</button>}
      </div>
    </section>
  )
}

// แผง "ต้องทบทวนท้ายคาบ": รวมเรื่องที่ยังไม่มั่นใจของ S1 ตาชั่ง · S2 เกม · S3 ขั้นบาร์โมเดล ไว้ที่เดียว
const REVIEW_TOP = 4
function ReviewPanel({ rows, sent, timedAvg, timedN, notYet, retried }) {
  const [all, setAll] = useState(false)
  const max = Math.max(1, ...rows.map((r) => r.n))
  const total = sent[0] + sent[1] + sent[2]
  const list = all ? rows : rows.slice(0, REVIEW_TOP)
  const notes = [
    sent.some(Boolean) && `ส่งแล้ว ${[1, 2, 3].filter((i) => sent[i - 1]).map((i) => `S${i} ${sent[i - 1]} คน`).join(' · ')}`,
    timedAvg !== null && `ผึ้งเร่งรีบเฉลี่ย ${+timedAvg.toFixed(1)} ข้อ (${timedN} คนเล่น)`,
    notYet > 0 && `Exit Ticket ยังไม่ผ่าน ${notYet} คน${retried ? ` · ส่งใหม่ ${retried} คน` : ''}`,
  ].filter(Boolean)
  return (
    <div className="panel b-review">
      <h2>ต้องทบทวนท้ายคาบ</h2>
      {total === 0 ? <p className="muted">นักเรียนจะเลือกเรื่องที่ยังไม่มั่นใจตอนส่งหลักฐาน สรุปจะขึ้นที่นี่</p>
        : rows.length === 0 ? <p className="muted">ทุกคนที่ส่งแล้วบอกว่ามั่นใจทุกเรื่อง</p> : (
          <ol className="b-review-list">
            {list.map((r) => (
              <li key={`${r.st}-${r.id}`} style={stVars(r.st)}>
                <div className="b-q-top"><span><b className="b-review-st">S{r.st}</b>{r.name}</span><b className="mono">{r.n} คน</b></div>
                <div className="b-bar"><i style={{ transform: `scaleX(${r.n / max})` }} /></div>
              </li>
            ))}
          </ol>
        )}
      {rows.length > REVIEW_TOP && <button className="link" onClick={() => setAll(!all)}>{all ? 'ย่อ' : `ดูอีก ${rows.length - REVIEW_TOP} เรื่อง`}</button>}
      {notes.length > 0 && <p className="muted small b-review-notes">{notes.join(' · ')}</p>}
    </div>
  )
}

// ---------------------------------------------------------------------
// สรุปหลังคาบ: ใครต้องตามต่อ และคาบหน้าควรสอนซ่อมเรื่องอะไรให้ใคร
// ---------------------------------------------------------------------
// โต๊ะ S1: ครูยืนนำอภิปรายที่ Station 1 เปิดบนมือถือ เห็นเฉพาะกลุ่มตรงหน้า

const ROW_STATE = { none: 'ยังไม่เช็คอิน', in: 'กำลังทำ', passed: 'ส่งแล้ว', approved: 'ครูอนุมัติ' }

function TableView({ d, reload, toast }) {
  const { session, students, checkins, codes, questions, answers } = d
  const now = useNow()
  const running = session?.status === 'running'
  const round = session?.current_round || 0
  const atTable = groupAtS1(round, running)
  const [pick, setPick] = useState(null)
  const group = pick || atTable || 1
  const [detail, setDetail] = useState(null)
  const t = useMemo(() => stationTable({ students, checkins, group }), [students, checkins, group])

  if (!session) return <section className="panel"><h1 className="b-h1">โต๊ะ S1</h1><p className="muted">ยังไม่มีคาบเรียน เริ่มคาบจากหน้าภาพรวมก่อน</p></section>

  const minutes = session.round_minutes || 15
  const startMs = session.round_started_at ? new Date(session.round_started_at).getTime() : null
  const remaining = running && startMs ? Math.max(0, startMs + minutes * 60000 - now) : null
  const code = codes.find((k) => k.station_id === 1 && k.round === round)?.code
  const isNow = group === atTable
  const byKey = Object.fromEntries(checkins.map((c) => [`${c.student_id}-${c.station_id}`, c]))

  return (
    <div className="b-sum b-t1" style={stVars(1)}>
      <section className="b-t1-hero">
        <div>
          <span className="lbl">{isNow ? `รอบที่ ${round} · กลุ่มที่อยู่ที่โต๊ะตอนนี้` : atTable ? `ตอนนี้กลุ่ม ${atTable} อยู่ที่โต๊ะ · กำลังดูกลุ่ม ${group}` : `ดูย้อนหลัง · กลุ่ม ${group}`}</span>
          <h1 className="b-h1"><StationHex color={BEE[1].color} size={30} id={1} /> กลุ่ม {group} ที่ S1</h1>
          <p className={'b-finding' + (t.passed < t.total ? ' warn' : '')}>
            ส่งแล้ว <b className="mono">{t.passed}</b> จาก <b className="mono">{t.total}</b> คน
            {t.inside ? ` · กำลังทำ ${t.inside}` : ''}{t.none ? ` · ยังไม่เช็คอิน ${t.none}` : ''}
          </p>
        </div>
        {isNow && (
          <div className="b-t1-clock">
            {remaining !== null && <div><small>เหลือเวลา</small><b className="mono">{fmtClock(remaining)}</b></div>}
            {code && <div><small>รหัส S1 รอบนี้</small><b className="mono">{code}</b></div>}
          </div>
        )}
      </section>

      <div className="b-t1-groups" role="group" aria-label="เลือกกลุ่ม">
        {[1, 2, 3].map((g) => (
          <button key={g} className={'gl-chip' + (g === group ? ' on' : '')} aria-pressed={g === group} onClick={() => setPick(g === atTable ? null : g)}>
            กลุ่ม {g}{g === atTable ? ' · ตอนนี้' : ''}
          </button>
        ))}
      </div>

      <div className="b-sum-grid">
        <section className="panel">
          <div className="b-panel-head"><h2>สมาชิก</h2><span className="lbl">แตะชื่อเพื่อดูหรืออนุมัติ</span></div>
          <ul className="b-sum-list b-t1-rows">
            {t.rows.map((r) => (
              <li key={r.student.id}>
                <button className="b-t1-row" onClick={() => setDetail({ student: r.student, stationId: 1 })}>
                  <span className="b-sum-who"><span className="mono muted">{r.student.number}</span> {r.student.name}</span>
                  <span className={'b-sum-tag ' + (r.state === 'none' ? 'none' : '')}>{ROW_STATE[r.state]}</span>
                  {r.bal && <span className="b-t1-eq mono">{r.bal.equation} <small>x = {r.bal.x}</small></span>}
                  {r.chk && <span className="b-t1-eq">เช็กความเข้าใจ {r.checkin.score}/{r.checkin.max_score}{r.chk.wrong?.length ? ` · พลาดข้อ ${r.chk.wrong.join(', ')}` : ''}</span>}
                  {r.evidence && <span className="b-t1-eq">{r.evidence}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <div className="b-panel-head"><h2>ถามกลุ่มนี้ต่อ</h2><span className="lbl">{t.fromGroup ? 'จากเรื่องที่กลุ่มบอกว่ายังไม่มั่นใจ' : 'ยังไม่มีใครส่ง เริ่มจากคำถามพื้นฐาน'}</span></div>
          <ul className="b-sum-list">
            {t.prompts.map((u) => (
              <li key={u.id} className="b-sum-topic">
                {t.fromGroup && <span className="b-sum-n mono">{u.who.length}</span>}
                <span className="b-sum-txt">
                  <b>{u.name}</b>
                  {u.who.length > 0 && <small>{u.who.map((s) => s.name).join(', ')}</small>}
                  {u.prompts.map((q) => <span key={q}>“{q}”</span>)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {(t.sent > 0 || t.equations.length === 0) && (
        <section className="panel">
          <div className="b-panel-head"><h2>ข้อที่กลุ่มยังพลาด</h2><span className="lbl">เช็กความเข้าใจ 4 ข้อ ผลส่งครั้งล่าสุด</span></div>
          {t.sent === 0 ? <p className="muted">ยังไม่มีใครในกลุ่มนี้ส่งเช็กความเข้าใจ</p> : (
            <ul className="b-sum-list">
              {t.items.map((it) => (
                <li key={it.label} className="b-sum-topic">
                  <span className={'b-sum-n mono' + (it.wrong.length ? '' : ' zero')}>{it.wrong.length}</span>
                  <span className="b-sum-txt">
                    <b>ข้อ {it.label} {it.topic}</b>
                    <small>{it.wrong.length ? `ยังพลาด: ${it.wrong.map((s) => s.name).join(', ')}` : `ถูกทุกคนที่ส่ง (${it.n} คน)`}</small>
                    {it.wrong.length > 0 && <span>{it.demo}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {t.equations.length > 0 && <section className="panel">
        <div className="b-panel-head"><h2>สมการที่กลุ่มเขียน</h2><span className="lbl">ชวนเทียบกัน: ตาชั่งเดียวกันเขียนได้หลายแบบไหม</span></div>
        {t.equations.length > 1 && (
          <p className="b-sum-note">
            {new Set(t.equations.map((e) => String(e.x).trim())).size === 1
              ? `เขียนต่างกัน ${t.equations.length} แบบ แต่ได้ x = ${t.equations[0].x} เหมือนกัน ลองถามว่าทำไมสมการทุกแบบนี้บอกตาชั่งเดียวกัน`
              : `เขียนได้ ${t.equations.length} แบบ และได้ค่า x ไม่เท่ากัน ลองให้แต่ละคนแทนค่า x ของเพื่อนลงในสมการของตัวเอง`}
          </p>
        )}
        {t.equations.length === 0 ? <p className="muted">ยังไม่มีใครส่งสมการจากตาชั่ง</p> : (
          <ul className="b-sum-list">
            {t.equations.map((e) => (
              <li key={e.eq} className="b-t1-eqrow">
                <span className="b-t1-big mono">{e.eq} <small>x = {e.x}</small></span>
                <span className="muted small">{e.who.map((s) => s.name).join(', ')}</span>
                {e.steps.map((st) => <span key={st.student.id} className="b-t1-step"><b>{st.student.name}:</b> {st.text}</span>)}
              </li>
            ))}
          </ul>
        )}
      </section>}

      {detail && (
        <Detail detail={detail} session={session} checkin={byKey[`${detail.student.id}-1`]}
          answers={answers} questions={questions} onClose={() => setDetail(null)} reload={reload} toast={toast} />
      )}
    </div>
  )
}

const sessionTitle = (s) => `${s.title || 'Station Rotation'} · ${new Date(s.created_at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}`

// รายการคาบล่าสุด ไว้เลือกดูสรุปคาบก่อน ๆ (โหลดใหม่เมื่อเริ่มคาบใหม่)
function useSessionList(latestId, room) {
  const [list, setList] = useState([])
  useEffect(() => {
    let live = true
    let q = supabase.from('class_sessions').select('id, title, created_at, status').order('created_at', { ascending: false }).limit(30)
    if (room != null) q = q.eq('classroom_id', room)
    q.then(({ data }) => { if (live && data) setList(data) })
    return () => { live = false }
  }, [latestId, room])
  return list
}

function SummaryView({ d, toast }) {
  const list = useSessionList(d.session?.id, d.room)
  const [pick, setPick] = useState(null) // null = คาบล่าสุด
  const [past, setPast] = useState(null) // { session, checkins, answers } ของคาบที่เลือก
  const [pastErr, setPastErr] = useState('')
  const viewing = pick && pick !== d.session?.id ? pick : null
  useEffect(() => {
    if (!viewing) { setPast(null); setPastErr(''); return }
    let live = true
    setPast(null); setPastErr('')
    Promise.all([supabase.from('class_sessions').select('*').eq('id', viewing).single(), loadSession(viewing)]).then(([s, r]) => {
      if (!live) return
      if (s.error || r.error) return setPastErr(errMsg(s.error || r.error))
      setPast({ session: s.data, checkins: r.checkins, answers: r.answers })
    })
    return () => { live = false }
  }, [viewing])

  const src = viewing ? past : d
  const { students, questions } = d
  const session = src?.session, checkins = src?.checkins, answers = src?.answers
  const sum = useMemo(() => (session ? sessionSummary({ students, checkins, questions, answers, session }) : null), [students, checkins, questions, answers, session])

  const picker = list.length > 1 && (
    <label className="b-sum-pick no-print">
      <span>ดูคาบ</span>
      <select value={viewing || d.session?.id || ''} onChange={(e) => setPick(e.target.value === String(d.session?.id) ? null : e.target.value)}>
        {list.map((s) => (
          <option key={s.id} value={s.id}>{sessionTitle(s)}{s.id === d.session?.id ? (s.status === 'ended' ? ' (ล่าสุด)' : ' (กำลังสอน)') : ''}</option>
        ))}
      </select>
    </label>
  )
  if (viewing && !past) return (
    <div className="b-sum">{picker}{pastErr ? <div className="alert">โหลดคาบนี้ไม่ได้: {pastErr}</div> : <Skeleton className="panel" rows={[60, 100, 100]} />}</div>
  )
  if (!session) return <section className="panel"><h1 className="b-h1">สรุปหลังคาบ</h1><p className="muted">ยังไม่มีคาบเรียน เริ่มคาบจากหน้าภาพรวมก่อน</p></section>
  const title = sessionTitle(session)
  const running = session.status !== 'ended'
  async function copy() {
    try { await navigator.clipboard.writeText(summaryText(sum, title)); toast('คัดลอกสรุปแล้ว วางใน LINE หรือบันทึกหลังสอนได้เลย') }
    catch { toast('คัดลอกไม่ได้ ลองกดพิมพ์แทน', 'warn') }
  }
  const pct = sum.total ? Math.round((sum.complete / sum.total) * 100) : 0
  return (
    <div className="b-sum">
      {picker}
      {viewing && <p className="b-sum-past no-print">กำลังดูคาบก่อนหน้า · ใช้รายชื่อนักเรียนปัจจุบันของห้องนี้ (คนที่ลบออกไปแล้วจะไม่แสดง) <button type="button" className="btn small" onClick={() => setPick(null)}>กลับไปคาบล่าสุด</button></p>}
      <section className="b-sum-hero">
        <div>
          <span className="lbl">{title}{running ? ' · คาบยังไม่จบ ตัวเลขยังเปลี่ยนได้' : ''}</span>
          <h1 className="b-h1">ผ่านครบ 3 สถานี <span className="mono">{sum.complete}</span> จาก <span className="mono">{sum.total}</span> คน</h1>
          <p className={'b-finding' + (sum.follow.length ? ' warn' : '')}>
            {sum.follow.length ? `ต้องตามต่อ ${sum.follow.length} คน` : 'ทุกคนผ่านครบ ไม่มีใครต้องตามต่อ'}
            {sum.reteach.length ? ` · สอนซ่อม ${sum.reteach.length} เรื่อง` : ''}
          </p>
          <div className="b-track"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
        </div>
        <div className="b-actions no-print">
          <button className="btn primary" onClick={copy}>คัดลอกสรุป</button>
          <button className="btn" onClick={() => window.print()}>พิมพ์</button>
        </div>
      </section>

      <div className="b-sum-grid">
        <section className="panel">
          <div className="b-panel-head"><h2>ต้องตามต่อ</h2><span className="lbl">{running ? 'นับเฉพาะสถานีที่ถึงรอบแล้ว · ' : ''}{sum.follow.length} คน</span></div>
          {sum.follow.length === 0 ? <p className="muted">ไม่มี ทุกคนผ่านครบทั้ง 3 สถานี</p> : (
            <ul className="b-sum-list">
              {sum.follow.map(({ student: s, missing }) => (
                <li key={s.id}>
                  <span className="b-sum-who"><span className="mono muted">{s.number}</span> {s.name} <small className="muted">กลุ่ม {s.group_no}</small></span>
                  <span className="b-sum-tags">
                    {missing.map((m) => (
                      <span key={m.st} className={'b-sum-tag ' + m.state} style={stVars(m.st)}>
                        S{m.st} {m.state === 'none' ? 'ไม่ได้เข้า' : 'ยังไม่ผ่าน'}{m.note ? ` · ${m.note}` : ''}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {sum.approved.length > 0 && (
            <p className="b-sum-note">ครูอนุมัติแทน (ควรดูงานอีกครั้ง): {sum.approved.map((a) => `${a.student.name} S${a.st}`).join(', ')}</p>
          )}
        </section>

        <section className="panel">
          <div className="b-panel-head"><h2>สอนซ่อมคาบหน้า</h2><span className="lbl">เรียงจากคนมากไปน้อย</span></div>
          {sum.reteach.length === 0 ? <p className="muted">ยังไม่มีเรื่องที่นักเรียนบอกว่าไม่มั่นใจ หรือข้อที่ยังตอบผิด</p> : (
            <ul className="b-sum-list">
              {sum.reteach.map((r) => (
                <li key={r.id} className="b-sum-topic">
                  <span className="b-sum-n mono">{r.who.length}</span>
                  <span className="b-sum-txt">
                    <b>{r.title}</b>
                    <small>{r.from}</small>
                    <span>{r.who.map((x) => x.name).join(', ')}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="b-sum-grid">
        <section className="panel">
          <div className="b-panel-head"><h2>Exit Ticket รายข้อ</h2><span className="lbl">ตอบถูก (คำตอบล่าสุดของแต่ละคน)</span></div>
          {sum.perQ.every((p) => !p.n) ? <p className="muted">ยังไม่มีคนส่ง Exit Ticket</p> : sum.perQ.map((p) => (
            <div key={p.label} className="b-q">
              <div className="b-q-top"><span><b>ข้อ {p.label}</b> {p.topic}</span><b className="mono">{p.pct ?? '–'}%</b></div>
              <div className={'b-bar' + (p.pct >= 70 ? ' green' : '')}><i style={{ transform: `scaleX(${(p.pct || 0) / 100})` }} /></div>
            </div>
          ))}
          {sum.balQ.some((p) => p.n) && (
            <>
              <h3 className="b-sum-sub">S1 เช็กความเข้าใจจากตาชั่ง</h3>
              {sum.balQ.map((p) => (
                <div key={p.label} className="b-q">
                  <div className="b-q-top"><span><b>ข้อ {p.label}</b> {p.topic}</span><b className="mono">{p.pct ?? '–'}%</b></div>
                  <div className={'b-bar' + (p.pct >= 70 ? ' green' : '')}><i style={{ transform: `scaleX(${(p.pct || 0) / 100})` }} /></div>
                </div>
              ))}
            </>
          )}
        </section>
        <section className="panel">
          <div className="b-panel-head"><h2>เวลาเฉลี่ยต่อสถานี</h2><span className="lbl">นับจากเช็คอินถึงผ่าน</span></div>
          <div className="b-sum-time">
            {sum.time.map((t) => (
              <div key={t.st} style={stVars(t.st)}>
                <span className="b-st-tag mono"><StationHex color={BEE[t.st].color} id={t.st} />S{t.st}</span>
                {t.avg === null ? <span className="muted">ยังไม่มีคนผ่าน</span> : <b className="mono">{t.avg.toFixed(1)}<small> นาที</small></b>}
                {t.n > 0 && <small className="muted">เฉลี่ยจาก {t.n} คน</small>}
              </div>
            ))}
          </div>
          <p className="muted small" style={{ margin: '12px 0 0' }}>สถานีที่ใช้เวลาเกินรอบ ({session.round_minutes} นาที) อาจต้องลดงานหรือเพิ่มตัวช่วย</p>
        </section>
      </div>
    </div>
  )
}

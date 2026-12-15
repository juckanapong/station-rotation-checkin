import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, errMsg, advanceIfDue } from '../supabase'
import { THEME, expectedStation, roundFor, fmtClock, fmtTime, ALERT_AFTER_MIN } from '../config'
import { useNow } from '../hooks'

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

  if (session === undefined) return <p className="wrap muted">กำลังโหลด...</p>
  if (!session) return <Login />
  if (isTeacher === null) return <p className="wrap muted">กำลังตรวจสิทธิ์...</p>
  if (!isTeacher) {
    return (
      <div className="wrap narrow">
        <h1 className="title">บัญชีนี้ไม่มีสิทธิ์ครู</h1>
        <p>เพิ่มอีเมล <b>{session.user.email}</b> ในตาราง <code>teachers</code> ของ Supabase ก่อน</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
      </div>
    )
  }
  return <Dashboard email={session.user.email} />
}

function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
    setBusy(false)
    if (error) setErr(errMsg(error))
  }
  return (
    <div className="wrap narrow">
      <form className="card" onSubmit={submit}>
        <h1 className="title">เข้าสู่ระบบครู</h1>
        <label className="field">อีเมล<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        <label className="field">รหัสผ่าน<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
        {err && <div className="alert">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}</button>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------

function useTeacherData() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const timer = useRef(null)

  const load = useCallback(async () => {
    const [ses, stu, sta, q] = await Promise.all([
      supabase.from('class_sessions').select('*').order('created_at', { ascending: false }).limit(1),
      supabase.from('students').select('*').order('group_no').order('number'),
      supabase.from('stations').select('*').order('id'),
      supabase.from('exit_ticket_questions').select('*').eq('active', true).order('position'),
    ])
    const e = ses.error || stu.error || sta.error || q.error
    if (e) { setErr(errMsg(e)); return }
    const session = ses.data[0] || null
    let checkins = [], codes = [], answers = []
    if (session) {
      const [c, k] = await Promise.all([
        supabase.from('checkins').select('*').eq('session_id', session.id),
        supabase.from('station_codes').select('*').eq('session_id', session.id),
      ])
      if (c.error || k.error) { setErr(errMsg(c.error || k.error)); return }
      checkins = c.data; codes = k.data
      const ids = checkins.map((x) => x.id)
      if (ids.length) {
        const a = await supabase.from('exit_ticket_answers').select('*').in('checkin_id', ids)
        if (!a.error) answers = a.data
      }
    }
    setErr('')
    setD({ session, students: stu.data, stations: sta.data, questions: q.data, checkins, codes, answers })
  }, [])

  const reloadSoon = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(load, 300)
  }, [load])

  useEffect(() => {
    load()
    const ch = supabase.channel('teacher-dashboard')
    ;['checkins', 'class_sessions', 'station_codes', 'students'].forEach((table) =>
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, reloadSoon))
    ch.subscribe()
    const poll = setInterval(load, 15000) // สำรองกรณี realtime หลุด
    return () => { supabase.removeChannel(ch); clearInterval(poll); clearTimeout(timer.current) }
  }, [load, reloadSoon])

  return { d, err, reload: load }
}

function Dashboard({ email }) {
  const { d, err, reload } = useTeacherData()
  const [tab, setTab] = useState('dash')

  return (
    <div className="teacher">
      <header className="t-head">
        <div className="t-head-in">
          <h1>Station Rotation · Dashboard ครู</h1>
          <nav className="tabs">
            <button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>Dashboard</button>
            <button className={tab === 'students' ? 'on' : ''} onClick={() => setTab('students')}>รายชื่อนักเรียน</button>
            <Link to="/qr">QR Code</Link>
          </nav>
          <div className="t-user">
            <span>{email}</span>
            <button className="link light" onClick={() => supabase.auth.signOut()}>ออกจากระบบ</button>
          </div>
        </div>
      </header>
      <main className="wrap wide">
        {err && <div className="alert">{err}</div>}
        {!d ? <p className="muted">กำลังโหลดข้อมูล...</p>
          : tab === 'dash' ? <DashView d={d} reload={reload} />
          : <StudentsView students={d.students} reload={reload} />}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------

function DashView({ d, reload }) {
  const { session, students, stations, checkins, codes, questions, answers } = d
  const now = useNow()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ask, setAsk] = useState(null) // ยืนยันการกระทำ
  const [detail, setDetail] = useState(null) // { student, stationId }

  const active = students.filter((s) => s.active)
  const byKey = useMemo(() => {
    const m = {}
    checkins.forEach((c) => { m[`${c.student_id}-${c.station_id}`] = c })
    return m
  }, [checkins])

  const running = session && session.status === 'running'
  const round = session?.current_round || 0
  const endsAt = session?.round_started_at ? new Date(session.round_started_at).getTime() + session.round_minutes * 60000 : null
  const remaining = endsAt ? endsAt - now : null
  const elapsedMin = session?.round_started_at ? (now - new Date(session.round_started_at).getTime()) / 60000 : 0
  const timeUp = running && remaining !== null && remaining <= 0

  // หมดเวลารอบ 1–2 → เปลี่ยนรอบอัตโนมัติ (ลองซ้ำทุก 3 วินาทีจนกว่าจะเปลี่ยนสำเร็จ)
  useEffect(() => {
    if (timeUp && round < 3) advanceIfDue(session, now).then((ok) => ok && reload())
  }, [timeUp, round, session, now, reload])

  async function run(fn) {
    setBusy(true); setMsg(''); setAsk(null)
    const { error } = await fn()
    setBusy(false)
    if (error) setMsg(errMsg(error))
    reload()
  }
  const newSession = () => run(() => supabase.rpc('teacher_new_session', { p_title: null }))
  const nextRound = () => run(() => supabase.rpc('teacher_next_round', { p_session_id: session.id }))
  const endSession = () => run(() => supabase.rpc('teacher_end_session', { p_session_id: session.id }))

  // แจ้งเตือน: นักเรียนที่ยังไม่เช็คอินสถานีของรอบนี้ หลังเริ่มรอบไปแล้ว ALERT_AFTER_MIN นาที
  const late = running && elapsedMin >= ALERT_AFTER_MIN
    ? active.filter((s) => !byKey[`${s.id}-${expectedStation(s.group_no, round)}`])
    : []

  const passedCount = (s) => [1, 2, 3].filter((i) => byKey[`${s.id}-${i}`]?.status === 'passed').length
  const totalPassed = active.reduce((n, s) => n + passedCount(s), 0)

  // สถิติ Exit Ticket
  const et = checkins.filter((c) => c.station_id === 3 && c.max_score)
  const avg = et.length ? et.reduce((n, c) => n + c.score, 0) / et.length : null
  const perQ = questions.map((q) => {
    const a = answers.filter((x) => x.question_id === q.id)
    return { q, n: a.length, correct: a.filter((x) => x.is_correct).length }
  })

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
    a.download = `station-rotation-${new Date().toLocaleDateString('sv-SE')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      {/* แถบควบคุมคาบ */}
      <section className="control">
        <div>
          <small className="muted">{session ? session.title : 'ยังไม่มีคาบเรียน'}</small>
          <div className="round-line">
            {session?.status === 'ended' ? <b>จบคาบแล้ว</b>
              : round === 0 ? <b>รอเริ่มรอบที่ 1</b>
              : <b>รอบที่ {round}/3</b>}
            {running && <span className={'clock' + (timeUp ? ' over' : '')}>{fmtClock(remaining)}</span>}
          </div>
          {timeUp && (round < 3
            ? <small className="muted">กำลังเปลี่ยนเป็นรอบที่ {round + 1}...</small>
            : <small className="over">ครบ 3 รอบแล้ว กด "จบคาบ" เมื่อพร้อม</small>)}
          {running && round < 3 && !timeUp && <small className="muted">หมดเวลาแล้วจะเริ่มรอบที่ {round + 1} อัตโนมัติ</small>}
        </div>
        <div className="actions">
          {(!session || session.status === 'ended') && <button className="btn primary" disabled={busy} onClick={newSession}>เริ่มคาบใหม่</button>}
          {session && session.status !== 'ended' && round < 3 && (
            <button className="btn primary" disabled={busy} onClick={nextRound}>{round === 0 ? 'เริ่มรอบที่ 1' : `เริ่มรอบที่ ${round + 1}`}</button>
          )}
          {session && session.status !== 'ended' && (
            ask === 'end'
              ? <><span className="muted">ยืนยันจบคาบ?</span><button className="btn danger" onClick={endSession}>จบคาบ</button><button className="btn" onClick={() => setAsk(null)}>ยกเลิก</button></>
              : <button className="btn" disabled={busy} onClick={() => setAsk('end')}>จบคาบ</button>
          )}
          {session && session.status === 'ended' && null}
          <button className="btn" onClick={exportCsv} disabled={!session}>ดาวน์โหลด CSV</button>
        </div>
        {msg && <div className="alert">{msg}</div>}
      </section>

      {/* สถานี + รหัสรอบนี้ */}
      <section className="st-cards">
        {stations.map((st) => {
          const code = codes.find((c) => c.round === round && c.station_id === st.id)?.code
          const groupHere = [1, 2, 3].find((g) => expectedStation(g, round) === st.id)
          const inRound = checkins.filter((c) => c.station_id === st.id && c.round === round)
          return (
            <div key={st.id} className="st-card" style={{ '--c': THEME[st.id].color, '--soft': THEME[st.id].soft }}>
              <div className="st-card-top">
                <span className="st-tag">{THEME[st.id].label}</span>
                <span className="pill">{st.mode}</span>
              </div>
              <b className="st-name">{st.name}</b>
              <div className="code-box">
                <small>รหัสรอบนี้</small>
                <span>{running && code ? code : '----'}</span>
              </div>
              {running && (
                <div className="st-meta">
                  <span>กลุ่ม {groupHere}</span>
                  <span>เช็คอิน {inRound.length}</span>
                  <span>ผ่าน {inRound.filter((c) => c.status === 'passed').length}</span>
                </div>
              )}
              <Link className="link small" to={`/display/${st.id}`} target="_blank">เปิดจอแสดงรหัส</Link>
            </div>
          )
        })}
      </section>

      {late.length > 0 && (
        <section className="alert warn">
          <b>ยังไม่เช็คอินรอบที่ {round} ({late.length} คน):</b>{' '}
          {late.map((s) => `${s.name} (กลุ่ม ${s.group_no} → S${expectedStation(s.group_no, round)})`).join(', ')}
        </section>
      )}

      <div className="dash-grid">
        {/* ตารางสถานะ */}
        <section className="panel">
          <div className="panel-head">
            <h2>สถานะรายบุคคล</h2>
            <div className="legend">
              <span><i className="dot none" />ยังไม่เริ่ม</span>
              <span><i className="dot prog" />อยู่ในสถานี</span>
              <span><i className="dot pass" />ผ่านแล้ว</span>
            </div>
          </div>
          <div className="scroll">
            <table className="matrix">
              <thead>
                <tr><th>นักเรียน</th>{[1, 2, 3].map((i) => <th key={i} style={{ color: THEME[i].color }}>S{i}</th>)}<th>รวม</th></tr>
              </thead>
              <tbody>
                {[1, 2, 3].map((g) => (
                  <GroupRows key={g} g={g} students={active.filter((s) => s.group_no === g)} byKey={byKey} round={round}
                    onCell={(student, stationId) => setDetail({ student, stationId })} passedCount={passedCount} />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="side">
          {/* ความคืบหน้ากลุ่ม */}
          <section className="panel">
            <h2>ความคืบหน้ารายกลุ่ม</h2>
            {[1, 2, 3].map((g) => {
              const list = active.filter((s) => s.group_no === g)
              const done = list.reduce((n, s) => n + passedCount(s), 0)
              const pct = list.length ? Math.round((done / (list.length * 3)) * 100) : 0
              return (
                <div key={g} className="bar-row">
                  <span>กลุ่ม {g} <small className="muted">({list.length} คน)</small></span>
                  <div className="bar"><i style={{ width: pct + '%' }} /></div>
                  <b>{pct}%</b>
                </div>
              )
            })}
            <p className="muted small">ทั้งห้องผ่านแล้ว {totalPassed}/{active.length * 3} สถานี</p>
          </section>

          {/* Exit Ticket */}
          <section className="panel">
            <h2>ผล Exit Ticket</h2>
            {et.length === 0 ? <p className="muted">ยังไม่มีคนส่ง</p> : (
              <>
                <div className="kpi"><b>{avg.toFixed(1)}</b><span>/ {questions.length} คะแนนเฉลี่ย · ส่งแล้ว {et.length} คน</span></div>
                {perQ.map(({ q, n, correct }, i) => {
                  const pct = n ? Math.round((correct / n) * 100) : 0
                  return (
                    <div key={q.id} className="bar-row q-row">
                      <span title={q.question}>ข้อ {i + 1}</span>
                      <div className="bar green"><i style={{ width: pct + '%' }} /></div>
                      <b>{pct}%</b>
                    </div>
                  )
                })}
                <p className="muted small">% คือสัดส่วนคนที่ตอบถูกในแต่ละข้อ</p>
              </>
            )}
          </section>
        </div>
      </div>

      {detail && (
        <Detail detail={detail} session={session} checkin={byKey[`${detail.student.id}-${detail.stationId}`]}
          answers={answers} questions={questions} onClose={() => setDetail(null)} reload={reload} />
      )}
    </>
  )
}

function GroupRows({ g, students, byKey, round, onCell, passedCount }) {
  return (
    <>
      <tr className="g-row"><td colSpan={5}>กลุ่ม {g}{round > 0 && <span className="muted"> · รอบนี้อยู่ Station {expectedStation(g, round)}</span>}</td></tr>
      {students.map((s) => (
        <tr key={s.id}>
          <td className="nm"><span className="num">{s.number}</span>{s.name}</td>
          {[1, 2, 3].map((i) => {
            const c = byKey[`${s.id}-${i}`]
            const cls = !c ? 'none' : c.status === 'passed' ? 'pass' : 'prog'
            return (
              <td key={i}>
                <button className={'cell ' + cls} onClick={() => onCell(s, i)} aria-label={`${s.name} Station ${i}`}>
                  {c?.status === 'passed' ? (c.max_score ? `${c.score}/${c.max_score}` : '✓') : c ? fmtTime(c.checked_in_at) : ''}
                </button>
              </td>
            )
          })}
          <td className="tot">{passedCount(s)}/3</td>
        </tr>
      ))}
    </>
  )
}

function Detail({ detail, session, checkin, answers, questions, onClose, reload }) {
  const { student, stationId } = detail
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const myAns = checkin ? answers.filter((a) => a.checkin_id === checkin.id) : []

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
    reload(); onClose()
  }
  async function reset() {
    setBusy(true); setErr('')
    const res = await supabase.from('checkins').delete().eq('id', checkin.id)
    setBusy(false)
    if (res.error) return setErr(errMsg(res.error))
    reload(); onClose()
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <button className="x" onClick={onClose} aria-label="ปิด">×</button>
        <small style={{ color: THEME[stationId].color, fontWeight: 700 }}>{THEME[stationId].label}</small>
        <h2>{student.number}. {student.name} <span className="muted">· กลุ่ม {student.group_no}</span></h2>
        {!checkin ? <p className="muted">ยังไม่ได้เช็คอินสถานีนี้</p> : (
          <dl className="dl">
            <dt>สถานะ</dt><dd>{checkin.status === 'passed' ? 'ผ่านแล้ว' : 'อยู่ในสถานี'}{checkin.approved_by_teacher && ' (ครูอนุมัติ)'}</dd>
            <dt>เวลาเข้า</dt><dd>{fmtTime(checkin.checked_in_at)} (รอบที่ {checkin.round})</dd>
            {checkin.completed_at && <><dt>เวลาผ่าน</dt><dd>{fmtTime(checkin.completed_at)}</dd></>}
            <dt>หลักฐาน</dt><dd className="ev">{checkin.evidence || '-'}</dd>
          </dl>
        )}
        {myAns.length > 0 && (
          <ol className="ans">
            {questions.map((q) => {
              const a = myAns.find((x) => x.question_id === q.id)
              return <li key={q.id} className={a?.is_correct ? 'ok' : 'bad'}>{q.question}<br /><b>{a ? q.choices[a.answer_index] : '-'}</b> {a?.is_correct ? '✓' : '✗'}</li>
            })}
          </ol>
        )}
        {err && <div className="alert">{err}</div>}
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

function StudentsView({ students, reload }) {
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
  async function importBulk(replace) {
    const rows = bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const p = l.split(/\t|,/).map((x) => x.trim())
      return { number: Number(p[0]), name: p[1], group_no: Number(p[2]) }
    })
    const bad = rows.find((r) => !r.number || !r.name || ![1, 2, 3].includes(r.group_no))
    if (!rows.length || bad) { setMsg('รูปแบบไม่ถูกต้อง ต้องเป็น เลขที่,ชื่อ,กลุ่ม (กลุ่ม 1–3) บรรทัดละ 1 คน'); return }
    setBusy(true); setMsg('')
    if (replace) {
      const del = await supabase.from('students').delete().gte('id', 0)
      if (del.error) { setBusy(false); setMsg(errMsg(del.error)); return }
    }
    const { error } = await supabase.from('students').insert(rows)
    setBusy(false)
    if (error) setMsg(errMsg(error)); else { setBulk(''); setMsg(`เพิ่ม ${rows.length} คนแล้ว`); reload() }
  }

  return (
    <div className="dash-grid">
      <section className="panel">
        <h2>รายชื่อนักเรียน ({students.length} คน)</h2>
        <div className="scroll">
          <table className="roster">
            <thead><tr><th>เลขที่</th><th>ชื่อ</th><th>กลุ่ม</th><th>ใช้งาน</th><th></th></tr></thead>
            <tbody>
              {students.map((s) => <StudentRow key={s.id} s={s} onSave={save} onRemove={remove} />)}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>เพิ่มหลายคนพร้อมกัน</h2>
        <p className="muted small">วางรายชื่อบรรทัดละ 1 คน รูปแบบ <code>เลขที่,ชื่อ,กลุ่ม</code> (คัดลอกจาก Excel ได้)</p>
        <textarea rows={10} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'1,ด.ช.สมชาย ใจดี,1\n2,ด.ญ.สมหญิง รักเรียน,1'} />
        <div className="actions">
          <button className="btn primary" disabled={busy || !bulk.trim()} onClick={() => importBulk(false)}>เพิ่มต่อท้าย</button>
          <button className="btn danger" disabled={busy || !bulk.trim()} onClick={() => importBulk(true)}>แทนที่รายชื่อทั้งหมด</button>
        </div>
        <p className="muted small">"แทนที่ทั้งหมด" จะลบรายชื่อเดิมและผลเช็คอินของรายชื่อเดิมด้วย</p>
        {msg && <div className="alert info">{msg}</div>}
      </section>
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
      <td><input className="sm" type="number" value={v.number} onChange={(e) => setV({ ...v, number: Number(e.target.value) })} /></td>
      <td><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></td>
      <td>
        <select value={v.group_no} onChange={(e) => setV({ ...v, group_no: Number(e.target.value) })}>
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

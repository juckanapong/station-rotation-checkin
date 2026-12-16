import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase, errMsg, advanceIfDue } from '../supabase'
import { THEME, BEE, expectedStation, fmtClock } from '../config'
import { useLocal, useNow } from '../hooks'
import { BeeLogo, StationHex, Check, Digits, Skeleton } from '../bee.jsx'

const POLL_MS = 5000

export default function StationPage() {
  const stationId = Number(useParams().id)
  const theme = THEME[stationId]
  const [studentId, setStudentId] = useLocal('src_student_id', null)
  const [ctx, setCtx] = useState(null)
  const [offset, setOffset] = useState(0) // server time − client time
  const [loadErr, setLoadErr] = useState('')
  const now = useNow()

  const load = useCallback(async () => {
    const get = () => supabase.rpc('student_context', { p_student_id: studentId })
    let { data, error } = await get()
    if (error) { setLoadErr(errMsg(error)); return }
    // หมดเวลารอบแล้ว → ขอเปลี่ยนรอบ แล้วโหลดข้อมูลรอบใหม่
    if (await advanceIfDue(data.session, new Date(data.server_now).getTime())) {
      const r = await get()
      if (!r.error) data = r.data
    }
    setLoadErr('')
    setOffset(new Date(data.server_now).getTime() - Date.now())
    setCtx(data)
  }, [studentId])

  useEffect(() => {
    load()
    const t = setInterval(load, POLL_MS)
    return () => clearInterval(t)
  }, [load])

  const station = ctx?.stations.find((s) => s.id === stationId)
  const session = ctx?.session
  const student = ctx?.students.find((s) => s.id === studentId)

  // ถ้ารายชื่อถูกลบไปแล้ว ให้เลือกชื่อใหม่
  useEffect(() => {
    if (ctx && studentId && !student) setStudentId(null)
  }, [ctx, studentId, student, setStudentId])

  const endsAt = session?.round_started_at
    ? new Date(session.round_started_at).getTime() + session.round_minutes * 60000
    : null
  const remaining = endsAt ? endsAt - (now + offset) : null
  const timeUp = remaining !== null && remaining <= 0

  // กดปุ่มไปสถานีถัดไป → เลื่อนกลับขึ้นบนสุด
  useEffect(() => { window.scrollTo(0, 0) }, [stationId])

  // พอเวลาหมด โหลดใหม่ทันที ไม่ต้องรอรอบ poll ถัดไป
  useEffect(() => { if (timeUp) load() }, [timeUp, load])

  if (!theme) return <div className="bee"><div className="wrap narrow"><p>ไม่พบสถานีนี้</p><Link to="/">กลับหน้าแรก</Link></div></div>

  const bee = BEE[stationId]
  return (
    <div className="bee bee-st" style={{ '--c': bee.color, '--soft': bee.soft, '--line-c': bee.line }}>
      <header className="bs-head">
        <div className="bs-head-in">
          <div className="bs-brand">
            <Link to="/" className="b-brand" aria-label="กลับหน้าแรก"><BeeLogo size={28} /><div><b>Bee Math</b></div></Link>
            {session?.status === 'running' && <span className="bs-round mono">รอบที่ {session.current_round}/3</span>}
          </div>
          <h1>{station?.name || '…'}</h1>
          <div className="bs-tag">
            <StationHex color={bee.color} size={22} />
            <b className="mono">S{stationId}</b>
            {station && <span className="mono">{station.mode}</span>}
          </div>
          {station?.subtitle && <p>{station.subtitle}</p>}
          {session?.status === 'running' && (
            <div className="bs-timer">
              <b className={'mono' + (timeUp ? ' over' : remaining !== null && remaining < 60000 ? ' soon' : '')}><Digits text={remaining === null ? '--:--' : fmtClock(remaining)} /></b>
              <div className="b-track"><i style={{ transform: `scaleX(${remaining === null ? 0 : Math.min(1, Math.max(0, 1 - remaining / (session.round_minutes * 60000)))})` }} /></div>
            </div>
          )}
        </div>
      </header>

      <main className="wrap narrow">
        {loadErr && <div className="alert">เชื่อมต่อไม่ได้: {loadErr}</div>}
        {!ctx ? (
          <Skeleton className="card" rows={[45, 100, 100]} />
        ) : !student ? (
          <PickStudent students={ctx.students} onPick={setStudentId} stationId={stationId}
            round={session?.status === 'running' ? session.current_round : 0} />
        ) : (
          <StudentFlow
            key={`${session?.id}-${student.id}-${stationId}`}
            ctx={ctx}
            station={station}
            stationId={stationId}
            student={student}
            reload={load}
            onChangeStudent={() => setStudentId(null)}
          />
        )}
      </main>
    </div>
  )
}

function PickStudent({ students, onPick, stationId, round }) {
  const [group, setGroup] = useState(null)
  const namesRef = useRef(null)
  const list = students.filter((s) => s.group_no === group)
  const count = (g) => students.filter((s) => s.group_no === g).length
  // กลุ่มที่ควรอยู่สถานีนี้ในรอบปัจจุบัน (สูตรเดียวกับที่ระบบใช้)
  const hereNow = round ? [1, 2, 3].find((g) => expectedStation(g, round) === stationId) : null

  function choose(g) {
    setGroup(g)
    // เลื่อนรายชื่อขึ้นมาให้เห็นบนจอมือถือ
    requestAnimationFrame(() => namesRef.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' }))
  }

  return (
    <section className="card pick">
      <h2>เลือกชื่อของฉัน</h2>
      <p className="muted">ขั้นที่ 1: เลือกกลุ่ม</p>
      <div className="seg" role="group" aria-label="กลุ่ม">
        {[1, 2, 3].map((g) => (
          <button key={g} className={(group === g ? 'on' : '') + (hereNow === g ? ' here' : '')} onClick={() => choose(g)} aria-pressed={group === g}>
            <span>กลุ่ม {g}</span>
            <small>{hereNow === g ? 'รอบนี้อยู่ที่นี่' : `${count(g)} คน`}</small>
          </button>
        ))}
      </div>
      {group && (
        <div ref={namesRef} className="pick-names">
          <p className="muted">ขั้นที่ 2: แตะชื่อตัวเอง</p>
          <div className="name-grid">
            {list.map((s) => (
              <button key={s.id} className="name-btn" onClick={() => onPick(s.id)}>
                <span className="num">{s.number}</span>{s.name}
              </button>
            ))}
            {list.length === 0 && <p className="muted">ยังไม่มีรายชื่อในกลุ่มนี้ ให้แจ้งครู</p>}
          </div>
          {hereNow && group !== hereNow && <p className="pick-hint">รอบนี้กลุ่ม {group} ต้องไปที่ S{expectedStation(group, round)} ถ้าเลือกกลุ่มผิด แตะกลุ่มใหม่ได้เลย</p>}
        </div>
      )}
    </section>
  )
}

function StudentFlow({ ctx, station, stationId, student, reload, onChangeStudent }) {
  const session = ctx.session
  const sessionKey = `src_ci_${session?.id}_${stationId}_${student.id}`
  const [local, setLocal] = useLocal(sessionKey, null) // { checkin_id, code }
  const mine = ctx.my_checkins.find((c) => c.station_id === stationId)
  const passedAll = useMemo(() => ctx.my_checkins.filter((c) => c.status === 'passed').map((c) => c.station_id), [ctx])

  const header = (
    <div className="who">
      <div>
        <small>กลุ่ม {student.group_no}</small>
        <b>{student.number}. {student.name}</b>
      </div>
      <button className="link" onClick={onChangeStudent}>ไม่ใช่ฉัน</button>
    </div>
  )

  if (session?.status === 'ended') {
    return (
      <>
        {header}
        <section className="card center done">
          <div className="big-icon"><BeeLogo size={64} /></div>
          <h2>จบกิจกรรมแล้ว</h2>
          <p>ผ่านไป <b>{passedAll.length}</b> จาก 3 สถานี</p>
          <div className="progress-dots">
            {[1, 2, 3].map((i) => (
              <span key={i} className={passedAll.includes(i) ? 'on' : ''} style={{ '--c': BEE[i].color }}><StationHex color={passedAll.includes(i) ? '#fff' : BEE[i].color} size={14} />S{i}</span>
            ))}
          </div>
          <p className="muted">{passedAll.length === 3 ? 'ครบทุกสถานี เยี่ยมมาก!' : 'สถานีที่ยังไม่ผ่าน ให้แจ้งครู'}</p>
        </section>
      </>
    )
  }

  if (!session || session.status !== 'running') {
    return (
      <>
        {header}
        <section className="card center">
          <div className="big-icon"><BeeLogo size={64} /></div>
          <h2>รอครูเริ่มรอบกิจกรรม</h2>
          <p className="muted">หน้านี้จะอัปเดตเองเมื่อครูกดเริ่มรอบ</p>
        </section>
      </>
    )
  }

  if (mine?.status === 'passed') {
    return (
      <>
        {header}
        <Done stationId={stationId} mine={mine} student={student} session={session} passedAll={passedAll} />
      </>
    )
  }

  const exp = expectedStation(student.group_no, session.current_round)
  const hasCheckin = local?.checkin_id && mine?.id === local.checkin_id
  // กดไปสถานีถัดไปก่อนหมดเวลา: ผ่านสถานีของรอบนี้แล้ว และสถานีนี้คือของรอบถัดไป
  const early = !mine && exp !== stationId && passedAll.includes(exp) &&
    session.current_round < 3 && expectedStation(student.group_no, session.current_round + 1) === stationId

  return (
    <>
      {header}
      {!hasCheckin && mine && (
        <div className="alert warn">เคยเช็คอินสถานีนี้แล้ว (รอบที่ {mine.round}) กรอกรหัสอีกครั้งเพื่อส่งหลักฐานต่อ ใช้รหัสของรอบนั้นหรือรหัสที่สถานีตอนนี้ก็ได้</div>
      )}
      {!hasCheckin && !mine && exp !== stationId && !early && (
        <MoveBar to={exp} title={`รอบนี้กลุ่ม ${student.group_no} ต้องอยู่ที่ Station ${exp}`} />
      )}
      {mine && exp !== stationId && (
        <MoveBar to={exp} title={`เปลี่ยนเป็นรอบที่ ${session.current_round} แล้ว`}
          note={`ส่งหลักฐานของสถานีนี้ให้เสร็จก่อน แล้วไป Station ${exp}`} />
      )}
      {early ? (
        <section className="card center">
          <div className="big-icon"><StationHex color={BEE[stationId].color} size={56} /></div>
          <h2>สถานีนี้เป็นของรอบที่ {session.current_round + 1}</h2>
          <p>ผ่าน Station {exp} ของรอบนี้แล้ว รอให้หมดเวลารอบที่ {session.current_round} ก่อน</p>
          <p className="muted">หน้านี้จะเปลี่ยนเป็นช่องกรอกรหัสเองเมื่อเริ่มรอบใหม่</p>
        </section>
      ) : !hasCheckin ? (
        <CheckIn stationId={stationId} student={student} onDone={(r) => { setLocal(r); reload() }} />
      ) : station?.evidence_kind === 'exit_ticket' ? (
        <ExitTicket ctx={ctx} student={student} local={local} onDone={reload} />
      ) : (
        <Evidence station={station} student={student} local={local} onDone={reload} />
      )}
    </>
  )
}

const buzz = (ms) => { try { navigator.vibrate?.(ms) } catch {} }

function CheckIn({ stationId, student, onDone }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [shake, setShake] = useState(0) // เปลี่ยนค่าเพื่อเล่นอนิเมชันสั่นซ้ำ
  const [focus, setFocus] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('student_check_in', {
      p_student_id: student.id, p_station_id: stationId, p_code: code,
    })
    setBusy(false)
    if (error) { setShake((n) => n + 1); buzz([60, 40, 60]); return setErr(errMsg(error)) }
    buzz(30)
    onDone({ checkin_id: data.checkin_id, code: code.trim() })
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>เช็คอินเข้าสถานี</h2>
      <p className="muted">กรอกรหัส 4 หลักที่ติดอยู่ที่สถานี</p>
      <div className={'code-cells' + (shake ? ' shake' : '') + (focus ? ' focus' : '')} key={shake}>
        <input
          className="code-input" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="one-time-code"
          value={code} onChange={(e) => { setErr(''); setCode(e.target.value.replace(/\D/g, '').slice(0, 4)) }}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} aria-label="รหัสสถานี 4 หลัก"
        />
        {[0, 1, 2, 3].map((i) => (
          <span key={i} aria-hidden="true" className={'cell' + (code[i] ? ' on' : '') + (focus && i === Math.min(code.length, 3) ? ' cur' : '')}>{code[i] || ''}</span>
        ))}
      </div>
      {err && <div className="alert">{err}</div>}
      <button className="btn primary block" disabled={busy || code.length !== 4}>
        {busy ? 'กำลังเช็คอิน…' : 'เข้าสถานี'}
      </button>
    </form>
  )
}

function Evidence({ station, student, local, onDone }) {
  const isScore = station?.evidence_kind === 'score'
  const [text, setText] = useState('')
  const [score, setScore] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function submit(e) {
    e.preventDefault()
    if (isScore && !/^\d{1,6}$/.test(score)) return setErr('กรอกคะแนนเป็นจำนวนเต็ม ไม่มีจุดทศนิยม เช่น 12')
    setBusy(true); setErr('')
    const evidence = isScore ? `คะแนน ${score}${text.trim() ? ` · ${text.trim()}` : ''}` : text
    const { error } = await supabase.rpc('student_submit_evidence', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code,
      p_evidence: evidence, p_score: isScore ? parseInt(score, 10) : null,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onDone()
  }
  const ok = isScore ? score !== '' : text.trim().length > 0
  return (
    <form className="card" onSubmit={submit}>
      <div className="ok-chip"><Check size={14} />เช็คอินแล้ว</div>
      <h2>ส่งหลักฐานว่าผ่านสถานี</h2>
      <p>{station?.evidence_prompt}</p>
      {isScore && (
        <label className="field">คะแนนที่ได้
          <input type="text" inputMode="numeric" maxLength={8} autoComplete="off" value={score} onChange={(e) => setScore(e.target.value.trim())} placeholder="เช่น 12" />
        </label>
      )}
      <label className="field">{isScore ? 'ด่านที่เล่นถึง / หมายเหตุ' : 'คำตอบของฉัน'}
        <textarea rows={isScore ? 2 : 4} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      </label>
      {err && <div className="alert">{err}</div>}
      <button className="btn primary block" disabled={busy || !ok}>{busy ? 'กำลังส่ง…' : 'ส่งหลักฐาน'}</button>
    </form>
  )
}

function ExitTicket({ ctx, student, local, onDone }) {
  const [ans, setAns] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const qs = ctx.questions
  const all = qs.every((q) => ans[q.id] !== undefined)
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('student_submit_exit_ticket', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code, p_answers: ans,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onDone()
  }
  return (
    <form className="card" onSubmit={submit}>
      <div className="ok-chip"><Check size={14} />เช็คอินแล้ว</div>
      <h2>Exit Ticket</h2>
      <p className="muted">อ่าน Bee Book ให้จบก่อน แล้วตอบให้ครบทุกข้อ ส่งได้ครั้งเดียว</p>
      {qs.map((q, i) => (
        <fieldset key={q.id} className="q">
          <legend>{i + 1}. {q.question}</legend>
          {q.choices.map((c, ci) => (
            <label key={ci} className={'choice' + (ans[q.id] === ci ? ' on' : '')}>
              <input type="radio" name={`q${q.id}`} checked={ans[q.id] === ci} onChange={() => setAns({ ...ans, [q.id]: ci })} />
              {c}
            </label>
          ))}
        </fieldset>
      ))}
      {err && <div className="alert">{err}</div>}
      <button className="btn primary block" disabled={busy || !all}>{busy ? 'กำลังส่ง…' : 'ส่ง Exit Ticket'}</button>
    </form>
  )
}

// แถบ "ถึงเวลาย้ายแล้ว" พร้อมปุ่มไปสถานีถัดไป (ไม่ต้องสแกน QR ใหม่ ยังต้องกรอกรหัสที่สถานีเหมือนเดิม)
function MoveBar({ to, title, note }) {
  return (
    <div className="bs-move" role="status" style={{ '--to': BEE[to].color }}>
      <div className="bs-move-txt">
        <b>{title}</b>
        {note && <span>{note}</span>}
      </div>
      <Link to={`/station/${to}`} className="bs-go">
        <StationHex color="#fff" size={20} />ไป Station {to}
      </Link>
    </div>
  )
}

function NextButton({ to }) {
  return (
    <Link to={`/station/${to}`} className="bs-go block" style={{ '--to': BEE[to].color }}>
      <StationHex color="#fff" size={22} />ไป Station {to}
    </Link>
  )
}

function Done({ stationId, mine, student, session, passedAll }) {
  const g = student.group_no
  const r = session.current_round
  const nowAt = expectedStation(g, r)
  // ระบบขึ้นรอบใหม่แล้ว และสถานีของรอบนี้ยังไม่ผ่าน → ย้ายได้เลย
  const moveNow = nowAt !== stationId && !passedAll.includes(nowAt) ? nowAt : null
  const next = !moveNow && r < 3 ? expectedStation(g, r + 1) : null
  const allDone = passedAll.length === 3
  return (
    <>
      {moveNow && <MoveBar to={moveNow} title="ถึงเวลาย้ายแล้ว!" note={`รอบที่ ${r} กลุ่ม ${g} ไปที่ Station ${moveNow}`} />}
      <section className="card center done">
        <div className="check"><svg width="88" height="98" viewBox="0 0 34 38" aria-hidden="true"><polygon className="hex-pop" points="17,1 33,10 33,28 17,37 1,28 1,10" fill="#f7b500" /><path className="tick-draw" d="M10 19.5l5 5 9-10" fill="none" stroke="#1e1a12" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <h2>ผ่าน Station {stationId} แล้ว</h2>
        {mine.max_score ? <p className="score">คะแนน {mine.score}/{mine.max_score}</p> : null}
        <div className="progress-dots">
          {[1, 2, 3].map((i) => (
            <span key={i} className={passedAll.includes(i) ? 'on' : ''} style={{ '--c': BEE[i].color }}><StationHex color={passedAll.includes(i) ? '#fff' : BEE[i].color} size={14} />S{i}</span>
          ))}
        </div>
        {allDone ? (
          <p>ครบทุกสถานีแล้ว เยี่ยมมาก!</p>
        ) : moveNow ? null : next && !passedAll.includes(next) ? (
          <>
            <p>รอบถัดไปไปที่ <b>Station {next}</b> เมื่อหมดเวลารอบนี้</p>
            <NextButton to={next} />
            <p className="muted small-note">ระหว่างรอ อยู่ที่สถานีนี้ก่อนนะ หน้านี้จะเตือนเองเมื่อถึงเวลาย้าย</p>
          </>
        ) : (
          <p>รอครูให้สัญญาณ</p>
        )}
      </section>
    </>
  )
}

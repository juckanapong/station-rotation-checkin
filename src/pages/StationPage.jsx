import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams, Link } from 'react-router-dom'
import { api, errMsg, advanceIfDue, isNetErr } from '../api'
import { THEME, BEE, modeTh, expectedStation, fmtClock, GAME_URL, GAME_LESSONS, GAME_LESSON_NAME, UNSURE, BAR_UNSURE, BAL_UNSURE } from '../config'
import { checkEquation, fmtNum } from '../equation'
import { myRecap } from '../recap'
import { useLocal, useNow } from '../hooks'
import { BeeLogo, Bee, StationHex, Check, Digits, Skeleton, Hive, hiveCount } from '../bee.jsx'

const POLL_MS = 5000

export default function StationPage() {
  const stationId = Number(useParams().id)
  const theme = THEME[stationId]
  const [studentId, setStudentId] = useLocal('src_student_id', null)
  const [ctx, setCtx] = useState(null)
  const [offset, setOffset] = useState(0) // server time − client time
  const [loadErr, setLoadErr] = useState('')
  const [fails, setFails] = useState(0) // โหลดพลาดติดกันกี่ครั้ง (สัญญาณหลุด)
  const now = useNow()
  // สแกน QR ที่เปลี่ยนทุกรอบ (#/station/2?c=1234): จำรหัสไว้ของสถานีนี้ แล้วลบออกจากแถบที่อยู่ กันใช้ซ้ำรอบหน้า
  const [params, setParams] = useSearchParams()
  const [scan, setScan] = useState(null) // { st, code }
  useEffect(() => {
    const c = params.get('c')
    if (c === null) return
    if (/^\d{4}$/.test(c)) setScan({ st: stationId, code: c })
    setParams({}, { replace: true })
  }, [params, setParams, stationId])
  const scanned = scan?.st === stationId ? scan.code : null

  // กันโหลดซ้อนกันตอนเน็ตช้า (คำขอเก่ายังไม่กลับ ไม่ต้องยิงคำขอใหม่ทับ)
  const inflight = useRef(false)
  const load = useCallback(async () => {
    if (inflight.current) return
    inflight.current = true
    try {
      const get = () => api.rpc('student_context', { p_student_id: studentId })
      let { data, error } = await get()
      if (error) {
        setLoadErr(isNetErr(error) ? '' : errMsg(error))
        setFails((n) => (isNetErr(error) ? n + 1 : 0))
        return
      }
      // หมดเวลารอบแล้ว → ขอเปลี่ยนรอบ แล้วโหลดข้อมูลรอบใหม่
      if (await advanceIfDue(data.session, new Date(data.server_now).getTime())) {
        const r = await get()
        if (!r.error) data = r.data
      }
      setLoadErr(''); setFails(0)
      setOffset(new Date(data.server_now).getTime() - Date.now())
      setCtx(data)
    } finally {
      inflight.current = false
    }
  }, [studentId])

  // โหลดทุก 5 วินาทีเฉพาะตอนหน้านี้เปิดอยู่ ซ่อนแท็บไปเล่นเกม/ล็อกจอ → พัก
  // กลับมาที่หน้านี้ หรือ Wi-Fi กลับมา → โหลดทันที ไม่ต้องรอ
  useEffect(() => {
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, POLL_MS)
    const wake = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('focus', wake)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('focus', wake)
    }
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
  // นาทีสุดท้าย: ตัวเลขเต้นทุกวินาที ผึ้งรีบ ๆ บอกว่าต้องทำอะไร (10 วิสุดท้ายเต้นเร็วขึ้น)
  const running = session?.status === 'running'
  const soon = running && remaining !== null && remaining > 0 && remaining < 60000
  const final = soon && remaining < 10000
  // หมดเวลารอบ 3 แล้ว แต่ครูยังไม่กดจบคาบ (รอบ 1–2 ระบบเปลี่ยนรอบให้เอง)
  const over = running && session.current_round >= 3 && timeUp
  const doneAll = !!ctx && [1, 2, 3].every((st) => ctx.my_checkins.some((c) => c.station_id === st && c.status === 'passed'))
  const roundSt = running && student ? expectedStation(student.group_no, session.current_round) : null
  const roundPassed = !!roundSt && !!ctx?.my_checkins.some((c) => c.station_id === roundSt && c.status === 'passed')
  const soonMsg = !student || !roundSt ? 'อีกไม่ถึง 1 นาทีจะหมดรอบนี้'
    : !roundPassed ? 'อีกไม่ถึง 1 นาที! รีบส่งงานให้ทันนะ'
      : session.current_round < 3 ? `ใกล้หมดเวลา เตรียมย้ายไป Station ${expectedStation(student.group_no, session.current_round + 1)}`
        : 'ใกล้หมดเวลาแล้ว ทำได้ดีมาก!'
  const soonBuzzed = useRef(null)
  useEffect(() => {
    if (!soon) return
    const k = `${session.id}:${session.current_round}`
    if (soonBuzzed.current !== k) { soonBuzzed.current = k; buzz([80, 80, 80]) }
  }, [soon, session])

  // เปลี่ยนรอบระหว่างเปิดหน้าอยู่ → การ์ดบอกว่าไปสถานีไหน (ไม่ขึ้นตอนเปิดหน้าครั้งแรก)
  const lastRound = useRef(null)
  const [roundCard, setRoundCard] = useState(null)
  useEffect(() => {
    if (!session) return
    const k = session.status === 'running' ? { id: session.id, r: session.current_round } : null
    const prev = lastRound.current
    lastRound.current = k
    if (!k || !prev || prev.id !== k.id || k.r <= prev.r || !student) return
    const to = expectedStation(student.group_no, k.r)
    const here = ctx.my_checkins.find((c) => c.station_id === stationId)
    setRoundCard({ round: k.r, to, from: stationId, unfinished: to !== stationId && !!here && here.status !== 'passed' })
    buzz([80, 60, 80])
  }, [session, student, ctx, stationId])
  const closeRoundCard = useCallback(() => setRoundCard(null), [])

  // กดปุ่มไปสถานีถัดไป → เลื่อนกลับขึ้นบนสุด
  useEffect(() => { window.scrollTo(0, 0) }, [stationId])

  // พอเวลาหมด โหลดใหม่ทันที ไม่ต้องรอรอบ poll ถัดไป
  useEffect(() => { if (timeUp) load() }, [timeUp, load])

  if (!theme) return <div className="bee"><div className="wrap narrow"><p>ไม่พบสถานีนี้</p><Link to="/">กลับหน้าแรก</Link></div></div>

  // จบคาบ (หรือหมดเวลารอบ 3 แล้วผ่านครบ) → หน้าจบกิจกรรมแทนทั้งหน้า ไม่ว่าจะเปิดจากสถานีไหน
  if (ctx && student && session && (session.status === 'ended' || (over && doneAll))) {
    return <FinishPage ctx={ctx} student={student} onNotMe={() => setStudentId(null)} />
  }

  const bee = BEE[stationId]
  return (
    <div className="bee bee-st" style={{ '--c': bee.color, '--soft': bee.soft, '--line-c': bee.line }}>
      <header className="bs-head">
        <div className="bs-head-in">
          {/* แถวบน: สถานีนี้ (โลโก้กดกลับหน้าแรก) · ห้องและรอบ */}
          <div className="bs-brand">
            <div className="bs-tag">
              <Link to="/" className="bs-home" aria-label="Bee Math กลับหน้าแรก"><BeeLogo size={26} /></Link>
              <StationHex color={bee.color} size={22} id={stationId} play delay={250} key={stationId} />
              <b className="mono">S{stationId}</b>
              {station && <span>{modeTh(station.mode)}</span>}
            </div>
            <span className="bs-chips">
              {ctx?.classroom && <span className="bs-round">{ctx.classroom.name}</span>}
              {session?.status === 'running' && <span className="bs-round mono">รอบ {session.current_round}/3</span>}
            </span>
          </div>
          <h1>{station?.name || '…'}</h1>
          {station?.subtitle && <p>{station.subtitle}</p>}
          {over ? (
            <div className="bs-over" role="status">
              <Bee mood="wait" size={44} quiet />
              <span><b>หมดเวลาแล้ว</b>{student ? 'รอครูสรุปท้ายคาบนะ' : 'จบรอบสุดท้ายแล้ว'}</span>
            </div>
          ) : session?.status === 'running' && (
            <div className={'bs-timer' + (soon ? ' is-soon' : '')}>
              <b className={'mono' + (timeUp ? ' over' : soon ? ' soon' : '') + (final ? ' final' : '')}><Digits text={remaining === null ? '--:--' : fmtClock(remaining)} /></b>
              {soon && <span className="bs-hurry"><Bee mood="wow" size={52} quiet /></span>}
              <div className="b-track"><i style={{ transform: `scaleX(${remaining === null ? 0 : Math.min(1, Math.max(0, 1 - remaining / (session.round_minutes * 60000)))})` }} /></div>
              {soon && <p className="bs-soon-msg" role="status">{soonMsg}</p>}
            </div>
          )}
          {student && (
            <div className="bs-me">
              <span>กลุ่ม {student.group_no} · <b>{student.number}. {student.name}</b></span>
              <button className="link" onClick={() => setStudentId(null)}>ไม่ใช่ฉัน</button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap narrow">
        {loadErr && <div className="alert" role="alert">เชื่อมต่อไม่ได้: {loadErr}</div>}
        {fails >= 2 && (
          <div className="alert warn bs-offline" role="status">
            <b>สัญญาณหลุด กำลังเชื่อมต่อใหม่…</b>
            <span>{ctx ? 'คำตอบที่กรอกไว้ยังอยู่ครบ ตรวจ Wi-Fi แล้วรอสักครู่' : 'ตรวจ Wi-Fi แล้วรอสักครู่'}</span>
            <button type="button" className="btn ghost small" onClick={load}>ลองใหม่</button>
          </div>
        )}
        {!ctx ? (
          <Skeleton className="card" rows={[45, 100, 100]} />
        ) : !student && ctx.students.length === 0 ? (
          <section className="card pick-wait step" role="status">
            <Bee mood="wait" size={88} />
            <h2>รอครูเปิดคาบก่อนนะ</h2>
            <p className="muted">พอครูกดเริ่มคาบ รายชื่อห้องของเธอจะขึ้นที่นี่เอง ไม่ต้องรีเฟรช</p>
          </section>
        ) : !student ? (
          <PickStudent key="pick" students={ctx.students} onPick={setStudentId} stationId={stationId}
            round={session?.status === 'running' ? session.current_round : 0} />
        ) : (
          <StudentFlow
            key={`${session?.id}-${student.id}-${stationId}`}
            ctx={ctx}
            station={station}
            stationId={stationId}
            student={student}
            reload={load}
            over={over}
            scanned={scanned}
            onScanUsed={() => setScan(null)}
          />
        )}
      </main>
      {roundCard && <RoundCard card={roundCard} onClose={closeRoundCard} />}
    </div>
  )
}

// การ์ดเต็มจอตอนเปลี่ยนรอบ: สีของสถานีถัดไปไหลเข้ามา ลูกศรพาจากสถานีเดิมไปสถานีใหม่
function RoundCard({ card, onClose }) {
  const { round, to, from, unfinished } = card
  const first = useRef(null)
  useEffect(() => {
    first.current?.focus({ focusVisible: false })
    const k = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const stay = to === from
  return (
    <div className="rc" role="dialog" aria-modal="true" aria-labelledby="rc-title" style={{ '--to': BEE[to].color, '--to-soft': BEE[to].soft, '--from': BEE[from].color }}>
      <div className="rc-card">
        <p className="rc-round">รอบที่ {round} จาก 3 เริ่มแล้ว!</p>
        <h2 id="rc-title">{stay ? `อยู่ที่ Station ${to} แล้ว` : `ไปที่ Station ${to}`}</h2>
        <div className={'rc-path' + (stay ? ' stay' : '')} aria-hidden="true">
          {!stay && <><span className="rc-from"><StationHex color={BEE[from].color} size={48} id={from} /></span><span className="rc-arrow"><i /><i /><i /></span></>}
          <span className="rc-to"><StationHex color={BEE[to].color} size={stay ? 96 : 84} id={to} play delay={stay ? 900 : 1150} /></span>
        </div>
        <p className="rc-name">{BEE[to].short}</p>
        {unfinished && <p className="rc-note">ส่งหลักฐาน Station {from} ให้เสร็จก่อน แล้วค่อยย้าย</p>}
        <div className="rc-actions">
          {stay ? (
            <button ref={first} type="button" className="bs-go block" onClick={onClose}>กรอกรหัสรอบใหม่</button>
          ) : unfinished ? (
            <>
              <button ref={first} type="button" className="btn primary block" onClick={onClose}>ส่งงาน Station {from} ต่อ</button>
              <Link to={`/station/${to}`} className="btn ghost block" onClick={onClose}>ส่งแล้ว ไป Station {to}</Link>
            </>
          ) : (
            <>
              <Link ref={first} to={`/station/${to}`} className="bs-go block" onClick={onClose}><StationHex color="#fff" size={22} id={to} />ไป Station {to}</Link>
              <button type="button" className="btn ghost block" onClick={onClose}>ปิด</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// เล่นฉลองครั้งเดียวต่อเหตุการณ์ (เปิดหน้าใหม่หรือย้อนกลับมาไม่เล่นซ้ำ)
const celeSeen = new Map()
function firstTime(key) {
  if (!key) return false
  if (!celeSeen.has(key)) {
    let first = false
    try { first = !localStorage.getItem(key); if (first) localStorage.setItem(key, '1') } catch {}
    celeSeen.set(key, first)
  }
  return celeSeen.get(key)
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function PickStudent({ students, onPick, stationId, round }) {
  const [group, setGroup] = useState(null)
  const [chosen, setChosen] = useState(null)
  // แตะชื่อ: ชื่อเด้งเป็นสีน้ำผึ้งก่อนครู่หนึ่ง แล้วค่อยเข้าหน้าถัดไป (ให้เห็นว่าเลือกชื่อไหน)
  const pickTimer = useRef(0)
  useEffect(() => () => clearTimeout(pickTimer.current), [])
  function pick(id) {
    if (chosen) return
    setChosen(id); buzz(15)
    pickTimer.current = setTimeout(() => onPick(id), reduced() ? 0 : 280)
  }
  const namesRef = useRef(null)
  const list = students.filter((s) => s.group_no === group)
  const count = (g) => students.filter((s) => s.group_no === g).length
  // กลุ่มที่ควรอยู่สถานีนี้ในรอบปัจจุบัน (สูตรเดียวกับที่ระบบใช้)
  const hereNow = round ? [1, 2, 3].find((g) => expectedStation(g, round) === stationId) : null

  function choose(g) {
    setGroup(g)
    // เลื่อนรายชื่อขึ้นมาให้เห็นบนจอมือถือ
    requestAnimationFrame(() => namesRef.current?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'nearest' }))
  }

  return (
    <section className="card pick step">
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
          <div className={'name-grid' + (chosen ? ' has-chosen' : '')}>
            {list.map((s, i) => (
              <button key={s.id} className={'name-btn' + (chosen === s.id ? ' chosen' : '')} style={{ '--i': i }} onClick={() => pick(s.id)} aria-pressed={chosen === s.id}>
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

function StudentFlow({ ctx, station, stationId, student, reload, over, scanned, onScanUsed }) {
  const session = ctx.session
  const sessionKey = `src_ci_${session?.id}_${stationId}_${student.id}`
  const [local, setLocal] = useLocal(sessionKey, null) // { checkin_id, code }
  const mine = ctx.my_checkins.find((c) => c.station_id === stationId)
  const passedAll = useMemo(() => ctx.my_checkins.filter((c) => c.status === 'passed').map((c) => c.station_id), [ctx])

  const header = null // ชื่อนักเรียนและปุ่ม "ไม่ใช่ฉัน" อยู่ในส่วนหัวของหน้า (StationPage)

  if (!session || session.status !== 'running') {
    return (
      <>
        {header}
        <section className="card center step">
          <div className="big-icon"><Bee mood="wait" size={104} /></div>
          <h2>รอครูเริ่มรอบกิจกรรม</h2>
          <p className="muted">หน้านี้จะอัปเดตเองเมื่อครูกดเริ่มรอบ</p>
        </section>
      </>
    )
  }

  if (mine?.status === 'passed') {
    return (
      <div className="step" key="done">
        {header}
        <Done stationId={stationId} mine={mine} student={student} session={session} passedAll={passedAll} group={ctx.group} over={over} />
        {passedAll.length === 3 && <Recap ctx={ctx} reveal={firstTime(`src_recap_${session.id}_${student.id}`)} />}
        {stationId === 3 && <Solutions list={ctx.solutions} />}
        {stationId === 1 && <BalSolutions list={ctx.balance_solutions} phet={station?.rules?.phet_url} />}
      </div>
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
      <div className="step" key={early ? 'early' : !hasCheckin ? 'checkin' : 'evidence'}>
      {early ? (
        <section className="card center">
          <div className="big-icon"><StationHex color={BEE[stationId].color} size={56} id={stationId} /></div>
          <h2>สถานีนี้เป็นของรอบที่ {session.current_round + 1}</h2>
          <p>ผ่าน Station {exp} ของรอบนี้แล้ว รอให้หมดเวลารอบที่ {session.current_round} ก่อน</p>
          <p className="muted">หน้านี้จะเปลี่ยนเป็นช่องกรอกรหัสเองเมื่อเริ่มรอบใหม่</p>
        </section>
      ) : !hasCheckin ? (
        <CheckIn stationId={stationId} student={student} scanned={scanned} onScanUsed={onScanUsed} onDone={(r) => { setLocal(r); reload() }} />
      ) : station?.evidence_kind === 'exit_ticket' ? (
        <ExitTicket ctx={ctx} station={station} mine={mine} student={student} local={local} onDone={reload} />
      ) : station?.evidence_kind === 'balance_check' ? (
        <BalanceCheck ctx={ctx} station={station} mine={mine} student={student} local={local} onDone={reload} />
      ) : station?.evidence_kind === 'balance' ? (
        <BalanceEvidence station={station} student={student} local={local} onDone={reload} />
      ) : station?.evidence_kind === 'game' ? (
        <GameEvidence station={station} student={student} local={local} mine={mine} onDone={reload} />
      ) : (
        <Evidence station={station} student={student} local={local} onDone={reload} />
      )}
      </div>
    </>
  )
}

const buzz = (ms) => { try { navigator.vibrate?.(ms) } catch {} }
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function CheckIn({ stationId, student, scanned, onScanUsed, onDone }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [shake, setShake] = useState(0) // เปลี่ยนค่าเพื่อเล่นอนิเมชันสั่นซ้ำ
  const [focus, setFocus] = useState(false)
  async function send(c) {
    setBusy(true); setErr('')
    const { data, error } = await api.rpc('student_check_in', {
      p_student_id: student.id, p_station_id: stationId, p_code: c,
    })
    setBusy(false)
    if (error) { setShake((n) => n + 1); buzz([60, 40, 60]); setErr(errMsg(error)); return false }
    buzz(30)
    onDone({ checkin_id: data.checkin_id, code: c.trim() })
    return true
  }
  function submit(e) { e.preventDefault(); send(code) }
  // สแกน QR ที่มีรหัสของรอบนี้: กดยืนยันครั้งเดียว · รหัสใช้ไม่ได้ (เช่น QR ของรอบก่อน) → กลับไปพิมพ์รหัสเอง
  async function confirmScan() {
    const ok = await send(scanned)
    if (!ok) { onScanUsed(); setErr((m) => `${m} สแกน QR ใหม่ที่จอ หรือพิมพ์รหัสด้านล่าง`) }
  }
  if (scanned) {
    return (
      <section className="card scan-ok">
        <p className="ok-chip"><Check size={14} />สแกน QR ของ Station {stationId} แล้ว</p>
        <h2>เข้าสถานีในชื่อ {student.name}?</h2>
        <p className="muted">กลุ่ม {student.group_no} · เลขที่ {student.number}</p>
        <button className="btn primary block" onClick={confirmScan} disabled={busy}>{busy ? 'กำลังเช็คอิน…' : 'ใช่ฉันเอง เข้าสถานี'}</button>
      </section>
    )
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>เช็คอินเข้าสถานี</h2>
      <p className="muted">สแกน QR บนจอ หรือกรอกรหัส 4 หลักที่จอ</p>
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
    const { error } = await api.rpc('student_submit_evidence', {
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

// Station 1: ตาชั่ง PhET (supabase/migrate_station1.sql) สมการ + ค่า x ตรวจด้วยการแทนค่า (ตรวจซ้ำที่เซิร์ฟเวอร์)
// บอกสิ่งที่ทำกับตาชั่งทั้งสองข้าง และเรื่องที่ยังไม่มั่นใจ เพื่อให้ครูจัดกลุ่มสอนซ่อม
const EMPTY_BAL = { eq: '', x: '', steps: '', unsure: '' }
const STEP_HINTS = ['เอาออกทั้งสองข้างเท่ากัน', 'ใส่เพิ่มทั้งสองข้างเท่ากัน', 'แบ่งทั้งสองข้างเป็นส่วนเท่ากัน']

function BalanceEvidence({ station, student, local, onDone }) {
  const [saved, setSaved] = useLocal(`src_bal_${local.checkin_id}`, EMPTY_BAL)
  const d = { ...EMPTY_BAL, ...(saved || {}) }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (patch) => { setErr(''); setSaved({ ...d, ...patch }) }
  const chk = useMemo(() => checkEquation(d.eq, d.x), [d.eq, d.x])
  const eqOk = chk.status === 'ok'
  const stepsOk = d.steps.trim().length >= 4
  const ready = eqOk && stepsOk && !!d.unsure
  const color = BEE[1].color

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true); setErr('')
    const { error } = await api.rpc('student_submit_balance', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code,
      p_equation: d.eq, p_x: d.x, p_steps: d.steps, p_unsure: d.unsure,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setSaved(null)
    onDone()
  }

  const addHint = (h) => set({ steps: d.steps.trim() ? `${d.steps.trim()} แล้ว${h}` : h })

  const eqMsg = {
    ok: <><Check size={16} /> แทน x = {d.x.trim()}: {chk.sub} ได้ {fmtNum(chk.lhs)} = {fmtNum(chk.rhs)} ตาชั่งสมดุล</>,
    false: <>แทน x = {d.x.trim()}: ข้างซ้ายหนัก {fmtNum(chk.lhs)} ข้างขวาหนัก {fmtNum(chk.rhs)} ตาชั่งยังเอียง ลองตรวจอีกครั้ง</>,
    trivial: <>ใส่สมการจากตาชั่งตอนเริ่ม เช่น 3x + 4 = 19 ไม่ใช่แค่ x = คำตอบ</>,
    badx: <>ค่า x ต้องเป็นตัวเลข เช่น 5, -3 หรือ 2.5</>,
    invalid: <>ยังอ่านสมการไม่ได้ ลองเขียนแบบ 3x + 4 = 19 หรือ 2(x + 3) = 14</>,
  }[chk.status]

  return (
    <>
      <section className="card game-intro">
        <h2>ที่สถานีนี้ ฉันจะ…</h2>
        <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
        <ul className="can-do">
          <li><StationHex color={color} size={16} />เขียนสมการจากตาชั่งที่สมดุลได้</li>
          <li><StationHex color={color} size={16} />ทำเหมือนกันทั้งสองข้าง ตาชั่งจึงยังสมดุล</li>
          <li><StationHex color={color} size={16} />หาค่า x แล้วแทนค่ากลับเพื่อตรวจคำตอบ</li>
        </ul>
      </section>

      <form className="card game-form" onSubmit={submit}>
        <h2>ส่งหลักฐานจากตาชั่ง</h2>
        {station?.evidence_prompt && <p className="muted">{station.evidence_prompt}</p>}

        <fieldset className="gq">
          <legend><span className="gq-n">1</span>สมการจากตาชั่งตอนเริ่ม และค่า x</legend>
          <div className="eq-row">
            <label className="eq-field">สมการ
              <input type="text" value={d.eq} onChange={(e) => set({ eq: e.target.value })} placeholder="3x + 4 = 19"
                autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={80} aria-describedby="bal-msg" />
            </label>
            <label className="eq-field x">x =
              <input type="text" value={d.x} onChange={(e) => set({ x: e.target.value })} placeholder="5"
                autoComplete="off" maxLength={20} aria-describedby="bal-msg" />
            </label>
          </div>
          <p id="bal-msg" className={'eq-msg ' + chk.status} aria-live="polite">
            {eqMsg || 'พิมพ์สมการและค่า x แล้วระบบจะแทนค่าให้ดูว่าตาชั่งสมดุลไหม'}
          </p>
        </fieldset>

        <fieldset className="gq">
          <legend><span className="gq-n">2</span>ฉันทำอะไรกับตาชั่งทั้งสองข้าง</legend>
          <div className="gl-chips bal-hints">
            {STEP_HINTS.map((h) => (
              <button key={h} type="button" className="gl-chip" onClick={() => addHint(h)}>+ {h}</button>
            ))}
          </div>
          <label className="field bal-steps">
            <textarea rows={3} aria-label="สิ่งที่ฉันทำกับตาชั่ง" value={d.steps} onChange={(e) => set({ steps: e.target.value })} maxLength={300}
              placeholder="เช่น เอา 4 ออกทั้งสองข้าง เหลือ 3x = 15 แล้วแบ่งทั้งสองข้างเป็น 3 ส่วน" />
          </label>
        </fieldset>

        <fieldset className="gq">
          <legend><span className="gq-n">3</span>เรื่องที่ฉันยังไม่มั่นใจ</legend>
          <div className="gl-chips">
            {BAL_UNSURE.map(([id, name]) => (
              <label key={id} className={'gl-chip radio' + (d.unsure === id ? ' on' : '')}>
                <input type="radio" name="bal-unsure" checked={d.unsure === id} onChange={() => set({ unsure: id })} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        <ul className="g-criteria" aria-label="เกณฑ์ผ่านสถานี">
          <li className={eqOk ? 'met' : ''}><Check size={14} />สมการกับค่า x ทำให้ตาชั่งสมดุล (ข้อ 1)</li>
          <li className={stepsOk ? 'met' : ''}><Check size={14} />บอกสิ่งที่ทำกับตาชั่ง (ข้อ 2)</li>
          <li className={d.unsure ? 'met' : ''}><Check size={14} />เลือกเรื่องที่ยังไม่มั่นใจ (ข้อ 3)</li>
        </ul>

        {err && <div className="alert" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy || !ready}>{busy ? 'กำลังส่ง…' : 'ส่งหลักฐาน'}</button>
      </form>
    </>
  )
}

// ---------- Station 1: ครูสอนด้วย PhET แล้วเช็กความเข้าใจจากตาชั่ง (supabase/migrate_balance_check.sql) ----------
// เช็คอินแล้ว → หน้า "ฟังครู" (ไม่มีอะไรให้ทำ) → นักเรียนกด "ครูให้เริ่มทำแล้ว" → เช็กความเข้าใจ 4 ข้อ ตรวจที่ฐานข้อมูล
const near = (a, b) => Math.abs(a - b) < 1e-9
// เลขเศษส่วนสั้น ๆ สำหรับแสดงสมการระหว่างทำขั้นตอน (เช่น ÷3 ก่อน: x + 4/3 = 25/3)
function frac(v) {
  const sign = v < 0 ? '−' : ''
  const a = Math.abs(v)
  if (near(a, Math.round(a))) return sign + Math.round(a)
  for (let d = 2; d <= 36; d++) if (near(a * d, Math.round(a * d))) return `${sign}${Math.round(a * d)}/${d}`
  return sign + (Math.round(a * 100) / 100)
}
const showEq = ({ a, b, c }) => `${near(a, 1) ? '' : frac(a)}x${near(b, 0) ? '' : b > 0 ? ` + ${frac(b)}` : ` − ${frac(-b)}`} = ${frac(c)}`
const applyOp = ({ a, b, c }, op) => {
  const k = Number(op.slice(1))
  return op[0] === '+' ? { a, b: b + k, c: c + k } : op[0] === '-' ? { a, b: b - k, c: c - k }
    : op[0] === '*' ? { a: a * k, b: b * k, c: c * k } : { a: a / k, b: b / k, c: c / k }
}
const opText = (op) => `${{ '+': '+', '-': '−', '*': '×', '/': '÷' }[op[0]]}${op.slice(1)} ทั้งสองข้าง`

// ตาชั่งแบบ Bee Math: กล่อง x สีน้ำผึ้ง ลูกตุ้มกลมบอกน้ำหนัก (แนวเดียวกับ PhET แต่วาดเอง)
function BalanceFig({ fig, small }) {
  let top = 92
  const plate = (side, cx) => {
    const items = [...Array.from({ length: side?.x || 0 }, () => ({ k: 'x', w: 24, h: 24 })), ...(side?.n ? [{ k: 'n', w: 36, h: 36, v: side.n }] : [])]
    const rows = [[]]
    let used = 0
    items.forEach((it) => {
      if (used + it.w > 112 && rows[rows.length - 1].length) { rows.push([]); used = 0 }
      rows[rows.length - 1].push(it); used += it.w + 4
    })
    let base = 92
    return rows.flatMap((row, ri) => {
      const width = row.reduce((n, it) => n + it.w, 0) + (row.length - 1) * 4
      let x = cx - width / 2
      const rowH = Math.max(...row.map((it) => it.h))
      const out = row.map((it, i) => {
        const y = base - it.h, at = x
        x += it.w + 4
        top = Math.min(top, y)
        return it.k === 'x'
          ? <g key={`${ri}-${i}`}><rect className="bf-x" x={at} y={y} width={it.w} height={it.h} rx="4" /><text className="bf-xt" x={at + it.w / 2} y={y + it.h / 2 + 1}>x</text></g>
          : <g key={`${ri}-${i}`}><circle className="bf-n" cx={at + it.w / 2} cy={y + it.h / 2} r={it.w / 2} /><text className="bf-nt" x={at + it.w / 2} y={y + it.h / 2 + 1}>{it.v}</text></g>
      })
      base -= rowH + 3
      return out
    })
  }
  const left = plate(fig?.l, 78), right = plate(fig?.r, 242)
  const vy = Math.max(0, Math.floor(top) - 6)
  const say = (s) => [s?.x ? `กล่อง x ${s.x} กล่อง` : '', s?.n ? `ลูกตุ้ม ${s.n}` : ''].filter(Boolean).join(' กับ ') || 'ว่าง'
  return (
    <svg className={'bal-fig' + (small ? ' small' : '')} viewBox={`0 ${vy} 320 ${140 - vy}`} role="img"
      aria-label={`ตาชั่งสมดุล จานซ้าย: ${say(fig?.l)} · จานขวา: ${say(fig?.r)}`}>
      {left}
      {right}
      <rect className="bf-plate" x="18" y="92" width="120" height="7" rx="3.5" />
      <rect className="bf-plate" x="182" y="92" width="120" height="7" rx="3.5" />
      <rect className="bf-beam" x="74" y="99" width="8" height="12" /><rect className="bf-beam" x="238" y="99" width="8" height="12" />
      <rect className="bf-beam" x="40" y="108" width="240" height="8" rx="4" />
      <path className="bf-beam" d="M160 112 L142 134 H178 Z" />
      <rect className="bf-beam" x="118" y="132" width="84" height="6" rx="3" />
    </svg>
  )
}

// ข้อ 3: แตะปุ่มขั้นตอนทีละขั้น เห็นสมการหลังทำกับทั้งสองข้าง (เหมือนกดใน PhET)
function StepsPick({ q, value, onChange }) {
  const ops = value || []
  const states = ops.reduce((acc, op) => [...acc, applyOp(acc[acc.length - 1], op)], [q.eq])
  const end = states[states.length - 1]
  const solved = near(end.a, 1) && near(end.b, 0)
  return (
    <div className="bal-steps">
      <ol className="bal-chain" aria-live="polite">
        <li><b className="mono-eq">{showEq(q.eq)}</b></li>
        {ops.map((op, i) => (
          <li key={i}><span className="bal-op">{opText(op)}</span><b className="mono-eq">{showEq(states[i + 1])}</b></li>
        ))}
      </ol>
      {solved && <p className="eq-msg ok"><Check size={16} /> เหลือ x ตัวเดียวแล้ว</p>}
      <div className="gl-chips bal-ops">
        {q.ops.map((op) => (
          <button key={op} type="button" className="gl-chip" disabled={solved || ops.length >= 6} onClick={() => onChange([...ops, op])}>{opText(op)}</button>
        ))}
      </div>
      {ops.length > 0 && (
        <div className="bal-undo">
          <button type="button" className="link" onClick={() => onChange(ops.slice(0, -1))}>ย้อนขั้นล่าสุด</button>
          <button type="button" className="link" onClick={() => onChange([])}>เริ่มใหม่</button>
        </div>
      )}
    </div>
  )
}

const EMPTY_BC = { ans: {}, unsure: '' }
function BalanceCheck({ ctx, station, mine, student, local, onDone }) {
  const qs = ctx.balance || []
  const need = Math.min(qs.length || 4, station?.rules?.min_correct ?? 3)
  const phet = station?.rules?.phet_url
  const [go, setGo] = useLocal(`src_balgo_${local.checkin_id}`, false)
  const [saved, setSaved] = useLocal(`src_balc_${local.checkin_id}`, EMPTY_BC)
  const d = { ...EMPTY_BC, ...(saved || {}) }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  const topRef = useRef(null)
  const tried = mine?.details?.kind === 'bal_check'
  const last = result || (tried && mine.status !== 'passed'
    ? { score: mine.score, max_score: mine.max_score, attempts: mine.details.attempts, wrong: (mine.details.wrong || []).map((label) => ({ label, hint: qs.find((q) => q.label === label)?.hint })) }
    : null)
  const wrongSet = new Set((last?.wrong || []).map((w) => w.label))
  const setAns = (id, v) => { setErr(''); setSaved({ ...d, ans: { ...d.ans, [id]: v } }) }
  const answered = (q) => q.kind === 'steps' ? (d.ans[q.id] || []).length > 0 : d.ans[q.id] !== undefined
  const done = qs.filter(answered).length
  const ready = qs.length > 0 && done === qs.length && !!d.unsure

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true); setErr('')
    const p_answers = Object.fromEntries(qs.map((q) => [q.id, d.ans[q.id]]))
    const { data, error } = await api.rpc('student_submit_balance_check', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code, p_answers, p_unsure: d.unsure,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    if (data?.status === 'passed') { setSaved(null); buzz(30); onDone(); return }
    setResult(data); buzz([60, 40, 60])
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    onDone()
  }

  if (!go && !tried) {
    return (
      <section className="card bal-listen step">
        <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
        <div className="bal-listen-bee"><Bee mood="wait" size={96} /></div>
        <h2>วางโทรศัพท์ไว้ก่อน ฟังครูนะ</h2>
        <p className="muted">ที่สถานีนี้ครูจะสอนเรื่องสมการตัวแปรเดียวกับบาร์โมเดล โดยใช้ตาชั่งใน PhET</p>
        <ol className="bal-plan">
          <li><b>ครูบรรยาย</b><span>สมการเหมือนตาชั่งที่สมดุล สองข้างหนักเท่ากัน</span></li>
          <li><b>ครูสาธิตด้วย PhET</b><span>ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง</span></li>
          <li><b>ดูตัวอย่างด้วยกัน</b><span>แก้สมการทีละขั้น แล้วเทียบกับบาร์โมเดล</span></li>
          <li><b>เช็กความเข้าใจ {qs.length || 4} ข้อ</b><span>ทำเมื่อครูบอก ถูก {need} ข้อขึ้นไปจึงผ่าน</span></li>
        </ol>
        <button type="button" className="btn primary block" onClick={() => { setGo(true); window.scrollTo(0, 0) }}>ครูให้เริ่มทำแล้ว</button>
        {phet && <a className="btn block bal-phet" href={phet} target="_blank" rel="noopener noreferrer">เปิด PhET Equality Explorer</a>}
      </section>
    )
  }

  return (
    <form className="card game-form exit-form bal-form step" onSubmit={submit} ref={topRef}>
      <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
      <h2>เช็กความเข้าใจ</h2>
      <p className="muted exit-sub">จากที่ครูสอนกับตาชั่งใน PhET โจทย์ของแต่ละคนไม่ซ้ำกัน ถูก {need} จาก {qs.length} ข้อขึ้นไปจึงผ่าน ยังไม่ผ่านแก้แล้วส่งใหม่ได้</p>
      {!tried && <button type="button" className="link bal-back" onClick={() => setGo(false)}>ครูยังไม่ให้ทำ กลับไปฟังครู</button>}

      {last && (
        <div className={'exit-retry' + (result ? ' play' : '')} role="status" key={last.attempts} style={{ '--n': qs.length }}>
          <Bee mood="confused" size={64} className="exit-bee" />
          <b>ได้ {last.score}/{last.max_score} ยังไม่ผ่าน{last.attempts > 1 ? ` (ส่งครั้งที่ ${last.attempts})` : ''}</b>
          <ol className="et-marks" aria-hidden="true">
            {qs.map((q, i) => {
              const bad = wrongSet.has(q.label)
              return (
                <li key={q.id} className={bad ? 'bad' : 'good'} style={{ '--i': i }}>
                  <span>{bad ? <svg width="14" height="14" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg> : <Check size={16} />}</span>
                  <small>ข้อ {q.label}</small>
                </li>
              )
            })}
          </ol>
          <span className="et-after">แก้ข้อที่มีป้ายสีแดง แล้วส่งใหม่ได้เลย</span>
          <ul className="et-after">
            {last.wrong.map((w) => <li key={w.label}><b>ข้อ {w.label}</b> {w.hint ? `ลองดู ${w.hint}` : ''}</li>)}
          </ul>
        </div>
      )}

      {qs.map((q) => (
        <fieldset key={q.id} className={'gq' + (wrongSet.has(q.label) ? ' redo' : '')}>
          <legend><span className="gq-n">{q.label}</span><span>{q.question}</span></legend>
          {wrongSet.has(q.label) && <p className="redo-tag">ข้อนี้ยังไม่ถูก</p>}
          {q.figure && <BalanceFig fig={q.figure} />}
          {q.kind === 'steps' ? (
            <StepsPick q={q} value={d.ans[q.id]} onChange={(v) => setAns(q.id, v)} />
          ) : (
            (q.choices || []).map((c, ci) => (
              <label key={ci} className={'choice' + (c?.bar ? ' bar-choice' : '') + (d.ans[q.id] === ci ? ' on' : '')}>
                <input type="radio" name={`b${q.id}`} checked={d.ans[q.id] === ci} onChange={() => setAns(q.id, ci)}
                  aria-label={c?.bar ? `บาร์โมเดลแบบที่ ${ci + 1}` : undefined} />
                {c?.bar ? <BarFigure fig={c.bar} small /> : <span className={/=/.test(c) ? 'mono-eq' : undefined}>{c}</span>}
              </label>
            ))
          )}
        </fieldset>
      ))}

      <fieldset className="gq">
        <legend><span className="gq-n">5</span><span>เรื่องที่ฉันยังไม่มั่นใจ</span></legend>
        <div className="gl-chips">
          {BAL_UNSURE.map(([id, name]) => (
            <label key={id} className={'gl-chip radio' + (d.unsure === id ? ' on' : '')}>
              <input type="radio" name="bal-unsure" checked={d.unsure === id} onChange={() => { setErr(''); setSaved({ ...d, unsure: id }) }} />
              {name}
            </label>
          ))}
        </div>
      </fieldset>

      <ul className="g-criteria" aria-label="ความครบของคำตอบ">
        <li className={qs.length && done === qs.length ? 'met' : ''}><Check size={14} />ตอบแล้ว {done}/{qs.length} ข้อ</li>
        <li className={d.unsure ? 'met' : ''}><Check size={14} />เลือกเรื่องที่ยังไม่มั่นใจ (ข้อ 5)</li>
      </ul>

      {qs.length === 0 && <div className="alert warn">ยังไม่มีโจทย์ ให้แจ้งครู</div>}
      {err && <div className="alert" role="alert">{err}</div>}
      <button className="btn primary block" disabled={busy || !ready}>{busy ? 'กำลังตรวจ…' : last ? 'ส่งอีกครั้ง' : 'ส่งเช็กความเข้าใจ'}</button>
    </form>
  )
}

function BalSolutions({ list, phet }) {
  if (!list?.length) return null
  return (
    <section className="card sol">
      <h2>เฉลยทีละขั้น</h2>
      <p className="muted">ทบทวนก่อนย้ายสถานี วิธีเดียวกับที่ครูสาธิตบนตาชั่ง</p>
      <ol className="sol-list">
        {list.map((s) => (
          <li key={s.id}>
            <div className="sol-head"><span className="gq-n">{s.label}</span><b className="mono-eq">{s.answer}</b></div>
            {s.bar && <BarFigure fig={s.bar} small />}
            {s.text && <p>{s.text}</p>}
          </li>
        ))}
      </ol>
      {phet && (
        <>
          <p className="muted bal-more">ยังมีเวลา? ลองด่าน Solve It! ระดับ 1–2 ใน PhET</p>
          <a className="btn block" href={phet} target="_blank" rel="noopener noreferrer">เปิด PhET Equality Explorer</a>
        </>
      )}
    </section>
  )
}

// Station 2: เกม Bee Math ส่งผลเข้าระบบเอง (supabase/migrate_game_link.sql)
// ปุ่มเปิดเกมแนบ token ของการเช็คอินนี้ไป เกมรายงานทุกครั้งที่จบบทเรียน/ผึ้งเร่งรีบ หน้านี้ดึงผลมาทุก 5 วินาที
// ถึงเกณฑ์แล้วนักเรียนเลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อแล้วส่ง · เกมส่งผลไม่ได้ (เช่น ฐานข้อมูลยังไม่ได้อัปเดต) ใช้แบบฟอร์มกรอกเอง
function GameEvidence({ station, student, local, mine, onDone }) {
  const [token, setToken] = useLocal(`src_gtok_${local.checkin_id}`, null)
  const [linkErr, setLinkErr] = useState(false)
  const [manual, setManual] = useState(false)
  const [unsure, setUnsure] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (token) return
    api.rpc('student_game_link', { p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code })
      .then(({ data, error }) => { if (error || !data?.token) setLinkErr(true); else setToken(data.token) })
  }, [token, local, student.id, setToken])

  if (manual || linkErr) {
    return <GameManual station={station} student={student} local={local} onDone={onDone}
      note={linkErr ? 'ระบบยังเชื่อมกับเกมไม่ได้ กรอกหลักฐานเองด้านล่าง' : null}
      onBack={linkErr ? null : () => setManual(false)} />
  }

  const rules = station?.rules || {}
  const minL = rules.min_lessons ?? 2
  const minT = rules.min_timed ?? 8
  const base = rules.game_url || GAME_URL
  const live = mine?.details?.kind === 'game_live' ? mine.details : {}
  const lessons = live.lessons || []
  const timed = live.timed ?? 0
  const heard = (live.reports || 0) > 0
  const lessonsOk = lessons.length >= minL
  const timedOk = timed >= minT
  const playOk = lessonsOk || timedOk
  const lastLesson = lessons.length ? GAME_LESSON_NAME[lessons[lessons.length - 1]] : null
  // ลิงก์เกม: token + เกณฑ์ + ความคืบหน้า + หน้านี้ (เกมแสดงแถบภารกิจและปุ่มพากลับมาส่ง) · เปิดในแท็บเดิม ไม่ต้องสลับแท็บ
  const back = `${location.origin}${location.pathname}#/station/${station?.id ?? 2}`
  const url = token ? `${base}${base.includes('?') ? '&' : '?'}` + new URLSearchParams({
    station: token, goal: `${minL}.${minT}`, have: `${lessons.length}.${timed}`, back,
  }) : base

  // กลับมาจากเกม (หรือเพิ่งครบระหว่างเปิดหน้านี้) → ติ๊กภารกิจเด้ง แล้วเลื่อนไปที่คำถามสุดท้ายให้เอง
  const askRef = useRef(null)
  const wasOk = useRef(playOk)
  const [justMet, setJustMet] = useState(false)
  useEffect(() => {
    let came = false
    try { came = sessionStorage.getItem(`src_gplay_${local.checkin_id}`) === '1' } catch { /* ignore */ }
    const fresh = playOk && (!wasOk.current || came)
    wasOk.current = playOk
    if (!fresh) return
    try { sessionStorage.removeItem(`src_gplay_${local.checkin_id}`) } catch { /* ignore */ }
    setJustMet(true)
    buzz([20, 60, 20])
    const t = setTimeout(() => askRef.current?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }), 500)
    return () => clearTimeout(t)
  }, [playOk, local.checkin_id])
  const opened = () => { try { sessionStorage.setItem(`src_gplay_${local.checkin_id}`, '1') } catch { /* ignore */ } }

  async function submit(e) {
    e.preventDefault()
    if (!playOk || !unsure) return
    setBusy(true); setErr('')
    const { error } = await api.rpc('student_submit_game_auto', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code, p_unsure: unsure,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    buzz(30)
    onDone()
  }

  return (
    <form className="card game-auto" onSubmit={submit}>
      <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
      <h2>{playOk ? 'ครบภารกิจแล้ว เหลืออีกขั้นเดียว' : 'เล่นเกมได้เลย'}</h2>
      {!playOk && (
        <ol className="ga-steps">
          <li className={heard ? 'done' : 'now'}>เปิดเกม Bee Math</li>
          <li className={heard ? 'now' : ''}>เล่นให้ครบภารกิจ เกมนับให้เอง</li>
          <li>ครบแล้วกดส่งในเกมได้เลย หรือกลับมาส่งที่หน้านี้</li>
        </ol>
      )}
      <a className={'btn block game-open' + (playOk ? '' : ' primary') + (token ? '' : ' wait')} href={url}
        aria-disabled={!token} onClick={(e) => { if (!token) e.preventDefault(); else opened() }}>
        {!token ? 'กำลังเตรียมลิงก์เกม…' : playOk ? 'กลับไปเล่นเกมต่อ' : heard ? 'เล่นเกมต่อ' : 'เปิดเกม Bee Math'}
      </a>

      <h3 className="ga-h">ภารกิจสถานีนี้</h3>
      <ul className="ga-missions" aria-live="polite">
        <li className={lessonsOk ? 'met' + (justMet ? ' just' : '') : ''}>
          <span className="ga-hex" aria-hidden="true">{lessonsOk && <Check size={16} />}</span>
          <span className="ga-txt"><b>ผ่านบทเรียนในเกม {minL} บท</b>
            <small>{lastLesson ? `ล่าสุด: ${lastLesson}` : 'ยังไม่มีบทที่ผ่าน'}</small></span>
          <span className="ga-n mono">{Math.min(lessons.length, minL)}/{minL}</span>
        </li>
        <li className={timedOk ? 'met' + (justMet ? ' just' : '') : ''}>
          <span className="ga-hex" aria-hidden="true">{timedOk && <Check size={16} />}</span>
          <span className="ga-txt"><b>หรือ ผึ้งเร่งรีบ ถูก {minT} ข้อ</b>
            <small>{timed ? `ดีที่สุดตอนนี้ ${timed} ข้อ` : 'อยู่ในแท็บฝึกฝนของเกม'}</small></span>
          <span className="ga-n mono">{Math.min(timed, minT)}/{minT}</span>
        </li>
      </ul>
      {!heard && token && <p className="muted ga-wait">ยังไม่ได้รับผลจากเกม ต้องเปิดเกมจากปุ่มด้านบนเท่านั้น ระบบจึงรู้ว่าเป็นของเรา</p>}

      {playOk && (
        <fieldset className={'gq ga-unsure' + (justMet ? ' just' : '')} ref={askRef}>
          <legend>ตอนนี้ยังไม่มั่นใจเรื่องไหน</legend>
          <div className="gl-chips">
            {UNSURE.map(([id, name]) => (
              <label key={id} className={'gl-chip radio' + (unsure === id ? ' on' : '')}>
                <input type="radio" name="unsure" checked={unsure === id} onChange={() => { setErr(''); setUnsure(id) }} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {err && <div className="alert" role="alert">{err}</div>}
      {playOk && <button className="btn primary block" disabled={busy || !unsure}>{busy ? 'กำลังส่ง…' : 'ส่งและผ่านสถานี'}</button>}
      <button type="button" className="link ga-manual" onClick={() => setManual(true)}>เกมไม่ส่งผลมา? กรอกหลักฐานเอง</button>
    </form>
  )
}

// แบบฟอร์มกรอกเอง (ใช้เมื่อเกมส่งผลไม่ได้): บอกว่าได้เรียนอะไรจากเกม 4 ข้อ ระบบตรวจสมการด้วยการแทนค่าทันที
// เกณฑ์ผ่าน (ตรวจซ้ำที่เซิร์ฟเวอร์): สมการถูก และ (ผ่านบทเรียน >= min_lessons หรือ ผึ้งเร่งรีบ >= min_timed)
const EMPTY_GAME = { lessons: [], eq: '', x: '', timed: '', unsure: '' }
function GameManual({ station, student, local, onDone, note, onBack }) {
  const rules = station?.rules || {}
  const minL = rules.min_lessons ?? 2
  const minT = rules.min_timed ?? 8
  const url = rules.game_url || GAME_URL
  // เก็บร่างไว้ในเครื่อง: สลับไปแท็บเกมแล้วกลับมา ข้อมูลที่กรอกไม่หาย
  const [saved, setSaved] = useLocal(`src_game_${local.checkin_id}`, EMPTY_GAME)
  const d = { ...EMPTY_GAME, ...(saved || {}) }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (patch) => { setErr(''); setSaved({ ...d, ...patch }) }
  const toggle = (id) => set({ lessons: d.lessons.includes(id) ? d.lessons.filter((x) => x !== id) : [...d.lessons, id] })

  const chk = useMemo(() => checkEquation(d.eq, d.x), [d.eq, d.x])
  const timedValid = d.timed === '' || /^\d{1,3}$/.test(d.timed)
  const timedN = d.timed !== '' && timedValid ? parseInt(d.timed, 10) : 0
  const eqOk = chk.status === 'ok'
  const playOk = d.lessons.length >= minL || timedN >= minT
  const ready = eqOk && playOk && !!d.unsure && timedValid

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true); setErr('')
    const { error } = await api.rpc('student_submit_game', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code,
      p_lessons: d.lessons, p_equation: d.eq, p_x: d.x, p_timed: d.timed === '' ? null : timedN, p_unsure: d.unsure,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setSaved(null)
    onDone()
  }

  const eqMsg = {
    ok: <><Check size={16} /> แทน x = {d.x.trim()}: {chk.sub} ได้ {fmtNum(chk.lhs)} = {fmtNum(chk.rhs)} เป็นจริง</>,
    false: <>แทน x = {d.x.trim()}: {chk.sub} ได้ข้างซ้าย {fmtNum(chk.lhs)} แต่ข้างขวา {fmtNum(chk.rhs)} ยังไม่เท่ากัน ลองตรวจอีกครั้ง</>,
    trivial: <>ใส่สมการจากเกมที่ต้องคำนวณ เช่น 3x + 4 = 19 ไม่ใช่แค่ x = คำตอบ</>,
    badx: <>ค่า x ต้องเป็นตัวเลข เช่น 5, -3 หรือ 2.5</>,
    invalid: <>ยังอ่านสมการไม่ได้ ลองเขียนแบบ 3x + 4 = 19 หรือ 2(x + 3) = 14</>,
  }[chk.status]

  return (
    <>
      {note && <div className="alert warn">{note}</div>}
      {onBack && <button type="button" className="link ga-manual" onClick={onBack}>กลับไปใช้ผลจากเกม</button>}
      <section className="card game-intro">
        <h2>ที่สถานีนี้ ฉันจะ…</h2>
        <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
        <ul className="can-do">
          <li><StationHex color={BEE[2].color} size={16} />บอกได้ว่า x ในสมการคืออะไร</li>
          <li><StationHex color={BEE[2].color} size={16} />ตรวจได้ว่าคำตอบถูกไหม ด้วยการแทนค่ากลับลงไป</li>
          <li><StationHex color={BEE[2].color} size={16} />แก้สมการอย่าง 3x + 4 = 19 ได้</li>
        </ul>
        <a className="btn primary block game-open" href={url} target="_blank" rel="noopener noreferrer">เปิดเกม Bee Math</a>
        <details className="game-paths">
          <summary>เล่นอะไรในเกมดี</summary>
          <p><b>เพิ่งเริ่มเรียนเรื่องนี้</b> เลือก "เริ่มจากพื้นฐาน" เล่นบทที่ 1 ให้ผ่านทีละบทเรียน แล้วไปเล่น "ผึ้งเร่งรีบ" ในแท็บฝึกฝน</p>
          <p><b>มั่นใจแล้ว</b> เลือก "ทดสอบวัดระดับ" แล้วเล่นบทเรียนที่เกมพาไป เช่น สมการสองขั้นตอน หรือแก้สมการด้วยบาร์โมเดล</p>
          <p className="muted">ใช้มือถือเครื่องเดิมและเบราว์เซอร์เดิม ความคืบหน้าในเกมจะไม่หาย</p>
        </details>
      </section>

      <form className="card game-form" onSubmit={submit}>
        <h2>ส่งหลักฐานว่าได้เรียนอะไร</h2>

        <fieldset className="gq">
          <legend><span className="gq-n">1</span>บทเรียนที่ฉันเล่นผ่าน</legend>
          {GAME_LESSONS.map((g) => (
            <div key={g.unit} className="gl-unit">
              <small>{g.unit}</small>
              <div className="gl-chips">
                {g.items.map(([id, name]) => (
                  <label key={id} className={'gl-chip' + (d.lessons.includes(id) ? ' on' : '')}>
                    <input type="checkbox" checked={d.lessons.includes(id)} onChange={() => toggle(id)} />
                    <Check size={14} />{name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset className="gq">
          <legend><span className="gq-n">2</span>สมการ 1 ข้อที่ฉันแก้ได้ในเกม</legend>
          <div className="eq-row">
            <label className="eq-field">สมการ
              <input type="text" value={d.eq} onChange={(e) => set({ eq: e.target.value })} placeholder="3x + 4 = 19"
                autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={80} aria-describedby="eq-msg" />
            </label>
            <label className="eq-field x">x =
              <input type="text" value={d.x} onChange={(e) => set({ x: e.target.value })} placeholder="5"
                autoComplete="off" maxLength={20} aria-describedby="eq-msg" />
            </label>
          </div>
          <p id="eq-msg" className={'eq-msg ' + chk.status} aria-live="polite">
            {eqMsg || 'พิมพ์สมการและค่า x แล้วระบบจะแทนค่าให้ดูว่าเป็นจริงไหม'}
          </p>
        </fieldset>

        <fieldset className="gq">
          <legend><span className="gq-n">3</span>ผึ้งเร่งรีบ: ข้อที่ถูกมากที่สุด</legend>
          <div className="timed-row">
            <input type="text" inputMode="numeric" value={d.timed} onChange={(e) => set({ timed: e.target.value.trim() })}
              maxLength={3} autoComplete="off" aria-label="จำนวนข้อที่ถูกในผึ้งเร่งรีบ" placeholder="0" />
            <span>ข้อ</span>
            <small className="muted">ไม่ได้เล่นเว้นว่างได้</small>
          </div>
          {!timedValid && <p className="eq-msg false">กรอกเป็นจำนวนเต็ม เช่น 9</p>}
        </fieldset>

        <fieldset className="gq">
          <legend><span className="gq-n">4</span>เรื่องที่ฉันยังไม่มั่นใจ</legend>
          <div className="gl-chips">
            {UNSURE.map(([id, name]) => (
              <label key={id} className={'gl-chip radio' + (d.unsure === id ? ' on' : '')}>
                <input type="radio" name="unsure" checked={d.unsure === id} onChange={() => set({ unsure: id })} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        <ul className="g-criteria" aria-label="เกณฑ์ผ่านสถานี">
          <li className={eqOk ? 'met' : ''}><Check size={14} />แก้สมการได้ถูกต้อง (ข้อ 2)</li>
          <li className={playOk ? 'met' : ''}><Check size={14} />ผ่านบทเรียน {d.lessons.length}/{minL} บท หรือ ผึ้งเร่งรีบ {timedN}/{minT} ข้อ</li>
          <li className={d.unsure ? 'met' : ''}><Check size={14} />เลือกเรื่องที่ยังไม่มั่นใจ (ข้อ 4)</li>
        </ul>

        {err && <div className="alert" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy || !ready}>{busy ? 'กำลังส่ง…' : 'ส่งหลักฐาน'}</button>
      </form>
    </>
  )
}

// Station 3: อ่านนิทาน "ผจญภัยไขปริศนาบาร์โมเดล" แล้วทำ Exit Ticket ที่สุ่มจากคลังข้อสอบ (แต่ละคนได้โจทย์ไม่เหมือนกัน)
// ผ่านเมื่อถูกอย่างน้อย rules.min_correct ข้อ (ตรวจที่เซิร์ฟเวอร์) ยังไม่ผ่านบอกข้อที่ผิดพร้อมหน้านิทานที่ควรอ่าน แล้วส่งใหม่ได้
// rules.book_url (ถ้ามี) = ลิงก์นิทานให้นักเรียนเปิดอ่านบนมือถือ
function ExitTicket({ ctx, station, mine, student, local, onDone }) {
  const qs = ctx.questions
  // ฐานข้อมูลยังไม่ได้รัน migrate_exit_ticket_bar.sql → ใช้แบบเดิม
  if (!qs.some((q) => q.kind)) return <ExitTicketLegacy ctx={ctx} student={student} local={local} onDone={onDone} />
  return <BarExitTicket qs={qs} station={station} mine={mine} student={student} local={local} onDone={onDone} />
}

const EMPTY_EXIT = { ans: {}, unsure: '' }
function BarExitTicket({ qs, station, mine, student, local, onDone }) {
  const need = Math.min(qs.length, station?.rules?.min_correct ?? 4)
  const [saved, setSaved] = useLocal(`src_exit_${local.checkin_id}`, EMPTY_EXIT)
  const d = { ...EMPTY_EXIT, ...(saved || {}) }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [result, setResult] = useState(null)
  // ผลครั้งก่อน: จากการส่งเมื่อกี้ หรือจากฐานข้อมูล (กรณีรีเฟรชหน้า)
  const last = result || (mine?.details?.kind === 'exit' && mine.status !== 'passed'
    ? { score: mine.score, max_score: mine.max_score, attempts: mine.details.attempts, wrong: (mine.details.wrong || []).map((label) => ({ label, hint: qs.find((q) => q.label === label)?.hint })) }
    : null)
  const wrongSet = new Set((last?.wrong || []).map((w) => w.label))
  const setAns = (id, v) => { setErr(''); setSaved({ ...d, ans: { ...d.ans, [id]: v } }) }
  const numOk = (v) => /^\s*-?\d+(\.\d+)?\s*$/.test(String(v ?? '').replace(/[−–—]/g, '-'))
  const answered = (q) => q.kind === 'number' ? numOk(d.ans[q.id]) : d.ans[q.id] !== undefined
  const done = qs.filter(answered).length
  const ready = done === qs.length && !!d.unsure
  const topRef = useRef(null)

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true); setErr('')
    const p_answers = Object.fromEntries(qs.map((q) => [q.id, q.kind === 'number' ? String(d.ans[q.id]).trim() : d.ans[q.id]]))
    const { data, error } = await api.rpc('student_submit_exit_ticket', {
      p_checkin_id: local.checkin_id, p_student_id: student.id, p_code: local.code, p_answers, p_unsure: d.unsure,
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    if (data?.status === 'passed') { setSaved(null); buzz(30); onDone(); return }
    setResult(data); buzz([60, 40, 60])
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    onDone()
  }

  return (
    <>
      <section className="card game-intro">
        <h2>ที่สถานีนี้ ฉันจะ…</h2>
        <p className="ok-chip"><Check size={14} />เช็คอินแล้ว</p>
        <ul className="can-do">
          <li><StationHex color={BEE[3].color} size={16} />วาดแท่งแทนจำนวนจากเรื่องได้ ทั้งต่อกัน เทียบกัน และแบ่งเท่า ๆ กัน</li>
          <li><StationHex color={BEE[3].color} size={16} />เขียนสมการจากแท่ง แล้วแก้สมการได้</li>
          <li><StationHex color={BEE[3].color} size={16} />แทนค่ากลับไปตรวจคำตอบได้</li>
        </ul>
        <p className="bb-note">อ่านนิทาน <b>ผจญภัยไขปริศนาบาร์โมเดล</b> ให้ถึงหน้า 28 (ตัวเลขที่หายไปครบ 5 ข้อ) แล้วทำ Exit Ticket ด้านล่าง</p>
        {station?.rules?.book_url && (
          <a className="btn block bb-book" href={station.rules.book_url} target="_blank" rel="noreferrer">เปิดอ่านนิทาน</a>
        )}
      </section>

      <form className="card game-form exit-form" onSubmit={submit} ref={topRef}>
        <h2>Exit Ticket</h2>
        <p className="muted exit-sub">โจทย์ของแต่ละคนไม่ซ้ำกัน ตอบถูก {need} จาก {qs.length} ข้อขึ้นไปจึงผ่าน ยังไม่ผ่านแก้แล้วส่งใหม่ได้</p>

        {last && (
          // ส่งเมื่อกี้ (ไม่ใช่รีเฟรช) → เฉลยทีละข้อ: ถูกเด้งสีน้ำผึ้ง ผิดเป็นสีแดงแล้วสั่น จากนั้นคำแนะนำค่อยขึ้น
          <div className={'exit-retry' + (result ? ' play' : '')} role="status" key={last.attempts} style={{ '--n': qs.length }}>
            <Bee mood="confused" size={64} className="exit-bee" />
            <b>ได้ {last.score}/{last.max_score} ยังไม่ผ่าน{last.attempts > 1 ? ` (ส่งครั้งที่ ${last.attempts})` : ''}</b>
            <ol className="et-marks" aria-hidden="true">
              {qs.map((q, i) => {
                const bad = wrongSet.has(q.label)
                return (
                  <li key={q.id} className={bad ? 'bad' : 'good'} style={{ '--i': i }}>
                    <span>{bad ? <svg width="14" height="14" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg> : <Check size={16} />}</span>
                    <small>ข้อ {q.label}</small>
                  </li>
                )
              })}
            </ol>
            <span className="et-after">แก้ข้อที่มีป้ายสีแดง แล้วส่งใหม่ได้เลย</span>
            <ul className="et-after">
              {last.wrong.map((w) => <li key={w.label}><b>ข้อ {w.label}</b> {w.hint ? `ลองดู ${w.hint}` : ''}</li>)}
            </ul>
          </div>
        )}

        {qs.map((q) => (
          <fieldset key={q.id} className={'gq' + (wrongSet.has(q.label) ? ' redo' : '')}>
            <legend><span className="gq-n">{q.label}</span><span>{q.question}</span></legend>
            {wrongSet.has(q.label) && <p className="redo-tag">ข้อนี้ยังไม่ถูก</p>}
            {q.figure && <BarFigure fig={q.figure} />}
            {q.kind === 'number' ? (
              <div className="timed-row num-row">
                <input type="text" inputMode="decimal" value={d.ans[q.id] ?? ''} onChange={(e) => setAns(q.id, e.target.value)}
                  maxLength={12} autoComplete="off" aria-label={`คำตอบข้อ ${q.label}`} placeholder="?" />
                {q.unit && <span>{q.unit}</span>}
                {d.ans[q.id] && !numOk(d.ans[q.id]) && <small className="eq-msg false">ใส่เป็นตัวเลข เช่น 7</small>}
              </div>
            ) : (
              (q.choices || []).map((c, ci) => (
                <label key={ci} className={'choice' + (d.ans[q.id] === ci ? ' on' : '')}>
                  <input type="radio" name={`q${q.id}`} checked={d.ans[q.id] === ci} onChange={() => setAns(q.id, ci)} />
                  <span className="mono-eq">{c}</span>
                </label>
              ))
            )}
          </fieldset>
        ))}

        <fieldset className="gq">
          <legend><span className="gq-n">5</span><span>ขั้นที่ฉันยังไม่มั่นใจ</span></legend>
          <div className="gl-chips">
            {BAR_UNSURE.map(([id, name]) => (
              <label key={id} className={'gl-chip radio' + (d.unsure === id ? ' on' : '')}>
                <input type="radio" name="unsure" checked={d.unsure === id} onChange={() => { setErr(''); setSaved({ ...d, unsure: id }) }} />
                {name}
              </label>
            ))}
          </div>
        </fieldset>

        <ul className="g-criteria" aria-label="ความครบของคำตอบ">
          <li className={done === qs.length ? 'met' : ''}><Check size={14} />ตอบแล้ว {done}/{qs.length} ข้อ</li>
          <li className={d.unsure ? 'met' : ''}><Check size={14} />เลือกขั้นที่ยังไม่มั่นใจ (ข้อ 5)</li>
        </ul>

        {err && <div className="alert" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy || !ready}>{busy ? 'กำลังตรวจ…' : last ? 'ส่ง Exit Ticket อีกครั้ง' : 'ส่ง Exit Ticket'}</button>
      </form>
    </>
  )
}

// บาร์โมเดลแบบในนิทาน: แต่ละแถวคือแท่ง 1 แท่ง ความยาวตามค่าจริง ส่วนที่ยังไม่รู้ (x) เป็นสีฟ้า ส่วนที่ตัดออกหรือยังขาดเป็นเส้นประ
function BarFigure({ fig, small }) {
  const rows = fig?.rows || []
  const sum = (r) => r.reduce((n, s) => n + (Number(s.w) || 1), 0)
  const max = Math.max(1, ...rows.map(sum))
  const label = rows.map((r, i) => `แท่ง${i === 0 ? 'บน' : 'ล่าง'}: ${r.map((s) => s.ghost ? `${s.t} (เส้นประ)` : s.t).join(', ')}`).join(' · ')
  return (
    <div className={'bar-fig' + (small ? ' small' : '')} role="img" aria-label={label}>
      {rows.map((r, i) => (
        <div key={i} className="bar-row" style={{ width: `${(sum(r) / max) * 100}%` }}>
          {r.map((s, j) => (
            <span key={j} className={'bar-seg' + (s.ghost ? ' ghost' : s.x ? ' unk' : '') + (i > 0 ? ' total' : '')} style={{ flexGrow: Number(s.w) || 1 }}>{s.t}</span>
          ))}
        </div>
      ))}
    </div>
  )
}

// เฉลยทีละขั้น แสดงหลังผ่าน Station 3
function Solutions({ list }) {
  if (!list?.length) return null
  return (
    <section className="card sol">
      <h2>เฉลยทีละขั้น</h2>
      <p className="muted">ทบทวนก่อนย้ายสถานี วิธีเดียวกับในนิทาน</p>
      <SolList list={list} />
    </section>
  )
}
function SolList({ list }) {
  return (
    <ol className="sol-list">
      {list.map((s) => (
        <li key={s.id}>
          <div className="sol-head"><span className="gq-n">{s.label}</span><b className="mono-eq">{s.answer}</b></div>
          {s.figure && <BarFigure fig={s.figure} small />}
          {s.text && <p>{s.text}</p>}
        </li>
      ))}
    </ol>
  )
}

function ExitTicketLegacy({ ctx, student, local, onDone }) {
  const [ans, setAns] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const qs = ctx.questions
  const all = qs.every((q) => ans[q.id] !== undefined)
  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await api.rpc('student_submit_exit_ticket', {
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
// หกเหลี่ยมสีน้ำผึ้งและสีสถานีโปรยลงมาครั้งเดียว (ครบ 3 สถานี)
const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  l: (i * 37) % 100, d: ((i * 7) % 10) / 12, r: (i * 53) % 360, s: 0.7 + ((i * 3) % 5) / 8,
  c: ['var(--honey)', BEE[1].color, BEE[2].color, BEE[3].color, 'var(--honey-2)'][i % 5],
}))
function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {CONFETTI.map((p, i) => <i key={i} style={{ '--l': `${p.l}%`, '--d': `${p.d}s`, '--r': `${p.r}deg`, '--s': p.s, '--c': p.c }} />)}
    </div>
  )
}

function MoveBar({ to, title, note }) {
  return (
    <div className="bs-move" role="status" style={{ '--to': BEE[to].color }}>
      <div className="bs-move-txt">
        <b>{title}</b>
        {note && <span>{note}</span>}
      </div>
      <Link to={`/station/${to}`} className="bs-go">
        <StationHex color="#fff" size={22} id={to} />ไป Station {to}
      </Link>
    </div>
  )
}

function NextButton({ to }) {
  return (
    <Link to={`/station/${to}`} className="bs-go block" style={{ '--to': BEE[to].color }}>
      <StationHex color="#fff" size={24} id={to} />ไป Station {to}
    </Link>
  )
}

function Done({ stationId, mine, student, session, passedAll, group, over }) {
  const g = student.group_no
  const r = session.current_round
  const nowAt = expectedStation(g, r)
  // ระบบขึ้นรอบใหม่แล้ว และสถานีของรอบนี้ยังไม่ผ่าน → ย้ายได้เลย
  const moveNow = nowAt !== stationId && !passedAll.includes(nowAt) ? nowAt : null
  const next = !moveNow && r < 3 ? expectedStation(g, r + 1) : null
  const allDone = passedAll.length === 3
  const cele = firstTime(`src_cele_${mine.id}`)
  const celeAll = firstTime(allDone && cele ? `src_cele_all_${session.id}_${student.id}` : null)
  useEffect(() => { if (cele) buzz(celeAll ? [40, 60, 40, 60, 120] : [30, 50, 60]) }, [cele, celeAll])
  return (
    <>
      {moveNow && <MoveBar to={moveNow} title="ถึงเวลาย้ายแล้ว!" note={`รอบที่ ${r} กลุ่ม ${g} ไปที่ Station ${moveNow}`} />}
      <section className={'card center done' + (celeAll ? ' cele-all' : '')}>
        {celeAll && <Confetti />}
        <div className="check"><Bee mood="happy" size={112} className={celeAll ? 'cele-twirl' : 'bee-pop'} outfit={allDone ? 'cap' : undefined} /></div>
        <h2 className="done-h"><StationHex color={BEE[stationId].color} size={30} id={stationId} play={cele} delay={300} />ผ่าน Station {stationId} แล้ว</h2>
        {mine.max_score ? <p className="score">คะแนน {mine.score}/{mine.max_score}</p> : null}
        {group?.length ? (
          <GroupHive members={group} student={student} freshKey={`${student.id}-${stationId}`} celebrate={cele}
            stuck={nowAt === stationId && !over ? group.filter((m) => m.id !== student.id && !m.passed.includes(stationId)) : []} stationId={stationId} />
        ) : <ProgressDots passedAll={passedAll} />}
        {allDone ? (
          <p className={celeAll ? 'cele-all-msg' : undefined}>ครบทุกสถานีแล้ว เยี่ยมมาก!</p>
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

// สมุดผึ้งของฉัน: สิ่งที่ทำในแต่ละสถานี และเรื่องที่ยังไม่มั่นใจพร้อมที่ฝึกต่อ
function Recap({ ctx, reveal = false }) {
  const r = useMemo(() => myRecap({ checkins: ctx.my_checkins, questions: ctx.questions, balance: ctx.balance }), [ctx])
  return (
    <section className={'card recap' + (reveal ? ' reveal' : '')}>
      <h2>สมุดผึ้งของฉัน</h2>
      <ul className="recap-rows">
        {r.rows.map((x, i) => (
          <li key={x.st} className={x.passed ? 'on' : ''} style={{ '--c': BEE[x.st].color, '--soft': BEE[x.st].soft, '--i': i }}>
            <StationHex color={BEE[x.st].color} size={30} id={x.st} />
            <span><small>S{x.st} · {BEE[x.st].short}</small><b>{x.line}</b></span>
          </li>
        ))}
      </ul>
      {r.next.length > 0 ? (
        <>
          <h3>ฝึกต่อที่บ้าน</h3>
          <NextList next={r.next} />
        </>
      ) : r.passed === 3 ? <p className="muted">ไม่มีเรื่องที่บอกว่ายังไม่มั่นใจ ลองเล่นผึ้งเร่งรีบในเกมเพื่อทำให้เร็วขึ้นอีก</p> : null}
    </section>
  )
}

function NextList({ next }) {
  return (
    <>
      <ul className="recap-next">
        {next.map((n, i) => (
          <li key={n.topic} style={{ '--c': BEE[n.st].color, '--i': i + 3 }}>
            <b>{n.topic}</b>
            <span>{n.todo}</span>
          </li>
        ))}
      </ul>
      {next.some((n) => /Bee Math/.test(n.todo)) && (
        <a className="btn block" href={GAME_URL} target="_blank" rel="noopener noreferrer">เปิดเกม Bee Math</a>
      )}
    </>
  )
}

// หน้าจบกิจกรรม: แทนทั้งหน้าสถานี (ไม่มีสีสถานี ไม่มีนาฬิกา) · ฉลองครั้งเดียว
// ถ้าเพิ่งฉลองครบ 3 สถานีไปในหน้านี้แล้ว ไม่โปรยซ้ำ
function FinishPage({ ctx, student, onNotMe }) {
  const session = ctx.session
  const ended = session.status === 'ended'
  const r = useMemo(() => myRecap({ checkins: ctx.my_checkins, questions: ctx.questions, balance: ctx.balance }), [ctx])
  const n = r.passed
  const all = n === 3
  // เรียงตามรอบที่กลุ่มนี้ไปจริง
  const rows = [1, 2, 3].map((k) => r.rows.find((x) => x.st === expectedStation(student.group_no, k)))
  const justCeled = celeSeen.get(`src_cele_all_${session.id}_${student.id}`) === true
  const party = firstTime(all ? `src_fin_${session.id}_${student.id}` : null) && !justCeled
  const reveal = firstTime(`src_recap_${session.id}_${student.id}`)
  useEffect(() => { if (party) buzz([40, 60, 40, 60, 120]) }, [party])
  useEffect(() => { window.scrollTo(0, 0) }, [])
  const title = all ? 'ครบ 3 สถานีแล้ว!' : n ? `ผ่าน ${n} จาก 3 สถานี` : 'จบคาบแล้ว'
  const sub = all ? (ended ? 'ครูจบคาบแล้ว เก่งมาก' : 'หมดเวลาแล้ว รอครูสรุปท้ายคาบนะ')
    : n ? 'จบคาบแล้ว สถานีที่ยังไม่ผ่าน ให้แจ้งครูนะ'
      : 'ถ้าส่งงานไปแล้วแต่ไม่ขึ้น ให้แจ้งครูนะ'
  return (
    <div className="bee bee-st bee-fin">
      <header className="fin-top">
        <div className="fin-top-in">
          <Link to="/" className="bs-home" aria-label="Bee Math กลับหน้าแรก"><BeeLogo size={26} /></Link>
          <b>Bee Math</b>
          {ctx.classroom && <span className="bs-round">{ctx.classroom.name}</span>}
        </div>
      </header>
      <main className="wrap narrow step">
        <section className={'card center fin-hero' + (party ? ' cele-all' : '')}>
          {party && <Confetti />}
          <div className="fin-bee"><Bee mood={n ? 'happy' : 'wait'} size={120} className={party ? 'cele-twirl' : 'bee-pop'} outfit={all ? 'cap' : undefined} /></div>
          <h1>{title}</h1>
          <p className="fin-who">{student.number}. {student.name} · กลุ่ม {student.group_no}</p>
          <p className="fin-sub">{sub}</p>
        </section>

        <section className={'card recap' + (reveal ? ' reveal' : '')}>
          <h2>เส้นทางของฉันวันนี้</h2>
          <ul className="recap-rows">
            {rows.map((x, i) => (
              <li key={x.st} className={x.passed ? 'on' : ''} style={{ '--c': BEE[x.st].color, '--soft': BEE[x.st].soft, '--i': i }}>
                <StationHex color={BEE[x.st].color} size={30} id={x.st} />
                <span><small>รอบ {i + 1} · S{x.st} {BEE[x.st].short}</small><b>{x.line}</b></span>
                {x.passed && <i className="fin-ok" aria-label="ผ่าน"><Check size={16} /></i>}
              </li>
            ))}
          </ul>
          {ctx.group?.length ? <GroupHive members={ctx.group} student={student} /> : null}
        </section>

        {r.next.length > 0 ? (
          <section className="card recap">
            <h2>ฝึกต่อที่บ้าน</h2>
            <NextList next={r.next} />
          </section>
        ) : all ? <p className="fin-note">ไม่มีเรื่องที่บอกว่ายังไม่มั่นใจ ลองเล่นผึ้งเร่งรีบในเกม Bee Math เพื่อทำให้เร็วขึ้นอีก</p> : null}

        {ctx.solutions?.length ? (
          <details className="card fin-sol">
            <summary>ดูเฉลย Exit Ticket ของฉัน</summary>
            <SolList list={ctx.solutions} />
          </details>
        ) : null}

        <p className="fin-foot">
          <button type="button" className="link" onClick={onNotMe}>ไม่ใช่ฉัน</button>
          <Link to="/">กลับหน้าแรก</Link>
        </p>
      </main>
    </div>
  )
}

function ProgressDots({ passedAll }) {
  return (
    <div className="progress-dots">
      {[1, 2, 3].map((i) => (
        <span key={i} className={passedAll.includes(i) ? 'on' : ''} style={{ '--c': BEE[i].color }}><StationHex color={passedAll.includes(i) ? '#fff' : BEE[i].color} size={14} />S{i}</span>
      ))}
    </div>
  )
}

// รวงของกลุ่ม: 1 ช่อง = เพื่อน 1 คนผ่าน 1 สถานี · บอกชื่อเพื่อนที่ยังติดอยู่ที่สถานีนี้ ให้ช่วยกัน
function GroupHive({ members, student, freshKey, stuck = [], stationId, celebrate = false }) {
  const { got, total } = hiveCount(members)
  const fresh = useMemo(() => new Set(freshKey ? [freshKey] : []), [freshKey])
  // ตำแหน่งช่องของฉันในรวง (ให้น้องผึ้งบินมาหยดน้ำผึ้งตรงนั้น)
  const card = useRef(null)
  const [pt, setPt] = useState(null)
  useLayoutEffect(() => {
    if (!celebrate) return
    const el = card.current, cell = el?.querySelector('.hive-cell.fresh')
    if (!cell) return
    const a = el.getBoundingClientRect(), b = cell.getBoundingClientRect()
    setPt({ x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, w: a.width })
  }, [celebrate])
  const names = stuck.slice(0, 3).map((m) => m.name).join(', ') + (stuck.length > 3 ? ` และอีก ${stuck.length - 3} คน` : '')
  return (
    <div className={'hive-card' + (celebrate ? ' cele-on' : '')} ref={card} style={stationId ? { '--st': BEE[stationId].color } : undefined}>
      <div className="hive-head"><b>รวงของกลุ่ม {student.group_no}</b><span>{got}/{total} ช่อง</span></div>
      <Hive members={members} group={student.group_no} meId={student.id} fresh={fresh} />
      {pt && (
        <div className="cele" aria-hidden="true" style={{ '--x': `${pt.x}px`, '--y': `${pt.y}px`, '--fx': `${Math.round(pt.w - 36 - pt.x)}px` }}>
          <span className="cele-bee"><Bee mood="happy" size={46} quiet /></span>
          <i className="cele-drop" />
          <span className="cele-burst">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} style={{ '--a': `${i * 45 + 22}deg` }} />)}</span>
        </div>
      )}
      {got === total ? <p className="hive-help"><b>รวงเต็มแล้ว!</b> ทั้งกลุ่มผ่านครบทุกสถานี</p>
        : stuck.length ? <p className="hive-help">ยังไม่ผ่าน S{stationId}: {names} · ช่วยเพื่อนได้ รวงจะเต็มเร็วขึ้น</p>
        : <p className="hive-help">1 ช่อง = เพื่อน 1 คนผ่าน 1 สถานี</p>}
    </div>
  )
}

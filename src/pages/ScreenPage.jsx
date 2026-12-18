import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, advanceIfDue } from '../supabase'
import { BEE, expectedStation, fmtClock } from '../config'
import { useNow } from '../hooks'
import { beeLine } from '../commentary'
import { BeeLogo, Bee, StationHex, RoundMarks, Digits, CodeQr, Hive, hiveCount, CountUp } from '../bee.jsx'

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
        // ทุกเช็คอินของคาบ: ใช้ทั้งนับคนเข้าสถานีรอบนี้ และเติมรวงของกลุ่ม
        supabase.from('checkins').select('student_id, station_id, round, status, completed_at').eq('session_id', s.id),
      ])
      codes = k.data || []; checkins = c.data || []
    }
    // เฉพาะรายชื่อห้องที่กำลังเรียน (ฐานข้อมูลรุ่นก่อนหลายห้องไม่มี classroom_id → ใช้ทุกคน)
    let sq = supabase.from('students').select('id, group_no, number, name').eq('active', true).order('number')
    if (s?.classroom_id) sq = sq.eq('classroom_id', s.classroom_id)
    const { data: students } = await sq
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

  // รวงของแต่ละกลุ่ม: สมาชิก + สถานีที่ผ่านแล้ว
  const hives = useMemo(() => {
    const out = {}
    for (const g of [1, 2, 3]) {
      out[g] = (d?.students || []).filter((x) => x.group_no === g).map((m) => ({
        ...m, passed: (d?.checkins || []).filter((c) => c.student_id === m.id && c.status === 'passed').map((c) => c.station_id),
      }))
    }
    return out
  }, [d])
  // ประกาศล่าสุด: ใครผ่านสถานีไหน (3 รายการล่าสุด)
  const feed = useMemo(() => {
    const byId = Object.fromEntries((d?.students || []).map((x) => [x.id, x]))
    return (d?.checkins || []).filter((c) => c.status === 'passed' && c.completed_at && byId[c.student_id])
      .sort((a, b) => b.completed_at.localeCompare(a.completed_at)).slice(0, 3)
      .map((c) => ({ ...c, who: byId[c.student_id] }))
  }, [d])

  // มีคนผ่านใหม่ → ช่องรวงเด้ง + เสียง · กลุ่มไหนรวงเต็มเป็นครั้งแรก → ฉลองบนจอ
  const seen = useRef(null)
  const [fresh, setFresh] = useState(() => new Set())
  const [party, setParty] = useState(null)
  const [sound, setSound] = useState(() => localStorage.getItem('src_screen_sound') === '1')
  const audio = useRef(null)
  useEffect(() => {
    if (!d) return
    const keys = d.checkins.filter((c) => c.status === 'passed').map((c) => `${c.student_id}-${c.station_id}`)
    const full = [1, 2, 3].filter((g) => hives[g].length && hiveCount(hives[g]).got === hiveCount(hives[g]).total)
    if (seen.current && seen.current.session === d.s?.id) {
      const added = keys.filter((k) => !seen.current.keys.has(k))
      const newFull = full.filter((g) => !seen.current.full.has(g))
      if (added.length) {
        setFresh(new Set(added))
        if (sound) chime(audio, newFull.length ? 'full' : 'pass')
      }
      if (newFull.length) setParty({ g: newFull[0], id: Date.now() })
    }
    seen.current = { session: d.s?.id, keys: new Set(keys), full: new Set(full) }
  }, [d, hives, sound])
  useEffect(() => {
    if (!fresh.size) return
    const t = setTimeout(() => setFresh(new Set()), 6000)
    return () => clearTimeout(t)
  }, [fresh])
  useEffect(() => {
    if (!party) return
    const t = setTimeout(() => setParty(null), 8000)
    return () => clearTimeout(t)
  }, [party])
  function toggleSound() {
    const on = !sound
    setSound(on)
    localStorage.setItem('src_screen_sound', on ? '1' : '0')
    if (on) chime(audio, 'pass') // กดปุ่ม = ปลดล็อกเสียงของเบราว์เซอร์ และให้ครูได้ยินตัวอย่าง
  }

  // เปลี่ยนรอบขณะเปิดจออยู่ → แผนที่หมุน (ซูมออกดูทั้งห้อง ป้ายกลุ่มเลื่อนตามเข็มนาฬิกา แล้วซูมกลับ รหัสใหม่ตกลงมา)
  // เปิดจอครั้งแรก / เริ่มคาบ → รวงผึ้งต่อตัวเองทีละช่อง
  const lastRound = useRef(undefined) // undefined = ยังไม่เคยโหลด · null = ยังไม่เริ่มคาบ
  const [rot, setRot] = useState(null)
  const [stage, setStage] = useState('') // 'intro' | 'landing' | ''
  useEffect(() => {
    if (!d) return
    const k = running ? { id: s.id, r: round } : null
    const prev = lastRound.current
    lastRound.current = k
    if (!k || (prev && prev.id === k.id && prev.r === k.r)) return
    if (prev === null && k.r === 1) setRot({ from: 0, to: 1, id: Date.now() })
    else if (prev && prev.id === k.id && k.r > prev.r) setRot({ from: prev.r, to: k.r, id: Date.now() })
    else setStage('intro')
  }, [d, running, s, round])
  const rotRef = useRef(null)
  rotRef.current = rot
  const endRot = useCallback(() => { setStage(rotRef.current?.from ? 'landing' : 'intro'); setRot(null) }, [])
  useEffect(() => {
    if (!stage) return
    const t = setTimeout(() => setStage(''), stage === 'intro' ? 2600 : 1400)
    return () => clearTimeout(t)
  }, [stage])

  // นาทีสุดท้าย: พื้นจออุ่นขึ้นช้า ๆ (ตัวเลขไม่เต้น กันรบกวนทั้งห้อง) · เวลาหมดขณะเปิดจออยู่ → "หมดเวลา!" ตกลงมาครั้งเดียว
  const soon = running && remaining !== null && remaining > 0 && remaining < 60000
  const prevUp = useRef(null)
  const [tu, setTu] = useState(null)
  useEffect(() => {
    if (!d) return
    const k = running ? `${s.id}:${round}` : null
    const p = prevUp.current
    prevUp.current = { k, up: timeUp }
    if (p && k && p.k === k && !p.up && timeUp) setTu({ last: round === 3, id: Date.now() })
  }, [d, running, s, round, timeUp])
  useEffect(() => {
    if (!tu) return
    const t = setTimeout(() => setTu(null), tu.last ? 2600 : 1800)
    return () => clearTimeout(t)
  }, [tu])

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
    const ended = s?.status === 'ended' && d.checkins.length > 0
    return (
      <div className="screen">
        {ended ? <Finale hives={hives} /> : (
          <div className="sc-wait">
            <Bee mood="wait" size={150} className="sc-wait-bee" />
            <h1 className="kanit">{title}</h1>
            {sub && <p>{sub}</p>}
          </div>
        )}
        <button className="sc-full" onClick={fullscreen}>เต็มจอ</button>
      </div>
    )
  }

  const groupAt = (st, r) => [1, 2, 3].find((g) => expectedStation(g, r) === st)
  // น้องผึ้งพากย์สด: เลือกท่าทางและคำพูดจากสถานการณ์ตอนนี้
  const notIn = d.students.filter((m) => !d.checkins.some((c) => c.student_id === m.id && c.station_id === expectedStation(m.group_no, round))).length
  const last = feed[0]
  const freshPass = last && fresh.has(`${last.student_id}-${last.station_id}`)
    ? { name: last.who.name, station: last.station_id, group: last.who.group_no, key: `${last.student_id}-${last.station_id}` } : null
  const line = beeLine({ round, running, elapsedMs: startMs ? now - startMs : 0, remainingMs: remaining, freshPass, hives, notIn, total: d.students.length })
  const showNext = round < 3

  return (
    <div className={'screen' + (rot || (tu && !tu.last) ? ' rotating' : '') + (stage ? ' ' + stage : '') + (soon ? ' soon' : '')}>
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
          <div className="sc-track-wrap">
            <div className="sc-track"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
            {pct > 1 && <span className="sc-drop" style={{ left: `${pct}%` }} aria-hidden="true" />}
          </div>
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
        <Patrol />
        {[1, 2, 3].map((st, si) => {
          const g = groupAt(st, round)
          const members = hives[g] || []
          const inCount = d.checkins.filter((c) => c.round === round && c.station_id === st && members.some((m) => m.id === c.student_id)).length
          const { got, total } = hiveCount(members)
          const code = d.codes.find((c) => c.station_id === st)?.code
          return (
            <div key={st} className="sc-st" style={{ '--c': BEE[st].color, '--soft': BEE[st].soft, '--line-c': BEE[st].line, '--si': si }}>
              <div className="sc-st-top">
                <span className="sc-st-tag mono"><StationHex color={BEE[st].color} size={34} id={st} />S{st}</span>
                <span className="sc-st-group kanit">กลุ่ม {g}</span>
              </div>
              <div className="sc-codeqr">
                <CodeQr stationId={st} code={code} className="sc-qr" />
                <div className="sc-code mono" key={code || 'none'}>{code || '----'}</div>
              </div>
              <div className="sc-hive-wrap">
                <Hive members={members} group={g} fresh={fresh} className="sc-hive" />
              </div>
              <div className="sc-st-foot"><span className="mono">รวง {got}/{total}</span><span className="mono">เข้าสถานีแล้ว {inCount}/{members.length}</span></div>
            </div>
          )
        })}
      </div>

      <div className="sc-feed">
        <Bee key={line.key} mood={line.mood} size={72} quiet className="sc-feed-bee" />
        <b className="kanit sc-say" key={'t' + line.key} aria-live="polite">{line.text}</b>
        {last && !freshPass && <span className="sc-feed-prev">ล่าสุด: {last.who.name} ผ่าน S{last.station_id} · {agoText(now - new Date(last.completed_at).getTime())}</span>}
      </div>

      {tu && (
        <div className="sc-tu" key={tu.id} role="status">
          <b className="kanit">หมดเวลา!</b>
          <span>{tu.last ? 'ส่งงานให้เสร็จ แล้วรอครูสรุปคาบ' : 'เตรียมย้ายไปสถานีถัดไป'}</span>
        </div>
      )}
      {rot && !tu && <RotateMap key={rot.id} rot={rot} onDone={endRot} />}
      {party && (
        <div className="sc-party" key={party.id} role="status">
          <Bee mood="happy" size={170} className="bee-pop" outfit="cap" quiet />
          <b className="kanit">กลุ่ม {party.g} เต็มรวงแล้ว!</b>
          <span>ทุกคนในกลุ่มผ่านครบทั้ง 3 สถานี</span>
        </div>
      )}
      <div className="sc-tools">
        <button className="sc-full" onClick={toggleSound} aria-pressed={sound}>{sound ? 'ปิดเสียง' : 'เปิดเสียง'}</button>
        <button className="sc-full" onClick={fullscreen}>เต็มจอ</button>
      </div>
    </div>
  )
}

// แผนที่หมุน: 3 สถานีเรียงเป็นสามเหลี่ยมตามเข็มนาฬิกา (S1 บน → S2 ขวาล่าง → S3 ซ้ายล่าง)
// พิกัด = ขอบล่างของหกเหลี่ยม: ป้ายกลุ่มห้อยตรงนั้น ไม่บังไอคอนที่กำลังเล่นลายเซ็น
const SPOT = { 1: [50, 40], 2: [80, 90], 3: [20, 90] }
const MID = [50, 73]
// จุดกลางเส้นทางดันออกจากศูนย์กลาง ให้ป้ายเดินเป็นโค้งรอบวง ไม่ตัดผ่านกลาง
const bow = (a, b) => {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const v = [m[0] - MID[0], m[1] - MID[1]], len = Math.hypot(...v) || 1
  return [m[0] + (v[0] / len) * 13, m[1] + (v[1] / len) * 13]
}
const RING = [[1, 2], [2, 3], [3, 1]].map(([x, y]) => {
  const a = SPOT[x], b = SPOT[y], m = bow(a, b)
  const c = [2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2]
  return `M${a[0]} ${a[1]} Q${c[0]} ${c[1]} ${b[0]} ${b[1]}`
})

function RotateMap({ rot, onDone }) {
  const { from, to } = rot
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  useEffect(() => {
    const t = setTimeout(onDone, reduced ? 3200 : 3700)
    return () => clearTimeout(t)
  }, [onDone, reduced])
  return (
    <div className={'sc-rot' + (from ? '' : ' start')} role="status" onClick={onDone}>
      <h2 className="kanit">{from ? `รอบที่ ${to} จาก 3 · ย้ายตามเข็มนาฬิกา` : 'เริ่มคาบแล้ว! ไปที่สถานีของกลุ่ม'}</h2>
      <div className="sc-rot-map">
        <svg className="sc-rot-ring" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {RING.map((d) => <path key={d} d={d} />)}
        </svg>
        {[1, 2, 3].map((st) => (
          <div key={st} className="sc-rot-st" style={{ left: `${SPOT[st][0]}%`, top: `${SPOT[st][1]}%`, '--c': BEE[st].color }}>
            <StationHex color={BEE[st].color} size={120} id={st} play delay={from ? 2250 : 1300} />
            <b className="kanit">S{st} <small>{BEE[st].short}</small></b>
          </div>
        ))}
        {[1, 2, 3].map((g) => {
          const b = SPOT[expectedStation(g, to)]
          const a = from ? SPOT[expectedStation(g, from)] : b
          const m = bow(a, b)
          return (
            <span key={g} className="sc-rot-go" style={{ '--x0': a[0], '--y0': a[1], '--xm': m[0], '--ym': m[1], '--x1': b[0], '--y1': b[1], '--g': g }}>
              <span className="sc-rot-tag kanit">กลุ่ม {g}</span>
            </span>
          )
        })}
      </div>
      <p className="sc-rot-skip">แตะเพื่อปิด</p>
    </div>
  )
}

// จบคาบ: รวงของแต่ละกลุ่มเลื่อนเข้ามารวมกลางจอ → กลายเป็นรวงใหญ่ของห้อง น้ำผึ้งเติมจากล่างขึ้นบน
// เท่ากับจำนวนช่องที่ผ่านทั้งห้อง → น้องผึ้งใส่หมวกบินมาเกาะบนรวง (จบที่การกระทำ ไม่ใช่การ์ดข้อความ)
function Finale({ hives }) {
  const groups = [1, 2, 3].filter((g) => hives[g].length)
  const stats = groups.map((g) => ({ g, ...hiveCount(hives[g]) }))
  const got = stats.reduce((n, x) => n + x.got, 0)
  const total = stats.reduce((n, x) => n + x.total, 0)
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(reduced ? got : 0)
  useEffect(() => {
    if (reduced) { setN(got); return }
    const t = setTimeout(() => setN(got), 2400)
    return () => clearTimeout(t)
  }, [got, reduced])
  const per = Math.min(11, Math.max(5, Math.ceil(Math.sqrt(total * 1.8))))
  const rows = Math.ceil(total / per)
  const step = got ? Math.min(45, 1300 / got) : 0 // เติมทั้งหมดภายใน ~1.3 วินาที
  const beeAt = 2400 + got * step + 250
  // ช่องที่ i (นับจากล่างซ้าย): แถว = ล่างขึ้นบน · i < got = มีน้ำผึ้ง
  const lines = Array.from({ length: rows }, (_, rr) => {
    const row = rows - 1 - rr
    return Array.from({ length: Math.min(per, total - row * per) }, (_, c) => row * per + c)
  })
  return (
    <div className="sc-fin" style={{ '--bee-at': `${beeAt}ms` }}>
      <h1 className="kanit">จบคาบแล้ว! ทั้งห้องเติมรวงได้ <span className="mono"><CountUp value={n} /></span> จาก {total} ช่อง</h1>
      <div className="sc-fin-stage">
        <div className="sc-fin-groups" aria-hidden="true">
          {groups.map((g, i) => (
            <div key={g} className="sc-end-hive" style={{ '--d': (groups.length - 1) / 2 - i }}>
              <b className="kanit">กลุ่ม {g}</b>
              <Hive members={hives[g]} group={g} />
            </div>
          ))}
        </div>
        <div className="sc-fin-hive" role="img" aria-label={`รวงของทั้งห้อง เติมแล้ว ${got} จาก ${total} ช่อง`} style={{ '--per': per }}>
          <span className="sc-fin-bee"><Bee mood="happy" outfit="cap" size={150} quiet /></span>
          {lines.map((line, rr) => (
            <div key={rr} className={'sc-fin-row' + ((rows - 1 - rr) % 2 ? ' off' : '')}>
              {line.map((i) => (
                <i key={i} className={i < got ? 'on' : ''} style={{ '--b': `${1300 + (rows - 1 - rr) * 70 + (i % per) * 14}ms`, '--f': `${2400 + i * step}ms` }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="sc-fin-stats">
        {stats.map((x) => <span key={x.g} className="kanit">กลุ่ม {x.g} <b className="mono">{x.got}/{x.total}</b></span>)}
      </div>
    </div>
  )
}

// ผึ้งลาดตระเวน: บินช้า ๆ ผ่าน S1 → S2 → S3 ตามเข็มนาฬิกา แวะลอยเหนือแต่ละสถานี (ไม่บังตัวเลขหรือรหัส)
function Patrol() {
  const ref = useRef(null)
  useEffect(() => { ref.current?.setAttribute('inert', '') }, [])
  return <span ref={ref} className="sc-patrol" aria-hidden="true"><span className="sc-patrol-y"><Bee mood="wait" size={56} quiet /></span></span>
}

const agoText = (ms) => (ms < 60000 ? 'เมื่อสักครู่' : `${Math.floor(ms / 60000)} นาทีที่แล้ว`)

// เสียงสั้น ๆ สร้างด้วย Web Audio (ไม่ต้องมีไฟล์เสียง): pass = ติ๊ง 2 โน้ต · full = ไล่ 4 โน้ต
function chime(ref, kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = ref.current || (ref.current = new AC())
    if (ctx.state === 'suspended') ctx.resume()
    const notes = kind === 'full' ? [523.25, 659.25, 783.99, 1046.5] : [783.99, 1046.5]
    notes.forEach((f, i) => {
      const t = ctx.currentTime + i * 0.12
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
      o.connect(g).connect(ctx.destination)
      o.start(t); o.stop(t + 0.55)
    })
  } catch { /* เบราว์เซอร์ไม่รองรับเสียง */ }
}

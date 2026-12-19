import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, advanceIfDue } from '../supabase'
import { BEE, expectedStation, fmtClock } from '../config'
import { useNow } from '../hooks'
import { beeLine } from '../commentary'
import { BeeLogo, Bee, StationHex, RoundMarks, Digits, Hive, hiveCount, CountUp } from '../bee.jsx'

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
  // คนที่เพิ่งผ่าน รอผึ้งผู้ช่วยครูบินไปหยดน้ำผึ้ง (ช่องรวงยังไม่เติมจนน้ำผึ้งหยดถึง)
  const [queue, setQueue] = useState([])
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
        setQueue((q) => [...q, ...added.filter((k) => !q.includes(k))])
        if (sound) chime(audio, newFull.length ? 'full' : 'pass')
      }
      if (newFull.length) setParty({ g: newFull[0], id: Date.now() })
    }
    else setQueue([])
    seen.current = { session: d.s?.id, keys: new Set(keys), full: new Set(full) }
  }, [d, hives, sound])
  // น้ำผึ้งหยดถึงช่องแล้ว → ช่องเติมและเด้ง (เด้งค้างไว้ 6 วินาที)
  const freshTimers = useRef([])
  useEffect(() => () => freshTimers.current.forEach(clearTimeout), [])
  const deliver = useCallback((keys) => {
    setQueue((q) => q.filter((k) => !keys.includes(k)))
    setFresh((f) => new Set([...f, ...keys]))
    freshTimers.current.push(setTimeout(() => setFresh((f) => {
      const n = new Set(f)
      keys.forEach((k) => n.delete(k))
      return n
    }), 6000))
  }, [])
  // รวงที่โชว์บนจอ: ยังไม่นับช่องที่น้ำผึ้งยังหยดไม่ถึง
  const shown = useMemo(() => {
    if (!queue.length) return hives
    const wait = new Set(queue)
    const out = {}
    for (const g of [1, 2, 3]) out[g] = hives[g].map((m) => ({ ...m, passed: m.passed.filter((st) => !wait.has(`${m.id}-${st}`)) }))
    return out
  }, [hives, queue])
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
        <span className="sc-hint">สแกน QR ที่โต๊ะสถานี แล้วใส่รหัสบนจอนี้</span>
      </div>

      <div className="sc-mid">
        <div className="sc-timer-wrap">
          <div className={'mono sc-timer' + (timeUp ? ' over' : remaining < 60000 ? ' soon' : '')} role="timer"><Digits text={fmtClock(remaining)} /></div>
          <div className="sc-track-wrap">
            <div className="sc-track"><i style={{ transform: `scaleX(${pct / 100})` }} /></div>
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
        {[1, 2, 3].map((st, si) => {
          const g = groupAt(st, round)
          const members = shown[g] || []
          const inCount = d.checkins.filter((c) => c.round === round && c.station_id === st && members.some((m) => m.id === c.student_id)).length
          const { got, total } = hiveCount(members)
          const code = d.codes.find((c) => c.station_id === st)?.code
          return (
            <div key={st} className="sc-st" style={{ '--c': BEE[st].color, '--soft': BEE[st].soft, '--line-c': BEE[st].line, '--si': si }}>
              <div className="sc-st-top">
                <span className="sc-st-tag mono"><StationHex color={BEE[st].color} size={34} id={st} />S{st}</span>
                <span className="sc-st-group kanit">กลุ่ม {g}</span>
              </div>
              <div className="sc-code mono" key={code || 'none'}>{code || '----'}</div>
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

      <Helper pct={pct} soon={soon} queue={queue} busy={!!(rot || tu || stage)} onDeliver={deliver} />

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
// รูปรวงทั้งห้อง: แถวกลางกว้างสุด แถวติดกันยาวต่างกัน 1 ช่อง (วางกลางแล้วเยื้องครึ่งช่องพอดีแบบรวงผึ้งจริง)
// เลือกจำนวนแถวให้รวงกว้างราว 2 เท่าของความสูง · เติมจากแถวล่างขึ้นไป แถวบนสุดที่ไม่เต็มวางกลางแถว
// หน่วยเป็นความกว้างช่อง: ช่องกว้าง 1 สูง 1.155 เว้น 0.1 · แถวถัดไปขึ้นไป 0.953
export function hiveShape(total) {
  let best = null
  for (let k = 0; k <= 4; k++) {
    const R = 2 * k + 1
    const a = Math.max(k + 2, Math.ceil((total - k * k) / R))
    const lens = Array.from({ length: R }, (_, i) => a + k - Math.abs(i - k))
    const used = []
    let left = total
    for (const n of lens) { if (left <= 0) break; used.push(Math.min(n, left)); left -= n }
    if (left > 0) continue
    const w = (a + k) * 1.1, h = R * 0.953
    const score = Math.abs(Math.log(w / h / 2)) + (lens.length - used.length) * 0.5
    if (!best || score < best.score) best = { score, lens: lens.slice(0, used.length), used }
  }
  const { lens, used } = best
  const W = Math.max(...lens)
  const cells = []
  used.forEach((m, row) => {
    const start = (W - lens[row]) / 2 + Math.floor((lens[row] - m) / 2)
    for (let c = 0; c < m; c++) cells.push({ i: cells.length, row, col: c, x: (start + c) * 1.1, y: (lens.length - 1 - row) * 0.953 })
  })
  return { lens, cells }
}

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
  const { lens, cells } = hiveShape(total)
  const per = Math.max(...lens), rows = lens.length
  const step = got ? Math.min(45, 1300 / got) : 0 // เติมทั้งหมดภายใน ~1.3 วินาที
  const beeAt = 2400 + got * step + 250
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
        <div className="sc-fin-hive" role="img" aria-label={`รวงของทั้งห้อง เติมแล้ว ${got} จาก ${total} ช่อง`}
          style={{ '--w': per * 1.1 - 0.1, '--h': (rows - 1) * 0.953 + 1.155 }}>
          <span className="sc-fin-bee"><Bee mood="happy" outfit="cap" size={150} quiet /></span>
          {cells.map((c) => (
            <i key={c.i} className={c.i < got ? 'on' : ''}
              style={{ '--x': c.x, '--y': c.y, '--b': `${1300 + c.row * 70 + c.col * 14}ms`, '--f': `${2400 + c.i * step}ms` }} />
          ))}
        </div>
      </div>
      <div className="sc-fin-stats">
        {stats.map((x) => <span key={x.g} className="kanit">กลุ่ม {x.g} <b className="mono">{x.got}/{x.total}</b></span>)}
      </div>
    </div>
  )
}

// ผึ้งผู้ช่วยครู: เกาะปลายแถบเวลาแล้วเลื่อนไปตามเวลา (ไม่ทับตัวเลขและรหัส)
// มีคนผ่านสถานี → บินไปลอยเหนือการ์ดสถานีนั้น หยดน้ำผึ้งลงช่องรวงของคนนั้น แล้วบินกลับ (ทีละคนตามคิว)
// นาทีสุดท้าย: หน้าตกใจ โยกถี่ขึ้น · ปิดการเคลื่อนไหว / แผนที่หมุนอยู่ / คิวยาว → เติมช่องทันที ไม่บิน
const FLY_MS = 3200
const DROP_AT = 0.45 // ช่วงที่ลอยเหนือการ์ดแล้วปล่อยน้ำผึ้ง
const DROP_MS = 550
function Helper({ pct, soon, queue, busy, onDeliver }) {
  const outer = useRef(null), inner = useRef(null)
  const [size, setSize] = useState(() => Math.round(window.innerHeight * 0.095))
  const [perch, setPerch] = useState(null)
  const [idle, setIdle] = useState(0) // เปลี่ยนค่าเมื่อบินกลับถึงที่ → ส่งคนถัดไปในคิว
  const [carry, setCarry] = useState(false) // กำลังบินไปส่งน้ำผึ้ง → ยิ้ม
  const [ready, setReady] = useState(false) // วางที่เกาะครั้งแรกแล้ว ค่อยเปิดการเลื่อนตามเวลา (ไม่ให้บินมาจากมุมจอ)
  const flying = useRef(false)
  const timers = useRef([])
  const still = reduceMotion()

  useEffect(() => { outer.current?.setAttribute('inert', '') }, [])
  useEffect(() => {
    const r = () => setSize(Math.round(window.innerHeight * 0.095))
    window.addEventListener('resize', r)
    return () => window.removeEventListener('resize', r)
  }, [])
  // ที่เกาะ: ตัวผึ้งทับปลายแถบเวลาพอดี
  useLayoutEffect(() => {
    const sc = outer.current?.parentElement, tr = sc?.querySelector('.sc-track')
    if (!tr) return
    const a = sc.getBoundingClientRect(), t = tr.getBoundingClientRect()
    setPerch({ x: t.left - a.left + (t.width * pct) / 100 - size / 2, y: t.top - a.top + t.height / 2 - size * 0.62 })
  }, [pct, size])

  useEffect(() => {
    if (!perch || ready) return
    const r = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(r)
  }, [perch, ready])
  useEffect(() => () => { timers.current.forEach(clearTimeout); inner.current?.getAnimations().forEach((x) => x.cancel()) }, [])
  useEffect(() => {
    if (!queue.length || flying.current) return
    if (busy || still || !perch) return onDeliver(queue)
    if (queue.length > 3) return onDeliver(queue.slice(0, queue.length - 3)) // คิวยาวเกิน: เติมคนก่อน ๆ ทันที
    const k = queue[0]
    const sc = outer.current.parentElement
    const cell = sc.querySelector(`.sc-hive [data-k="${k}"]`)
    const card = cell?.closest('.sc-st')
    if (!cell || !card) return onDeliver([k])
    flying.current = true
    setCarry(true)
    const a = sc.getBoundingClientRect(), c = card.getBoundingClientRect(), b = outer.current.getBoundingClientRect()
    // ลอยเหนือกลางการ์ด (ตรงกลางแถวป้ายสถานีกับเลขกลุ่มว่างอยู่)
    const hx = c.left + c.width / 2 - (b.left + size / 2), hy = c.top - size * 0.35 - b.top
    const tilt = hx >= 0 ? 10 : -10
    const at = (x, y, r = 0) => ({ transform: `translate(${x}px, ${y}px) rotate(${r}deg)` })
    inner.current.animate([
      at(0, 0),
      { ...at(hx * 0.5, Math.min(0, hy) * 0.5 - size * 0.9, tilt), offset: 0.16 },
      { ...at(hx, hy), offset: 0.32 },
      { ...at(hx, hy - size * 0.08), offset: DROP_AT },
      { ...at(hx, hy), offset: 0.56 },
      { ...at(hx * 0.5, Math.min(0, hy) * 0.5 - size * 0.9, -tilt), offset: 0.76 },
      at(0, 0),
    ], { duration: FLY_MS, easing: 'ease-in-out' })
    // หยดน้ำผึ้ง: จากใต้ตัวผึ้งตกลงช่องรวง
    timers.current.push(setTimeout(() => {
      const cr = cell.getBoundingClientRect()
      const x0 = b.left + hx + size / 2 - a.left, y0 = b.top + hy - size * 0.08 + size * 0.95 - a.top
      const x1 = cr.left + cr.width / 2 - a.left, y1 = cr.top + cr.height / 2 - a.top
      const drop = document.createElement('i')
      drop.className = 'sc-honey'
      drop.style.left = `${x0}px`; drop.style.top = `${y0}px`
      sc.appendChild(drop)
      const an = drop.animate([
        { transform: 'translate(-50%, -50%) scale(.6)' },
        { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px)) scale(1)` },
      ], { duration: DROP_MS, easing: 'cubic-bezier(.5, 0, .9, .6)' })
      an.onfinish = () => { drop.remove(); onDeliver([k]) }
      an.oncancel = () => drop.remove()
    }, FLY_MS * DROP_AT))
    timers.current.push(setTimeout(() => { flying.current = false; setCarry(false); setIdle((n) => n + 1) }, FLY_MS + 150))
  }, [queue, busy, still, perch, size, onDeliver, idle])

  return (
    <span ref={outer} className={'sc-helper' + (perch ? ' placed' : '') + (ready ? ' ready' : '')} aria-hidden="true"
      style={{ width: size, height: size, transform: perch ? `translate(${perch.x}px, ${perch.y}px)` : undefined }}>
      <span ref={inner} className="sc-helper-fly">
        <span className={'sc-helper-bob' + (soon ? ' hurry' : '')}><Bee mood={carry ? 'happy' : soon ? 'wow' : 'wait'} size={size} quiet /></span>
      </span>
    </span>
  )
}
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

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

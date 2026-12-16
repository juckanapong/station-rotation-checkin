// ตรวจสมการตัวแปรเดียวด้วยการแทนค่า: กติกาเดียวกับ public._eq_check ใน supabase/migrate_game_station.sql
// คืน { status, lhs, rhs, sub } โดย status = 'ok' | 'false' | 'trivial' | 'badx' | 'invalid' | 'empty'
//   lhs, rhs = ค่าของสองข้างหลังแทนค่า · sub = สมการที่แทน x แล้ว (ไว้แสดงให้นักเรียนเห็นขั้นตอน)

function normalize(eq) {
  let e = String(eq).toLowerCase().replace(/[−–—]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/\s+/g, '')
  if (!e || e.length > 80 || !/^[0-9a-z.+*/()=-]+$/.test(e)) return null
  if (e.split('=').length !== 2) return null
  if (/[a-z]{2}/.test(e)) return null
  const vars = new Set(e.match(/[a-z]/g) || [])
  if (vars.size !== 1) return null
  const v = [...vars][0]
  e = e.split(v).join('x')
  return { e, v }
}

// ตัวคำนวณเล็ก ๆ: + - * / วงเล็บ และเครื่องหมายลบหน้าตัวเลข (ไม่ใช้ eval)
function evaluate(src) {
  let i = 0
  const peek = () => src[i]
  function num() {
    const m = /^\d+(\.\d+)?/.exec(src.slice(i))
    if (!m) throw new Error('num')
    i += m[0].length
    return parseFloat(m[0])
  }
  function factor() {
    const c = peek()
    if (c === '-') { i++; return -factor() }
    if (c === '+') { i++; return factor() }
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') throw new Error(')'); i++; return v }
    return num()
  }
  function term() {
    let v = factor()
    while (peek() === '*' || peek() === '/') {
      const op = src[i++]; const r = factor()
      if (op === '/' && r === 0) throw new Error('div0')
      v = op === '*' ? v * r : v / r
    }
    return v
  }
  function expr() {
    let v = term()
    while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = term(); v = op === '+' ? v + r : v - r }
    return v
  }
  const v = expr()
  if (i !== src.length || !Number.isFinite(v)) throw new Error('rest')
  return v
}

export function checkEquation(eq, x) {
  if (!String(eq || '').trim() || !String(x ?? '').trim()) return { status: 'empty' }
  const n = normalize(eq)
  if (!n) return { status: 'invalid' }
  let { e } = n
  if (/^x=-?[0-9.]+$/.test(e) || /^-?[0-9.]+=x$/.test(e)) return { status: 'trivial' }
  if (/x[0-9.]/.test(e) || /\)[0-9.]/.test(e)) return { status: 'invalid' }
  let prev
  do { prev = e; e = e.replace(/([0-9)x])([x(])/g, '$1*$2') } while (e !== prev)
  const xv = String(x).replace(/[−–—]/g, '-').replace(/\s+/g, '')
  if (!/^-?[0-9]+(\.[0-9]+)?(\/[0-9]+(\.[0-9]+)?)?$/.test(xv)) return { status: 'badx' }
  const [l, r] = e.split('=')
  try {
    const lhs = evaluate(l.split('x').join(`(${xv})`))
    const rhs = evaluate(r.split('x').join(`(${xv})`))
    return { status: Math.abs(lhs - rhs) < 1e-9 ? 'ok' : 'false', lhs, rhs, sub: substituted(eq, n.v, xv) }
  } catch {
    return { status: 'invalid' }
  }
}

// แสดงสมการที่แทนค่าแล้วแบบอ่านง่าย: 3x + 4 = 19, x = 5  →  3(5) + 4 = 19
function substituted(eq, v, xv) {
  const show = String(eq).replace(/\s+/g, ' ').trim()
  return show.replace(new RegExp(v, 'gi'), (m, off, s) => {
    const before = s[off - 1]
    return /[0-9)]/.test(before || '') ? `(${xv})` : (xv.startsWith('-') || xv.includes('/') ? `(${xv})` : xv)
  })
}

// ตัวเลขผลลัพธ์แบบอ่านง่าย: 19, 2.5, 0.333
export const fmtNum = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000))

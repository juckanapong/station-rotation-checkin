// ตัวเรียก RPC แบบเบาของหน้านักเรียน: ต้องคืน { data, error } แบบเดียวกับ supabase-js และไม่ค้างเมื่อเน็ตแย่
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

let srv, base
before(async () => {
  srv = http.createServer((q, r) => {
    let body = ''
    q.on('data', (c) => { body += c })
    q.on('end', () => {
      if (q.url.endsWith('/ok')) return r.end(JSON.stringify({ got: JSON.parse(body), key: q.headers.apikey }))
      if (q.url.endsWith('/bad')) { r.statusCode = 400; return r.end('{"message":"รหัสสถานีไม่ถูกต้อง","code":"P0001"}') }
      if (q.url.endsWith('/html')) { r.statusCode = 502; return r.end('<html>Bad gateway</html>') }
      // /hang: ไม่ตอบเลย
    })
  }).listen(0)
  await new Promise((r) => srv.once('listening', r))
  base = `http://127.0.0.1:${srv.address().port}`
})
after(() => { srv.closeAllConnections(); srv.close() })

// api.js อ่านค่า URL ตอนโหลดโมดูล จึงสร้างสำเนาที่ชี้มาที่เซิร์ฟเวอร์ทดสอบ (และลดเวลารอเหลือ 300 ms)
async function load() {
  const fs = await import('node:fs')
  const src = fs.readFileSync(new URL('../src/api.js', import.meta.url), 'utf8')
    .replace('env.VITE_SUPABASE_URL', JSON.stringify(base))
    .replace('env.VITE_SUPABASE_ANON_KEY', '"anon-key"')
    .replace('TIMEOUT_MS = 15000', 'TIMEOUT_MS = 300')
  return import('data:text/javascript,' + encodeURIComponent(src))
}

test('ส่งอาร์กิวเมนต์และคีย์ แล้วได้ data กลับ', async () => {
  const { api } = await load()
  const r = await api.rpc('ok', { p_student_id: 5 })
  assert.equal(r.error, null)
  assert.deepEqual(r.data, { got: { p_student_id: 5 }, key: 'anon-key' })
})

test('ข้อความ error ภาษาไทยจากฐานข้อมูลส่งต่อให้นักเรียนตรง ๆ', async () => {
  const { api, isNetErr } = await load()
  const r = await api.rpc('bad')
  assert.equal(r.error.message, 'รหัสสถานีไม่ถูกต้อง'); assert.equal(r.error.code, 'P0001')
  assert.equal(isNetErr(r.error), false)
})

test('เซิร์ฟเวอร์ตอบเป็น HTML ก็ยังได้ข้อความที่อ่านออก', async () => {
  const { api } = await load()
  const r = await api.rpc('html')
  assert.match(r.error.message, /ผิดพลาด \(502\)/)
})

test('เซิร์ฟเวอร์ไม่ตอบ: ยกเลิกเองตามเวลา ไม่ค้าง', async () => {
  const { api, isNetErr } = await load()
  const t0 = Date.now()
  const r = await api.rpc('hang')
  assert.equal(r.error.code, 'timeout'); assert.equal(isNetErr(r.error), true)
  assert.ok(Date.now() - t0 < 2000)
})

test('ต่อเซิร์ฟเวอร์ไม่ได้: บอกให้ตรวจ Wi-Fi', async () => {
  const { api } = await load()
  const save = base; base = 'http://127.0.0.1:1'
  const { api: down } = await load(); base = save
  const r = await down.rpc('ok')
  assert.equal(r.error.code, 'network'); assert.match(r.error.message, /Wi-Fi/)
  assert.ok(api)
})

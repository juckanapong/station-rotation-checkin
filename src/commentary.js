// "น้องผึ้งพากย์สด" บนจอห้องเรียน: เลือกท่าทางและคำพูดของน้องผึ้งจากสถานการณ์ตอนนี้ (เรียงตามความสำคัญ)
// ไม่ขึ้นชื่อคนที่ยังไม่เช็คอินบนจอ (บอกเป็นจำนวน) · ชื่อคนที่ผ่านขึ้นได้ เป็นคำชม
// คืน { mood, text, key } · key เปลี่ยนเมื่อเป็นเหตุการณ์ใหม่ (ให้น้องผึ้งเล่นท่าใหม่)
export function beeLine({ round, running, elapsedMs, remainingMs, freshPass, hives, notIn, total }) {
  if (!running || !round) return { mood: 'wait', text: 'รอครูเริ่มรอบ สแกน QR แล้วเลือกชื่อรอไว้ได้เลย', key: 'idle' }
  if (remainingMs != null && remainingMs <= 0)
    return round < 3
      ? { mood: 'wow', text: `หมดเวลารอบที่ ${round}! กำลังเปลี่ยนรอบ`, key: `up-${round}` }
      : { mood: 'wow', text: 'หมดเวลาแล้ว! ใครยังไม่ส่ง ส่งหลักฐานได้จนกว่าครูจะจบคาบ', key: 'up-3' }
  if (round > 1 && elapsedMs < 45000)
    return { mood: 'wow', text: `รอบที่ ${round} เริ่มแล้ว! ย้ายไปสถานีใหม่ แล้วสแกน QR ได้เลย`, key: `start-${round}` }
  if (remainingMs != null && remainingMs < 60000)
    return { mood: 'wow', text: 'อีกไม่ถึง 1 นาที! ใครยังไม่ส่งหลักฐาน รีบส่งนะ', key: `last-${round}` }
  if (freshPass) {
    const h = hives[freshPass.group] || []
    const got = h.reduce((n, m) => n + m.passed.length, 0), all = h.length * 3
    const tail = got === all ? `รวงกลุ่ม ${freshPass.group} เต็มแล้ว!` : `รวงกลุ่ม ${freshPass.group} ${got}/${all} ช่อง`
    return { mood: 'happy', text: `${freshPass.name} ผ่าน S${freshPass.station} แล้ว! ${tail}`, key: `pass-${freshPass.key}` }
  }
  if (notIn > 0 && elapsedMs > 3 * 60000)
    return { mood: 'wait', text: `ยังไม่เช็คอินรอบนี้ ${notIn} คน สแกน QR ที่สถานีของกลุ่มได้เลย`, key: `late-${round}-${notIn}` }
  if (notIn === 0 && total > 0 && elapsedMs < 6 * 60000)
    return { mood: 'happy', text: 'ทุกคนเช็คอินครบแล้ว! ลุยกันเลย', key: `allin-${round}` }
  // ชวนแข่งกันเติมรวง: กลุ่มที่นำอยู่ (ถ้ามีกลุ่มนำชัดเจน)
  const score = [1, 2, 3].map((g) => {
    const h = hives[g] || []
    return { g, pct: h.length ? h.reduce((n, m) => n + m.passed.length, 0) / (h.length * 3) : 0 }
  }).sort((a, b) => b.pct - a.pct)
  if (score[0].pct > 0 && score[0].pct > score[1].pct)
    return { mood: 'wait', text: `กลุ่ม ${score[0].g} รวงเต็มไปแล้ว ${Math.round(score[0].pct * 100)}% กลุ่มอื่นตามให้ทันนะ!`, key: `lead-${score[0].g}` }
  return { mood: 'wait', text: 'ทำงานที่สถานีให้เสร็จ แล้วส่งหลักฐานในมือถือ รวงของกลุ่มจะเติมน้ำผึ้ง', key: 'tip' }
}

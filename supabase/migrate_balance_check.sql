-- =====================================================================
-- Station 1 (ชั่ง (มันส์) เถอะ): ครูสอนด้วยการบรรยาย สาธิต และตัวอย่าง ด้วย PhET Equality Explorer
-- นักเรียนเช็คอินแล้ววางโทรศัพท์ฟังครู พอครูให้เริ่ม นักเรียนกด "ครูให้เริ่มทำแล้ว" แล้วทำเช็กความเข้าใจ 4 ข้อ
--   ข้อ 1 อ่านตาชั่งแล้วเขียนสมการ · ข้อ 2 ทำเหมือนกันทั้งสองข้าง · ข้อ 3 แก้สมการทีละขั้น · ข้อ 4 ตาชั่งกับบาร์โมเดล
--   ข้อ 5 เรื่องที่ยังไม่มั่นใจ (ไม่คิดคะแนน) · ถูก 3 จาก 4 ข้อจึงผ่าน (stations.rules.min_correct) · ยังไม่ผ่านส่งใหม่ได้
-- แต่ละข้อมี 8 แบบ นักเรียนแต่ละคนได้แบบที่สุ่มจากรหัสคาบกับรหัสนักเรียน คงเดิมตลอดคาบ
-- รันใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้ ไม่เสียข้อมูล) · ต้องรัน migrate_exit_story.sql มาก่อน
-- ผลเดิมของ Station 1 (แบบพิมพ์สมการเอง) ยังแสดงในหน้าครูได้ตามเดิม
-- แก้โจทย์ทั้งคลังได้ที่ scripts/balance-bank.mjs แล้วรัน node scripts/balance-bank.mjs --write
-- =====================================================================

alter table public.stations drop constraint if exists stations_evidence_kind_check;
alter table public.stations add constraint stations_evidence_kind_check
  check (evidence_kind in ('text', 'score', 'exit_ticket', 'game', 'balance', 'balance_check'));

update public.stations
   set evidence_kind = 'balance_check',
       evidence_prompt = 'ฟังครูสอนและสาธิตด้วย PhET Equality Explorer แล้วทำเช็กความเข้าใจ 4 ข้อ',
       rules = coalesce(rules, '{}'::jsonb)
               || jsonb_build_object('min_correct', coalesce((rules ->> 'min_correct')::int, 3))
               || jsonb_build_object('phet_url', coalesce(rules ->> 'phet_url', 'https://phet.colorado.edu/en/simulations/equality-explorer'))
 where id = 1;
update public.stations set subtitle = 'ครูสอนและสาธิต · PhET Equality Explorer'
 where id = 1 and (subtitle is null or subtitle = 'Teacher-led discussion · PhET Colorado');

create table if not exists public.balance_questions (
  id            bigserial primary key,
  slot          int not null,           -- ข้อที่ 1–4
  variant       int not null,           -- แบบที่ของข้อนั้น
  position      int not null,
  label         text not null,
  kind          text not null check (kind in ('choice', 'steps')),
  question      text not null,
  figure        jsonb,                  -- ตาชั่ง {l:{x,n}, r:{x,n}}
  choices       jsonb,                  -- ข้อความ หรือ {bar: บาร์โมเดล}
  correct_index int,
  eq            jsonb,                  -- ข้อ 3: ax + b = c → {a,b,c}
  ops           jsonb,                  -- ข้อ 3: ปุ่มขั้นตอนให้เลือก เช่น "-4", "/3"
  answer        numeric,                -- ข้อ 3: ค่า x
  hint          text,
  solution      jsonb,
  active        boolean not null default true
);
alter table public.balance_questions enable row level security;  -- อ่านได้ผ่านฟังก์ชันเท่านั้น (ไม่ส่งคำตอบให้นักเรียน)

-- >>> คลังโจทย์ตาชั่ง (สร้างจาก scripts/balance-bank.mjs ห้ามแก้ตรงนี้)
do $$
begin
  if not exists (select 1 from public.balance_questions) then
    insert into public.balance_questions
      (slot, variant, position, label, kind, question, figure, choices, correct_index, eq, ops, answer, hint, solution) values
  (1, 1, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":2,"n":5},"r":{"x":0,"n":13}}'::jsonb, '["2x + 5 = 13","2x = 18","x + 5 = 13","5x + 2 = 13"]'::jsonb, 0, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 2 กล่องกับลูกตุ้ม 5 ข้างขวามีลูกตุ้ม 13 จึงเขียนได้ว่า 2x + 5 = 13 (ค่า x = 4)"}'::jsonb),
  (1, 2, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":3,"n":2},"r":{"x":0,"n":17}}'::jsonb, '["3x = 19","3x + 2 = 17","x + 2 = 17","2x + 3 = 17"]'::jsonb, 1, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 3 กล่องกับลูกตุ้ม 2 ข้างขวามีลูกตุ้ม 17 จึงเขียนได้ว่า 3x + 2 = 17 (ค่า x = 5)"}'::jsonb),
  (1, 3, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":4,"n":1},"r":{"x":0,"n":21}}'::jsonb, '["4x = 22","x + 1 = 21","4x + 1 = 21","x + 4 = 21"]'::jsonb, 2, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 4 กล่องกับลูกตุ้ม 1 ข้างขวามีลูกตุ้ม 21 จึงเขียนได้ว่า 4x + 1 = 21 (ค่า x = 5)"}'::jsonb),
  (1, 4, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":2,"n":7},"r":{"x":0,"n":15}}'::jsonb, '["2x = 22","x + 7 = 15","7x + 2 = 15","2x + 7 = 15"]'::jsonb, 3, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 2 กล่องกับลูกตุ้ม 7 ข้างขวามีลูกตุ้ม 15 จึงเขียนได้ว่า 2x + 7 = 15 (ค่า x = 4)"}'::jsonb),
  (1, 5, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":5,"n":3},"r":{"x":0,"n":23}}'::jsonb, '["5x + 3 = 23","5x = 26","x + 3 = 23","3x + 5 = 23"]'::jsonb, 0, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 5 กล่องกับลูกตุ้ม 3 ข้างขวามีลูกตุ้ม 23 จึงเขียนได้ว่า 5x + 3 = 23 (ค่า x = 4)"}'::jsonb),
  (1, 6, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":3,"n":6},"r":{"x":0,"n":18}}'::jsonb, '["3x = 24","3x + 6 = 18","x + 6 = 18","6x + 3 = 18"]'::jsonb, 1, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 3 กล่องกับลูกตุ้ม 6 ข้างขวามีลูกตุ้ม 18 จึงเขียนได้ว่า 3x + 6 = 18 (ค่า x = 4)"}'::jsonb),
  (1, 7, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":3,"n":2},"r":{"x":1,"n":10}}'::jsonb, '["3x + 2 = 10","4x + 2 = 10","3x + 2 = x + 10","3x + 10 = x + 2"]'::jsonb, 2, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 3 กล่องกับลูกตุ้ม 2 ข้างขวามีกล่อง x 1 กล่องกับลูกตุ้ม 10 จึงเขียนได้ว่า 3x + 2 = x + 10 (ค่า x = 4)"}'::jsonb),
  (1, 8, 1, '1', 'choice', 'ตาชั่งนี้สมดุล กล่อง x ทุกกล่องหนักเท่ากัน เขียนเป็นสมการได้ข้อใด', '{"l":{"x":4,"n":1},"r":{"x":2,"n":9}}'::jsonb, '["4x + 1 = 9","6x + 1 = 9","4x + 9 = 2x + 1","4x + 1 = 2x + 9"]'::jsonb, 3, null, null, null, 'หน้า Variables ใน PhET: นับกล่อง x กับลูกตุ้มทีละข้าง ข้างซ้ายเขียนไว้ซ้ายเครื่องหมาย = ข้างขวาเขียนไว้ขวา', '{"text":"ข้างซ้ายมีกล่อง x 4 กล่องกับลูกตุ้ม 1 ข้างขวามีกล่อง x 2 กล่องกับลูกตุ้ม 9 จึงเขียนได้ว่า 4x + 1 = 2x + 9 (ค่า x = 4)"}'::jsonb),
  (2, 1, 2, '2', 'choice', 'ถ้าเอาลูกตุ้ม 4 ออกจากจานซ้าย ต้องทำอย่างไรกับจานขวา ตาชั่งจึงยังสมดุล', '{"l":{"x":3,"n":4},"r":{"x":0,"n":19}}'::jsonb, '["เอาลูกตุ้ม 4 ออกจากจานขวาด้วย","ไม่ต้องทำอะไรกับจานขวา","ใส่ลูกตุ้ม 4 เพิ่มที่จานขวา","เอาลูกตุ้ม 19 ออกจากจานขวา"]'::jsonb, 0, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"ทำกับข้างหนึ่ง ต้องทำเหมือนกันกับอีกข้าง: 3x + 4 = 19 เอา 4 ออกทั้งสองข้าง เหลือ 3x = 15"}'::jsonb),
  (2, 2, 2, '2', 'choice', 'ถ้าเอาลูกตุ้ม 6 ออกจากจานซ้าย ต้องทำอย่างไรกับจานขวา ตาชั่งจึงยังสมดุล', '{"l":{"x":2,"n":6},"r":{"x":0,"n":20}}'::jsonb, '["ไม่ต้องทำอะไรกับจานขวา","เอาลูกตุ้ม 6 ออกจากจานขวาด้วย","ใส่ลูกตุ้ม 6 เพิ่มที่จานขวา","เอาลูกตุ้ม 20 ออกจากจานขวา"]'::jsonb, 1, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"ทำกับข้างหนึ่ง ต้องทำเหมือนกันกับอีกข้าง: 2x + 6 = 20 เอา 6 ออกทั้งสองข้าง เหลือ 2x = 14"}'::jsonb),
  (2, 3, 2, '2', 'choice', 'อยากให้จานซ้ายเหลือกล่อง x กล่องเดียว ต้องทำอย่างไร ตาชั่งจึงยังสมดุล', '{"l":{"x":3,"n":0},"r":{"x":0,"n":21}}'::jsonb, '["เอากล่อง x ออกจากจานซ้าย 2 กล่อง จานขวาไม่ต้องทำอะไร","แบ่งเฉพาะจานซ้ายเป็น 3 ส่วน","แบ่งของทั้งสองจานเป็น 3 ส่วนเท่ากัน แล้วเหลือไว้จานละ 1 ส่วน","เอาลูกตุ้ม 2 ออกจากทั้งสองจาน"]'::jsonb, 2, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"3x = 21 แบ่งทั้งสองข้างเป็น 3 ส่วนเท่ากัน เหลือ x = 7"}'::jsonb),
  (2, 4, 2, '2', 'choice', 'อยากให้จานซ้ายเหลือกล่อง x กล่องเดียว ต้องทำอย่างไร ตาชั่งจึงยังสมดุล', '{"l":{"x":4,"n":0},"r":{"x":0,"n":24}}'::jsonb, '["เอากล่อง x ออกจากจานซ้าย 3 กล่อง จานขวาไม่ต้องทำอะไร","แบ่งเฉพาะจานซ้ายเป็น 4 ส่วน","เอาลูกตุ้ม 3 ออกจากทั้งสองจาน","แบ่งของทั้งสองจานเป็น 4 ส่วนเท่ากัน แล้วเหลือไว้จานละ 1 ส่วน"]'::jsonb, 3, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"4x = 24 แบ่งทั้งสองข้างเป็น 4 ส่วนเท่ากัน เหลือ x = 6"}'::jsonb),
  (2, 5, 2, '2', 'choice', 'ถ้าเอากล่อง x ออกจากจานขวา 1 กล่อง ต้องทำอย่างไรกับจานซ้าย ตาชั่งจึงยังสมดุล', '{"l":{"x":3,"n":5},"r":{"x":1,"n":17}}'::jsonb, '["เอากล่อง x ออกจากจานซ้าย 1 กล่องด้วย","เอาลูกตุ้ม 1 ออกจากจานซ้าย","ไม่ต้องทำอะไรกับจานซ้าย","เอากล่อง x ออกจากจานซ้ายให้หมด"]'::jsonb, 0, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"3x + 5 = x + 17 เอา 1x ออกทั้งสองข้าง เหลือ 2x + 5 = 17"}'::jsonb),
  (2, 6, 2, '2', 'choice', 'ถ้าเอากล่อง x ออกจากจานขวา 2 กล่อง ต้องทำอย่างไรกับจานซ้าย ตาชั่งจึงยังสมดุล', '{"l":{"x":5,"n":2},"r":{"x":2,"n":14}}'::jsonb, '["เอาลูกตุ้ม 2 ออกจากจานซ้าย","เอากล่อง x ออกจากจานซ้าย 2 กล่องด้วย","ไม่ต้องทำอะไรกับจานซ้าย","เอากล่อง x ออกจากจานซ้ายให้หมด"]'::jsonb, 1, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"5x + 2 = 2x + 14 เอา 2x ออกทั้งสองข้าง เหลือ 3x + 2 = 14"}'::jsonb),
  (2, 7, 2, '2', 'choice', 'เอาลูกตุ้ม 9 ออกจากทั้งสองจานแล้ว ตาชั่งจะเหลือสมการใด', '{"l":{"x":2,"n":9},"r":{"x":0,"n":21}}'::jsonb, '["2x = 21","2x = 30","2x = 12","x = 12"]'::jsonb, 2, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"2x + 9 = 21 เอา 9 ออกทั้งสองข้าง เหลือ 2x = 12"}'::jsonb),
  (2, 8, 2, '2', 'choice', 'เอาลูกตุ้ม 3 ออกจากทั้งสองจานแล้ว ตาชั่งจะเหลือสมการใด', '{"l":{"x":4,"n":3},"r":{"x":0,"n":27}}'::jsonb, '["4x = 27","4x = 30","x = 24","4x = 24"]'::jsonb, 3, null, null, null, 'หน้า Operations ใน PhET: ทำอะไรกับข้างหนึ่ง ต้องทำแบบเดียวกันกับอีกข้าง ตาชั่งจึงยังสมดุล', '{"text":"4x + 3 = 27 เอา 3 ออกทั้งสองข้าง เหลือ 4x = 24"}'::jsonb),
  (3, 1, 3, '3', 'steps', 'แก้สมการ 2x + 5 = 17 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":2,"b":5,"c":17}'::jsonb, '["-5","/2","+5","*2","-17"]'::jsonb, 6, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"2x + 5 = 17 → −5 ทั้งสองข้าง: 2x = 12 → ÷2 ทั้งสองข้าง: x = 6 ตรวจ: 2 × 6 + 5 = 17 ✓","steps":["-5","/2"]}'::jsonb),
  (3, 2, 3, '3', 'steps', 'แก้สมการ 3x + 4 = 25 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":3,"b":4,"c":25}'::jsonb, '["+4","-4","-25","/3","*3"]'::jsonb, 7, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"3x + 4 = 25 → −4 ทั้งสองข้าง: 3x = 21 → ÷3 ทั้งสองข้าง: x = 7 ตรวจ: 3 × 7 + 4 = 25 ✓","steps":["-4","/3"]}'::jsonb),
  (3, 3, 3, '3', 'steps', 'แก้สมการ 4x + 3 = 31 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":4,"b":3,"c":31}'::jsonb, '["*4","+3","-3","-31","/4"]'::jsonb, 7, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"4x + 3 = 31 → −3 ทั้งสองข้าง: 4x = 28 → ÷4 ทั้งสองข้าง: x = 7 ตรวจ: 4 × 7 + 3 = 31 ✓","steps":["-3","/4"]}'::jsonb),
  (3, 4, 3, '3', 'steps', 'แก้สมการ 5x + 2 = 27 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":5,"b":2,"c":27}'::jsonb, '["-27","*5","/5","-2","+2"]'::jsonb, 5, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"5x + 2 = 27 → −2 ทั้งสองข้าง: 5x = 25 → ÷5 ทั้งสองข้าง: x = 5 ตรวจ: 5 × 5 + 2 = 27 ✓","steps":["-2","/5"]}'::jsonb),
  (3, 5, 3, '3', 'steps', 'แก้สมการ 2x − 3 = 15 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":2,"b":-3,"c":15}'::jsonb, '["+3","/2","-3","*2","-15"]'::jsonb, 9, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"2x − 3 = 15 → +3 ทั้งสองข้าง: 2x = 18 → ÷2 ทั้งสองข้าง: x = 9 ตรวจ: 2 × 9 − 3 = 15 ✓","steps":["+3","/2"]}'::jsonb),
  (3, 6, 3, '3', 'steps', 'แก้สมการ 3x − 5 = 13 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":3,"b":-5,"c":13}'::jsonb, '["-5","+5","-13","/3","*3"]'::jsonb, 6, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"3x − 5 = 13 → +5 ทั้งสองข้าง: 3x = 18 → ÷3 ทั้งสองข้าง: x = 6 ตรวจ: 3 × 6 − 5 = 13 ✓","steps":["+5","/3"]}'::jsonb),
  (3, 7, 3, '3', 'steps', 'แก้สมการ 4x − 2 = 30 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":4,"b":-2,"c":30}'::jsonb, '["*4","-2","+2","-30","/4"]'::jsonb, 8, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"4x − 2 = 30 → +2 ทั้งสองข้าง: 4x = 32 → ÷4 ทั้งสองข้าง: x = 8 ตรวจ: 4 × 8 − 2 = 30 ✓","steps":["+2","/4"]}'::jsonb),
  (3, 8, 3, '3', 'steps', 'แก้สมการ 6x + 1 = 25 ทีละขั้นแบบตาชั่ง แตะปุ่มเรียงตามลำดับ จนเหลือ x ตัวเดียว', null, null, null, '{"a":6,"b":1,"c":25}'::jsonb, '["-25","*6","/6","-1","+1"]'::jsonb, 4, 'ด่าน Solve It! ระดับ 1–2 ใน PhET: เอาตัวเลขที่บวกหรือลบอยู่ออกก่อน แล้วค่อยแบ่งเป็นส่วนเท่า ๆ กัน', '{"text":"6x + 1 = 25 → −1 ทั้งสองข้าง: 6x = 24 → ÷6 ทั้งสองข้าง: x = 4 ตรวจ: 6 × 4 + 1 = 25 ✓","steps":["-1","/6"]}'::jsonb),
  (4, 1, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":2,"n":4},"r":{"x":0,"n":16}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"4","w":4}],[{"t":"16","w":16}]]}},{"bar":{"rows":[[{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true}],[{"t":"16","w":16}]]}},{"bar":{"rows":[[{"t":"x","w":12,"x":true},{"t":"4","w":4}],[{"t":"16","w":16}]]}},{"bar":{"rows":[[{"t":"x","w":2,"x":true},{"t":"x","w":2,"x":true},{"t":"16","w":16}],[{"t":"4","w":20}]]}}]'::jsonb, 0, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 2 ท่อนต่อกับ 4 ยาวเท่ากับแท่งล่าง 16 จึงเขียนได้ว่า 2x + 4 = 16 ได้ x = 6","bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"4","w":4}],[{"t":"16","w":16}]]}}'::jsonb),
  (4, 2, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":3,"n":5},"r":{"x":0,"n":20}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":6.666666666666667,"x":true},{"t":"x","w":6.666666666666667,"x":true},{"t":"x","w":6.666666666666667,"x":true}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"5","w":5}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":15,"x":true},{"t":"5","w":5}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":1.6666666666666667,"x":true},{"t":"x","w":1.6666666666666667,"x":true},{"t":"x","w":1.6666666666666667,"x":true},{"t":"20","w":20}],[{"t":"5","w":25}]]}}]'::jsonb, 1, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 3 ท่อนต่อกับ 5 ยาวเท่ากับแท่งล่าง 20 จึงเขียนได้ว่า 3x + 5 = 20 ได้ x = 5","bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"5","w":5}],[{"t":"20","w":20}]]}}'::jsonb),
  (4, 3, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":4,"n":3},"r":{"x":0,"n":23}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":5.75,"x":true},{"t":"x","w":5.75,"x":true},{"t":"x","w":5.75,"x":true},{"t":"x","w":5.75,"x":true}],[{"t":"23","w":23}]]}},{"bar":{"rows":[[{"t":"x","w":20,"x":true},{"t":"3","w":3}],[{"t":"23","w":23}]]}},{"bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"3","w":3}],[{"t":"23","w":23}]]}},{"bar":{"rows":[[{"t":"x","w":0.75,"x":true},{"t":"x","w":0.75,"x":true},{"t":"x","w":0.75,"x":true},{"t":"x","w":0.75,"x":true},{"t":"23","w":23}],[{"t":"3","w":26}]]}}]'::jsonb, 2, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 4 ท่อนต่อกับ 3 ยาวเท่ากับแท่งล่าง 23 จึงเขียนได้ว่า 4x + 3 = 23 ได้ x = 5","bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"3","w":3}],[{"t":"23","w":23}]]}}'::jsonb),
  (4, 4, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":2,"n":9},"r":{"x":0,"n":21}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":10.5,"x":true},{"t":"x","w":10.5,"x":true}],[{"t":"21","w":21}]]}},{"bar":{"rows":[[{"t":"x","w":12,"x":true},{"t":"9","w":9}],[{"t":"21","w":21}]]}},{"bar":{"rows":[[{"t":"x","w":4.5,"x":true},{"t":"x","w":4.5,"x":true},{"t":"21","w":21}],[{"t":"9","w":30}]]}},{"bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"9","w":9}],[{"t":"21","w":21}]]}}]'::jsonb, 3, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 2 ท่อนต่อกับ 9 ยาวเท่ากับแท่งล่าง 21 จึงเขียนได้ว่า 2x + 9 = 21 ได้ x = 6","bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"9","w":9}],[{"t":"21","w":21}]]}}'::jsonb),
  (4, 5, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":3,"n":7},"r":{"x":0,"n":25}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"7","w":7}],[{"t":"25","w":25}]]}},{"bar":{"rows":[[{"t":"x","w":8.333333333333334,"x":true},{"t":"x","w":8.333333333333334,"x":true},{"t":"x","w":8.333333333333334,"x":true}],[{"t":"25","w":25}]]}},{"bar":{"rows":[[{"t":"x","w":18,"x":true},{"t":"7","w":7}],[{"t":"25","w":25}]]}},{"bar":{"rows":[[{"t":"x","w":2.3333333333333335,"x":true},{"t":"x","w":2.3333333333333335,"x":true},{"t":"x","w":2.3333333333333335,"x":true},{"t":"25","w":25}],[{"t":"7","w":32}]]}}]'::jsonb, 0, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 3 ท่อนต่อกับ 7 ยาวเท่ากับแท่งล่าง 25 จึงเขียนได้ว่า 3x + 7 = 25 ได้ x = 6","bar":{"rows":[[{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"x","w":6,"x":true},{"t":"7","w":7}],[{"t":"25","w":25}]]}}'::jsonb),
  (4, 6, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":5,"n":4},"r":{"x":0,"n":29}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":5.8,"x":true},{"t":"x","w":5.8,"x":true},{"t":"x","w":5.8,"x":true},{"t":"x","w":5.8,"x":true},{"t":"x","w":5.8,"x":true}],[{"t":"29","w":29}]]}},{"bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"4","w":4}],[{"t":"29","w":29}]]}},{"bar":{"rows":[[{"t":"x","w":25,"x":true},{"t":"4","w":4}],[{"t":"29","w":29}]]}},{"bar":{"rows":[[{"t":"x","w":0.8,"x":true},{"t":"x","w":0.8,"x":true},{"t":"x","w":0.8,"x":true},{"t":"x","w":0.8,"x":true},{"t":"x","w":0.8,"x":true},{"t":"29","w":29}],[{"t":"4","w":33}]]}}]'::jsonb, 1, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 5 ท่อนต่อกับ 4 ยาวเท่ากับแท่งล่าง 29 จึงเขียนได้ว่า 5x + 4 = 29 ได้ x = 5","bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"4","w":4}],[{"t":"29","w":29}]]}}'::jsonb),
  (4, 7, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":2,"n":6},"r":{"x":0,"n":20}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":14,"x":true},{"t":"6","w":6}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"6","w":6}],[{"t":"20","w":20}]]}},{"bar":{"rows":[[{"t":"x","w":3,"x":true},{"t":"x","w":3,"x":true},{"t":"20","w":20}],[{"t":"6","w":26}]]}}]'::jsonb, 2, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 2 ท่อนต่อกับ 6 ยาวเท่ากับแท่งล่าง 20 จึงเขียนได้ว่า 2x + 6 = 20 ได้ x = 7","bar":{"rows":[[{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"6","w":6}],[{"t":"20","w":20}]]}}'::jsonb),
  (4, 8, 4, '4', 'choice', 'ตาชั่งนี้เขียนเป็นบาร์โมเดลได้แบบใด (แท่งบน = จานซ้าย แท่งล่าง = จานขวา)', '{"l":{"x":4,"n":5},"r":{"x":0,"n":25}}'::jsonb, '[{"bar":{"rows":[[{"t":"x","w":6.25,"x":true},{"t":"x","w":6.25,"x":true},{"t":"x","w":6.25,"x":true},{"t":"x","w":6.25,"x":true}],[{"t":"25","w":25}]]}},{"bar":{"rows":[[{"t":"x","w":20,"x":true},{"t":"5","w":5}],[{"t":"25","w":25}]]}},{"bar":{"rows":[[{"t":"x","w":1.25,"x":true},{"t":"x","w":1.25,"x":true},{"t":"x","w":1.25,"x":true},{"t":"x","w":1.25,"x":true},{"t":"25","w":25}],[{"t":"5","w":30}]]}},{"bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"5","w":5}],[{"t":"25","w":25}]]}}]'::jsonb, 3, null, null, null, 'แท่งบนคือของบนจานซ้าย แท่งล่างคือของบนจานขวา ตาชั่งสมดุลแปลว่าสองแท่งยาวเท่ากัน', '{"text":"แท่งบนมี x 4 ท่อนต่อกับ 5 ยาวเท่ากับแท่งล่าง 25 จึงเขียนได้ว่า 4x + 5 = 25 ได้ x = 5","bar":{"rows":[[{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"x","w":5,"x":true},{"t":"5","w":5}],[{"t":"25","w":25}]]}}'::jsonb);
  end if;
end $$;
-- <<< จบคลังโจทย์ตาชั่ง

-- เลือก 1 แบบต่อข้อ ด้วย seed (รหัสคาบ:รหัสนักเรียน:s1) ได้ผลเดิมทุกครั้ง
create or replace function public._bal_pick(p_seed text)
returns setof public.balance_questions language sql stable security definer set search_path = public as $$
  with v as (select distinct slot, variant from public.balance_questions where active),
       pick as (select distinct on (slot) slot, variant from v order by slot, md5(p_seed || ':' || slot || ':' || variant))
  select q.* from public.balance_questions q
   where q.active and exists (select 1 from pick p where p.slot = q.slot and p.variant = q.variant)
   order by q.position, q.id
$$;
revoke all on function public._bal_pick(text) from public, anon, authenticated;

-- ข้อ 3: ทำตามปุ่มที่เลือกทีละขั้นกับทั้งสองข้างของ ax + b = c แล้วดูว่าเหลือ x = คำตอบไหม
create or replace function public._bal_steps_ok(p_eq jsonb, p_ops jsonb, p_answer numeric)
returns boolean language plpgsql immutable set search_path = public as $$
declare a numeric := (p_eq ->> 'a')::numeric; b numeric := (p_eq ->> 'b')::numeric; c numeric := (p_eq ->> 'c')::numeric;
        op text; k numeric;
begin
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) = 0 then return false; end if;
  for op in select jsonb_array_elements_text(p_ops) loop
    k := substr(op, 2)::numeric;
    case left(op, 1)
      when '+' then b := b + k; c := c + k;
      when '-' then b := b - k; c := c - k;
      when '*' then a := a * k; b := b * k; c := c * k;
      when '/' then a := a / k; b := b / k; c := c / k;
    end case;
  end loop;
  return round(a, 6) = 1 and round(b, 6) = 0 and round(c, 6) = round(p_answer, 6);
end;
$$;

-- ส่งชุดเช็กความเข้าใจของ Station 1 ไปหน้านักเรียนด้วย · ส่วนอื่นเหมือน migrate_exit_story.sql
create or replace function public.student_context(p_student_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions; passed3 boolean := false; passed1 boolean := false; room public.classrooms; seed text; seed1 text;
begin
  s := public.active_session();
  if s.id is null then
    select * into s from public.class_sessions
     where status = 'ended' and created_at > now() - interval '12 hours'
     order by created_at desc limit 1;
  end if;
  if s.id is not null then select * into room from public.classrooms where id = s.classroom_id; end if;
  seed := coalesce(s.id::text, '') || ':' || coalesce(p_student_id::text, '0');
  seed1 := seed || ':s1';
  if p_student_id is not null and s.id is not null then
    select exists (select 1 from public.checkins c join public.stations st on st.id = c.station_id
                    where c.session_id = s.id and c.student_id = p_student_id
                      and st.evidence_kind = 'exit_ticket' and c.status = 'passed') into passed3;
    select exists (select 1 from public.checkins c join public.stations st on st.id = c.station_id
                    where c.session_id = s.id and c.student_id = p_student_id
                      and st.evidence_kind = 'balance_check' and c.status = 'passed') into passed1;
  end if;
  return json_build_object(
    'server_now', now(),
    'session', case when s.id is null then null else json_build_object(
        'id', s.id, 'title', s.title, 'status', s.status,
        'current_round', s.current_round, 'round_minutes', s.round_minutes,
        'round_started_at', s.round_started_at) end,
    'classroom', case when room.id is null then null else json_build_object('id', room.id, 'name', room.name) end,
    'stations', (select coalesce(json_agg(json_build_object(
        'id', id, 'name', name, 'subtitle', subtitle, 'mode', mode,
        'evidence_kind', evidence_kind, 'evidence_prompt', evidence_prompt, 'rules', rules) order by id), '[]'::json)
        from public.stations),
    'students', (select coalesce(json_agg(json_build_object(
        'id', id, 'number', number, 'name', name, 'group_no', group_no) order by group_no, number), '[]'::json)
        from public.students
       where active and s.id is not null and (s.classroom_id is null or classroom_id = s.classroom_id)),
    -- ชุดข้อสอบของนักเรียนคนนี้ (สุ่มจากคลัง คงเดิมตลอดคาบ) ไม่ส่งคำตอบ
    'questions', (select coalesce(json_agg(json_build_object(
        'id', id, 'label', coalesce(label, position::text), 'kind', kind, 'question', question,
        'choices', choices, 'unit', unit, 'figure', figure, 'hint', hint) order by position, id), '[]'::json)
        from public._et_pick(seed)),
    'solutions', case when passed3 then (select coalesce(json_agg(json_build_object(
        'id', id, 'label', coalesce(label, position::text),
        'answer', case when kind = 'number' then (case when answer = trunc(answer) then trunc(answer)::text else answer::text end) || coalesce(' ' || unit, '')
                       else choices ->> correct_index end,
        'text', solution ->> 'text', 'figure', solution -> 'figure') order by position, id), '[]'::json)
        from public._et_pick(seed)) else null end,
    -- Station 1: เช็กความเข้าใจจากตาชั่ง (ชุดของนักเรียนคนนี้ ไม่ส่งคำตอบ) และเฉลยเมื่อผ่านแล้ว
    'balance', (select coalesce(json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'question', question, 'figure', figure,
        'choices', choices, 'eq', eq, 'ops', ops, 'hint', hint) order by position, id), '[]'::json)
        from public._bal_pick(seed1)),
    'balance_solutions', case when passed1 then (select coalesce(json_agg(json_build_object(
        'id', id, 'label', label,
        'answer', case when kind = 'steps' then 'x = ' || (case when answer = trunc(answer) then trunc(answer)::text else answer::text end)
                       when jsonb_typeof(choices -> correct_index) = 'object' then 'บาร์โมเดลแบบที่ ' || (correct_index + 1)
                       else choices ->> correct_index end,
        'text', solution ->> 'text', 'bar', solution -> 'bar') order by position, id), '[]'::json)
        from public._bal_pick(seed1)) else null end,
    -- รวงผึ้งของกลุ่ม: สมาชิกกลุ่มเดียวกันในห้องเดียวกัน และสถานีที่แต่ละคนผ่านแล้วในคาบนี้
    'group', case when p_student_id is null or s.id is null then null else (
        select coalesce(json_agg(json_build_object(
          'id', m.id, 'number', m.number, 'name', m.name,
          'passed', (select coalesce(json_agg(c.station_id order by c.station_id), '[]'::json)
                       from public.checkins c
                      where c.session_id = s.id and c.student_id = m.id and c.status = 'passed'))
          order by m.number), '[]'::json)
          from public.students m
          join public.students me on me.id = p_student_id
         where m.active and m.group_no = me.group_no and m.classroom_id is not distinct from me.classroom_id) end,
    'my_checkins', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'station_id', c.station_id, 'round', c.round, 'status', c.status,
        'score', c.score, 'max_score', c.max_score, 'details', c.details)), '[]'::json)
        from public.checkins c
        where p_student_id is not null and s.id is not null
          and c.session_id = s.id and c.student_id = p_student_id)
  );
end;
$$;

-- กันส่งข้อความอิสระเข้าสถานีตาชั่ง · ส่วนอื่นเหมือน migrate_station1.sql
create or replace function public.student_submit_evidence(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_evidence text, p_score int default null)
returns json language plpgsql security definer set search_path = public as $$
declare c public.checkins; k text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select evidence_kind into k from public.stations where id = c.station_id;
  if k = 'exit_ticket' then
    raise exception 'สถานีนี้ต้องส่ง Exit Ticket';
  end if;
  if k = 'game' then
    raise exception 'สถานีนี้ต้องส่งหลักฐานเกม รีเฟรชหน้าแล้วลองใหม่';
  end if;
  if k in ('balance', 'balance_check') then
    raise exception 'สถานีนี้ต้องทำเช็กความเข้าใจจากตาชั่ง รีเฟรชหน้าแล้วลองใหม่';
  end if;
  if length(trim(coalesce(p_evidence, ''))) = 0 then
    raise exception 'กรุณากรอกหลักฐานก่อนส่ง';
  end if;
  update public.checkins
     set evidence = left(trim(p_evidence), 1000),
         score = case when p_score is null then null else greatest(0, least(p_score, 100000)) end,
         status = 'passed',
         completed_at = coalesce(completed_at, now())
   where id = c.id
  returning * into c;
  return json_build_object('status', c.status, 'score', c.score);
end;
$$;

-- Station 1: ตรวจเช็กความเข้าใจตามชุดของนักเรียนคนนั้น · ยังไม่ผ่านส่งใหม่ได้
-- p_answers: {"<id>": ตำแหน่งตัวเลือก} หรือ {"<id>": ["-4", "/3"]} (ข้อ 3)
create or replace function public.student_submit_balance_check(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_answers jsonb, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; st public.stations; q record; raw jsonb; ok boolean; op text; steps text := null;
  total int := 0; correct int := 0; need int; tries int; items jsonb := '{}'::jsonb;
  wrong jsonb := '[]'::jsonb; wlabels text[] := '{}'; unsure_name text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select * into st from public.stations where id = c.station_id;
  if st.evidence_kind <> 'balance_check' then
    raise exception 'สถานีนี้ไม่ได้ใช้เช็กความเข้าใจจากตาชั่ง รีเฟรชหน้าแล้วลองใหม่';
  end if;
  if c.status = 'passed' then
    raise exception 'ผ่านเช็กความเข้าใจไปแล้ว';
  end if;
  unsure_name := case p_unsure when 'write' then 'เขียนสมการจากตาชั่ง' when 'same' then 'ทำเหมือนกันทั้งสองข้าง'
                   when 'order' then 'ลำดับขั้นตอน' when 'check' then 'แทนค่าตรวจคำตอบ'
                   when 'bar' then 'ตาชั่งกับบาร์โมเดล' when 'none' then 'มั่นใจทุกเรื่อง' end;
  if unsure_name is null then
    raise exception 'เลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อ (ข้อ 5)';
  end if;

  for q in select * from public._bal_pick(c.session_id::text || ':' || c.student_id::text || ':s1') order by position, id loop
    total := total + 1;
    raw := p_answers -> q.id::text;
    if raw is null or raw = 'null'::jsonb then
      raise exception 'ยังตอบไม่ครบทุกข้อ (ข้อ %)', q.label;
    end if;
    if q.kind = 'steps' then
      if jsonb_typeof(raw) <> 'array' or jsonb_array_length(raw) = 0 or jsonb_array_length(raw) > 6 then
        raise exception 'ข้อ % แตะปุ่มขั้นตอนอย่างน้อย 1 ขั้น (ไม่เกิน 6 ขั้น)', q.label;
      end if;
      for op in select jsonb_array_elements_text(raw) loop
        if not (q.ops ? op) then raise exception 'ขั้นตอนข้อ % ไม่ถูกต้อง', q.label; end if;
      end loop;
      ok := public._bal_steps_ok(q.eq, raw, q.answer);
      select string_agg(translate(x, '-*/', '−×÷'), ' → ') into steps from jsonb_array_elements_text(raw) x;
    else
      if jsonb_typeof(raw) <> 'number' or (raw #>> '{}') !~ '^[0-9]+$'
         or (raw #>> '{}')::int >= jsonb_array_length(coalesce(q.choices, '[]'::jsonb)) then
        raise exception 'คำตอบข้อ % ไม่ถูกต้อง', q.label;
      end if;
      ok := (raw #>> '{}')::int = q.correct_index;
    end if;
    items := items || jsonb_build_object(q.label, ok);
    if ok then
      correct := correct + 1;
    else
      wlabels := wlabels || q.label;
      wrong := wrong || jsonb_build_object('label', q.label, 'hint', q.hint);
    end if;
  end loop;
  if total = 0 then
    raise exception 'ยังไม่มีโจทย์เช็กความเข้าใจ ให้ครูรัน supabase/migrate_balance_check.sql';
  end if;

  need := least(total, coalesce((st.rules ->> 'min_correct')::int, 3));
  tries := coalesce((c.details ->> 'attempts')::int, 0) + 1;

  update public.checkins
     set score = correct, max_score = total,
         evidence = format('เช็กความเข้าใจ %s/%s', correct, total)
           || case when correct >= need then '' else ' (ยังไม่ผ่าน)' end
           || case when tries > 1 then format(' · ส่งครั้งที่ %s', tries) else '' end
           || coalesce(' · ขั้นที่เลือก: ' || steps, '')
           || ' · ไม่มั่นใจ: ' || unsure_name,
         details = jsonb_build_object('kind', 'bal_check', 'attempts', tries, 'unsure', p_unsure,
                     'items', items, 'wrong', to_jsonb(wlabels), 'need', need, 'steps', steps),
         status = case when correct >= need then 'passed' else 'in_progress' end,
         completed_at = case when correct >= need then now() else null end
   where id = c.id
  returning * into c;

  return json_build_object('status', c.status, 'score', c.score, 'max_score', c.max_score,
                           'need', need, 'attempts', tries, 'wrong', wrong);
end;
$$;

revoke all on function public.student_context(bigint) from public;
revoke all on function public.student_submit_balance_check(bigint, bigint, text, jsonb, text) from public;
grant execute on function public.student_context(bigint) to anon, authenticated;
grant execute on function public.student_submit_balance_check(bigint, bigint, text, jsonb, text) to anon, authenticated;

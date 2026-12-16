-- =====================================================================
-- Station 3 (สมการนี้มีรัก · Bee Book): Exit Ticket แบบบาร์โมเดล
-- รันใน Supabase > SQL Editor ครั้งเดียว หลัง migrate_game_station.sql (รันซ้ำได้)
--
-- ข้อสอบไล่ตามวิธีใน Bee Book: วาดบาร์ → ตัดส่วนที่เท่ากัน → แบ่งส่วนเท่ากัน → โจทย์ปัญหา
--   ข้อ 1, 2, 4ก เลือกตอบ · ข้อ 3, 4ข พิมพ์ตัวเลข · ข้อ 5 ขั้นที่ยังไม่มั่นใจ (ไม่คิดคะแนน)
-- ผ่านเมื่อตอบถูกอย่างน้อย min_correct ข้อ (เริ่มต้น 4 จาก 5)
-- ถ้ายังไม่ผ่าน ระบบบอกข้อที่ผิดและหน้า Bee Book ที่ควรอ่าน (ไม่เฉลย) แล้วส่งใหม่ได้
-- แก้เกณฑ์ได้ที่ Table Editor > stations > แถว id 3 > rules เช่น {"min_correct": 4}
-- แก้โจทย์ได้ที่ Table Editor > exit_ticket_questions
-- =====================================================================

-- คอลัมน์ใหม่ของคำถาม
alter table public.exit_ticket_questions add column if not exists label    text;   -- เลขข้อที่แสดง เช่น 1, 4ก
alter table public.exit_ticket_questions add column if not exists kind     text not null default 'choice';
alter table public.exit_ticket_questions add column if not exists answer   numeric; -- คำตอบของข้อแบบพิมพ์ตัวเลข
alter table public.exit_ticket_questions add column if not exists unit     text;    -- หน่วยหลังช่องคำตอบ เช่น บาท
alter table public.exit_ticket_questions add column if not exists figure   jsonb;   -- รูปบาร์โมเดลของโจทย์
alter table public.exit_ticket_questions add column if not exists hint     text;    -- หน้า Bee Book ที่ควรกลับไปอ่าน
alter table public.exit_ticket_questions add column if not exists solution jsonb;   -- เฉลย {text, figure} แสดงหลังผ่าน
alter table public.exit_ticket_questions alter column choices drop not null;
alter table public.exit_ticket_questions alter column correct_index drop not null;
alter table public.exit_ticket_questions drop constraint if exists exit_ticket_questions_kind_check;
alter table public.exit_ticket_questions add constraint exit_ticket_questions_kind_check
  check (kind in ('choice', 'number'));
alter table public.exit_ticket_answers add column if not exists answer_text text;

alter table public.stations add column if not exists rules jsonb;
alter table public.checkins add column if not exists details jsonb;

update public.stations
   set evidence_prompt = 'อ่าน Bee Book แล้วทำ Exit Ticket แก้สมการด้วยบาร์โมเดล',
       rules = coalesce(rules, '{}'::jsonb)
               || jsonb_build_object('min_correct', coalesce((rules->>'min_correct')::int, 4))
 where id = 3;

-- โจทย์ชุดใหม่ (ปิดชุดเดิมไว้ ไม่ลบ คำตอบเก่ายังดูได้)
do $$
begin
  if not exists (select 1 from public.exit_ticket_questions where label = '4ข') then
    update public.exit_ticket_questions set active = false;
    insert into public.exit_ticket_questions
      (position, label, kind, question, choices, correct_index, answer, unit, figure, hint, solution) values
    (1, '1', 'choice', 'สมการของบาร์โมเดลนี้คือข้อใด',
       '["3x + 6 = 27", "x + 6 = 27", "3x = 27 + 6", "6x + 3 = 27"]', 0, null, null,
       '{"rows":[[{"t":"x","w":7},{"t":"x","w":7},{"t":"x","w":7},{"t":"6","w":6}],[{"t":"27","w":27}]]}',
       'Bee Book หน้า 18 (ตัวอย่างที่ 2: วาดบาร์ฝั่งซ้ายกับฝั่งขวา)',
       '{"text":"บาร์บนคือ x สามส่วนต่อกับ 6 บาร์ล่างยาว 27 เท่ากับบาร์บน จึงเขียนได้ว่า 3x + 6 = 27","figure":{"rows":[[{"t":"x","w":7},{"t":"x","w":7},{"t":"x","w":7},{"t":"6","w":6}],[{"t":"27","w":27}]]}}'),
    (2, '2', 'choice', 'ตัดบาร์ 6 ออกทั้งบาร์บนและบาร์ล่างของข้อ 1 จะเหลือสมการใด',
       '["3x = 21", "3x = 33", "x + 6 = 9", "3x + 6 = 21"]', 0, null, null, null,
       'Bee Book หน้า 18–19 (ตัวอย่างที่ 2 ขั้นสอง: ตัดส่วนที่เท่ากันออก)',
       '{"text":"ตัด 6 ออกทั้งสองบาร์ บาร์ล่างเหลือ 27 − 6 = 21 จึงได้ 3x = 21","figure":{"rows":[[{"t":"x","w":7},{"t":"x","w":7},{"t":"x","w":7},{"t":"6","w":6,"ghost":true}],[{"t":"21","w":21},{"t":"6","w":6,"ghost":true}]]}}'),
    (3, '3', 'number', 'แบ่ง 21 ออกเป็น 3 ส่วนเท่ากัน x มีค่าเท่าใด',
       null, null, 7, null, null,
       'Bee Book หน้า 20–21 (ตัวอย่างที่ 3 ขั้นสาม: แบ่งส่วนที่เหลือให้เท่ากัน)',
       '{"text":"21 ÷ 3 = 7 จึงได้ x = 7 ตรวจคำตอบ: 3(7) + 6 = 21 + 6 = 27 ✓","figure":{"rows":[[{"t":"x","w":7}],[{"t":"7","w":7}]]}}'),
    (4, '4ก', 'choice', 'มะลิมีเงิน x บาท แม่ให้เงินเพิ่มอีก 2 เท่าของเงินที่มีอยู่ มะลินำเงินไปซื้อของ 60 บาท เหลือเงิน 90 บาท เขียนเป็นสมการได้ข้อใด',
       '["x + 2x − 60 = 90", "x + 2 − 60 = 90", "x + 2x + 60 = 90", "2x − 60 = 90"]', 0, null, null, null,
       'Bee Book หน้า 25 (ตัวอย่างที่ 5: เปลี่ยนโจทย์ปัญหาเป็นสมการ)',
       '{"text":"เงินที่มี x บวกเงินจากแม่ 2x ใช้ไป 60 เหลือ 90 จึงได้ x + 2x − 60 = 90","figure":{"rows":[[{"t":"x","w":50},{"t":"x","w":50},{"t":"x","w":50}],[{"t":"เหลือ 90","w":90},{"t":"ใช้ไป 60","w":60,"ghost":true}]]}}'),
    (5, '4ข', 'number', 'จากข้อ 4ก เดิมมะลิมีเงินกี่บาท',
       null, null, 50, 'บาท', null,
       'Bee Book หน้า 26–27 (ตัวอย่างที่ 5: หาค่า x และตรวจคำตอบ)',
       '{"text":"x + 2x = 90 + 60 จึงได้ 3x = 150 และ x = 50 ตรวจคำตอบ: 50 + 2(50) − 60 = 90 ✓","figure":{"rows":[[{"t":"x","w":50}],[{"t":"50","w":50}]]}}');
  end if;
end $$;

-- ส่งข้อมูลคำถามแบบใหม่ไปหน้านักเรียน (ไม่ส่งคำตอบ) และส่งเฉลยเฉพาะคนที่ผ่าน S3 แล้ว
create or replace function public.student_context(p_student_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions; passed3 boolean := false;
begin
  s := public.active_session();
  if s.id is null then
    select * into s from public.class_sessions
     where status = 'ended' and created_at > now() - interval '12 hours'
     order by created_at desc limit 1;
  end if;
  if p_student_id is not null and s.id is not null then
    select exists (select 1 from public.checkins c join public.stations st on st.id = c.station_id
                    where c.session_id = s.id and c.student_id = p_student_id
                      and st.evidence_kind = 'exit_ticket' and c.status = 'passed') into passed3;
  end if;
  return json_build_object(
    'server_now', now(),
    'session', case when s.id is null then null else json_build_object(
        'id', s.id, 'title', s.title, 'status', s.status,
        'current_round', s.current_round, 'round_minutes', s.round_minutes,
        'round_started_at', s.round_started_at) end,
    'stations', (select coalesce(json_agg(json_build_object(
        'id', id, 'name', name, 'subtitle', subtitle, 'mode', mode,
        'evidence_kind', evidence_kind, 'evidence_prompt', evidence_prompt, 'rules', rules) order by id), '[]'::json)
        from public.stations),
    'students', (select coalesce(json_agg(json_build_object(
        'id', id, 'number', number, 'name', name, 'group_no', group_no) order by group_no, number), '[]'::json)
        from public.students where active),
    'questions', (select coalesce(json_agg(json_build_object(
        'id', id, 'label', coalesce(label, position::text), 'kind', kind, 'question', question,
        'choices', choices, 'unit', unit, 'figure', figure, 'hint', hint) order by position, id), '[]'::json)
        from public.exit_ticket_questions where active),
    'solutions', case when passed3 then (select coalesce(json_agg(json_build_object(
        'id', id, 'label', coalesce(label, position::text),
        'answer', case when kind = 'number' then (case when answer = trunc(answer) then trunc(answer)::text else answer::text end) || coalesce(' ' || unit, '')
                       else choices ->> correct_index end,
        'text', solution ->> 'text', 'figure', solution -> 'figure') order by position, id), '[]'::json)
        from public.exit_ticket_questions where active) else null end,
    'my_checkins', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'station_id', c.station_id, 'round', c.round, 'status', c.status,
        'score', c.score, 'max_score', c.max_score, 'details', c.details)), '[]'::json)
        from public.checkins c
        where p_student_id is not null and s.id is not null
          and c.session_id = s.id and c.student_id = p_student_id)
  );
end;
$$;

-- Station 3: ส่ง Exit Ticket ตรวจที่เซิร์ฟเวอร์ ยังไม่ผ่านส่งใหม่ได้
-- p_answers = {"<question_id>": <ลำดับตัวเลือก เริ่ม 0> หรือ "<ตัวเลขที่พิมพ์>"}
-- p_unsure = draw | cut | split | write | none
drop function if exists public.student_submit_exit_ticket(bigint, bigint, text, jsonb);
create or replace function public.student_submit_exit_ticket(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_answers jsonb, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; st public.stations; q record; raw text; num text; ans int; ok boolean;
  total int := 0; correct int := 0; need int; tries int; wrong jsonb := '[]'::jsonb; wlabels text[] := '{}';
  unsure_name text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select * into st from public.stations where id = c.station_id;
  if st.evidence_kind <> 'exit_ticket' then
    raise exception 'สถานีนี้ไม่มี Exit Ticket';
  end if;
  if c.status = 'passed' then
    raise exception 'ผ่าน Exit Ticket ไปแล้ว';
  end if;
  unsure_name := case p_unsure when 'draw' then 'วาดบาร์จากโจทย์' when 'cut' then 'ตัดส่วนที่เท่ากัน'
                   when 'split' then 'แบ่งส่วนเท่ากัน' when 'write' then 'เขียนสมการจากโจทย์'
                   when 'none' then 'มั่นใจทุกขั้น' end;
  if unsure_name is null then
    raise exception 'เลือกขั้นที่ยังไม่มั่นใจ 1 ข้อ (ข้อ 5)';
  end if;

  for q in select * from public.exit_ticket_questions where active order by position, id loop
    total := total + 1;
    raw := trim(coalesce(p_answers ->> q.id::text, ''));
    if raw = '' then
      raise exception 'ยังตอบไม่ครบทุกข้อ (ข้อ %)', coalesce(q.label, q.position::text);
    end if;
    if q.kind = 'number' then
      num := regexp_replace(translate(raw, '−–—', '---'), '[^0-9.-]', '', 'g');
      if num !~ '^-?[0-9]+(\.[0-9]+)?$' then
        raise exception 'ข้อ % ใส่คำตอบเป็นตัวเลข เช่น 7', coalesce(q.label, q.position::text);
      end if;
      ok := num::numeric = q.answer;
      ans := null;
    else
      if raw !~ '^[0-9]+$' or raw::int >= jsonb_array_length(coalesce(q.choices, '[]'::jsonb)) then
        raise exception 'คำตอบข้อ % ไม่ถูกต้อง', coalesce(q.label, q.position::text);
      end if;
      ans := raw::int;
      ok := ans = q.correct_index;
    end if;
    insert into public.exit_ticket_answers (checkin_id, question_id, answer_index, answer_text, is_correct)
    values (c.id, q.id, ans, case when q.kind = 'number' then left(raw, 30) end, ok)
    on conflict (checkin_id, question_id) do update
      set answer_index = excluded.answer_index, answer_text = excluded.answer_text, is_correct = excluded.is_correct;
    if ok then
      correct := correct + 1;
    else
      wlabels := wlabels || coalesce(q.label, q.position::text);
      wrong := wrong || jsonb_build_object('label', coalesce(q.label, q.position::text), 'hint', q.hint);
    end if;
  end loop;

  need := least(total, coalesce((st.rules->>'min_correct')::int, 4));
  tries := coalesce((c.details->>'attempts')::int, 0) + 1;

  update public.checkins
     set score = correct, max_score = total,
         evidence = format('Exit Ticket %s/%s', correct, total)
           || case when correct >= need then '' else ' (ยังไม่ผ่าน)' end
           || case when tries > 1 then format(' · ส่งครั้งที่ %s', tries) else '' end
           || ' · ไม่มั่นใจ: ' || unsure_name,
         details = jsonb_build_object('kind', 'exit', 'attempts', tries, 'unsure', p_unsure,
                     'wrong', to_jsonb(wlabels), 'need', need),
         status = case when correct >= need then 'passed' else 'in_progress' end,
         completed_at = case when correct >= need then now() else null end
   where id = c.id
  returning * into c;

  return json_build_object('status', c.status, 'score', c.score, 'max_score', c.max_score,
                           'need', need, 'attempts', tries, 'wrong', wrong);
end;
$$;

revoke all on function public.student_context(bigint) from public;
revoke all on function public.student_submit_exit_ticket(bigint, bigint, text, jsonb, text) from public;
grant execute on function public.student_context(bigint) to anon, authenticated;
grant execute on function public.student_submit_exit_ticket(bigint, bigint, text, jsonb, text) to anon, authenticated;

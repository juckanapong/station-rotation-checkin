-- =====================================================================
-- Station 2 (Bee Math Game): หลักฐานการเรียนรู้แบบใหม่
-- รันใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้ ไม่เสียข้อมูล)
--
-- นักเรียนส่ง 4 อย่าง:
--   1) บทเรียนในเกมที่เล่นผ่าน   2) สมการ 1 ข้อที่แก้ได้ + ค่า x (ระบบตรวจด้วยการแทนค่า)
--   3) คะแนนผึ้งเร่งรีบ (ข้อที่ถูก)   4) เรื่องที่ยังไม่มั่นใจ
-- ผ่านเมื่อ: สมการถูก และ (ผ่านบทเรียน >= min_lessons หรือ ผึ้งเร่งรีบ >= min_timed)
-- แก้เกณฑ์ได้ที่ Table Editor > stations > แถว id 2 > คอลัมน์ rules
-- =====================================================================

alter table public.stations drop constraint if exists stations_evidence_kind_check;
alter table public.stations add constraint stations_evidence_kind_check
  check (evidence_kind in ('text', 'score', 'exit_ticket', 'game', 'balance', 'balance_check'));
alter table public.stations add column if not exists rules jsonb;
alter table public.checkins add column if not exists details jsonb;

update public.stations
   set evidence_kind = 'game',
       evidence_prompt = 'เล่นเกม Bee Math แล้วส่งหลักฐานว่าได้เรียนอะไร',
       rules = coalesce(rules, '{}'::jsonb) || jsonb_build_object(
         'game_url', 'https://juckanapong.github.io/Bee-math/',
         'min_lessons', coalesce((rules->>'min_lessons')::int, 2),
         'min_timed', coalesce((rules->>'min_timed')::int, 8))
 where id = 2;

-- ส่ง rules ของสถานีไปให้หน้านักเรียนด้วย
create or replace function public.student_context(p_student_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions;
begin
  s := public.active_session();
  if s.id is null then
    select * into s from public.class_sessions
     where status = 'ended' and created_at > now() - interval '12 hours'
     order by created_at desc limit 1;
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
        'id', id, 'question', question, 'choices', choices) order by position, id), '[]'::json)
        from public.exit_ticket_questions where active),
    'my_checkins', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'station_id', c.station_id, 'round', c.round, 'status', c.status,
        'score', c.score, 'max_score', c.max_score)), '[]'::json)
        from public.checkins c
        where p_student_id is not null and s.id is not null
          and c.session_id = s.id and c.student_id = p_student_id)
  );
end;
$$;

-- ตรวจสมการตัวแปรเดียวด้วยการแทนค่า (กติกาเดียวกับ src/equation.js)
-- คืนค่า: 'ok' เป็นจริง | 'false' ไม่จริง | 'trivial' เขียนแค่ x = ตัวเลข | 'badx' ค่า x ไม่ใช่ตัวเลข | 'invalid' อ่านสมการไม่ได้
-- ปลอดภัยจากการแทรกคำสั่ง: ก่อน execute เหลือแต่ตัวเลข เครื่องหมาย + - * / ( ) และคำว่า numeric ที่ฟังก์ชันใส่เอง
create or replace function public._eq_check(p_eq text, p_x text)
returns text language plpgsql immutable set search_path = public as $$
declare e text; xv text; prev text; lhs text; rhs text; d numeric; n int; v text;
begin
  if p_eq is null or p_x is null then return 'invalid'; end if;
  e := regexp_replace(translate(lower(p_eq), '−–—×·÷', '---**/'), '\s+', '', 'g');
  if length(e) = 0 or length(e) > 80 or e !~ '^[0-9a-z.+*/()=-]+$' then return 'invalid'; end if;
  if length(e) - length(replace(e, '=', '')) <> 1 then return 'invalid'; end if;
  if e ~ '[a-z]{2}' then return 'invalid'; end if;
  select count(distinct m[1]) into n from regexp_matches(e, '([a-z])', 'g') as m;
  if n <> 1 then return 'invalid'; end if;
  v := substring(e from '[a-z]');
  e := replace(e, v, 'x');
  if e ~ '^x=-?[0-9.]+$' or e ~ '^-?[0-9.]+=x$' then return 'trivial'; end if;
  if e ~ 'x[0-9.]' or e ~ '\)[0-9.]' then return 'invalid'; end if;
  loop
    prev := e;
    e := regexp_replace(e, '([0-9)x])([x(])', '\1*\2', 'g');
    exit when e = prev;
  end loop;
  xv := regexp_replace(translate(p_x, '−–—', '---'), '\s+', '', 'g');
  if xv !~ '^-?[0-9]+(\.[0-9]+)?(/[0-9]+(\.[0-9]+)?)?$' then return 'badx'; end if;
  e := replace(e, 'x', '(' || xv || ')');
  e := regexp_replace(e, '([0-9]+(\.[0-9]+)?)', '\1::numeric', 'g');
  e := regexp_replace(e, '([-+*/()=])', ' \1 ', 'g');
  lhs := split_part(e, '=', 1);
  rhs := split_part(e, '=', 2);
  begin
    execute 'select (' || lhs || ') - (' || rhs || ')' into d;
  exception when others then
    return 'invalid';
  end;
  if d is null then return 'invalid'; end if;
  return case when abs(d) < 0.000000001 then 'ok' else 'false' end;
end;
$$;

-- Station 2: ส่งหลักฐานเกม ตรวจเกณฑ์ที่เซิร์ฟเวอร์
create or replace function public.student_submit_game(
  p_checkin_id bigint, p_student_id bigint, p_code text,
  p_lessons jsonb, p_equation text, p_x text, p_timed int, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; st public.stations; chk text; nles int; minl int; mint int; ls text[]; summary text;
  allowed text[] := array['placement','u1l1','u1l2','u1l3','u1-test','u2l1','u2l2','u2l3','u2-test',
                          'u3l1','u3l2','u3l3','u3-test','u4plus'];
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select * into st from public.stations where id = c.station_id;
  if st.evidence_kind <> 'game' then
    raise exception 'สถานีนี้ไม่ได้ใช้แบบฟอร์มเกม';
  end if;
  if jsonb_typeof(coalesce(p_lessons, '[]'::jsonb)) <> 'array' then
    raise exception 'รายการบทเรียนไม่ถูกต้อง';
  end if;
  select coalesce(array_agg(distinct x), '{}') into ls
    from jsonb_array_elements_text(coalesce(p_lessons, '[]'::jsonb)) x where x = any(allowed);
  nles := cardinality(ls);
  if p_timed is not null and (p_timed < 0 or p_timed > 500) then
    raise exception 'จำนวนข้อของผึ้งเร่งรีบไม่ถูกต้อง';
  end if;
  if p_unsure is null or not (p_unsure = any(array['addsub','muldiv','twostep','bar','none'])) then
    raise exception 'เลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อ';
  end if;
  chk := public._eq_check(p_equation, p_x);
  if chk = 'trivial' then raise exception 'ใส่สมการจากเกมที่ต้องคำนวณ ไม่ใช่แค่ x = คำตอบ'; end if;
  if chk = 'badx' then raise exception 'ค่า x ต้องเป็นตัวเลข เช่น 5, -3 หรือ 2.5'; end if;
  if chk = 'invalid' then raise exception 'อ่านสมการไม่ได้ ลองเขียนแบบ 3x + 4 = 19'; end if;
  if chk = 'false' then raise exception 'แทนค่า x แล้วสมการยังไม่เป็นจริง ลองตรวจอีกครั้ง'; end if;
  minl := coalesce((st.rules->>'min_lessons')::int, 2);
  mint := coalesce((st.rules->>'min_timed')::int, 8);
  if nles < minl and coalesce(p_timed, 0) < mint then
    raise exception 'ยังไม่ถึงเกณฑ์: ผ่านบทเรียนอย่างน้อย % บท หรือผึ้งเร่งรีบได้ % ข้อขึ้นไป', minl, mint;
  end if;
  summary := 'บทเรียน ' || nles || ' บท'
    || case when p_timed is not null then ' · ผึ้งเร่งรีบ ' || p_timed || ' ข้อ' else '' end
    || ' · ' || left(trim(p_equation), 60) || ' ได้ x = ' || left(trim(p_x), 20)
    || case p_unsure when 'addsub' then ' · ไม่มั่นใจ: บวก/ลบ' when 'muldiv' then ' · ไม่มั่นใจ: คูณ/หาร'
                     when 'twostep' then ' · ไม่มั่นใจ: สองขั้นตอน' when 'bar' then ' · ไม่มั่นใจ: บาร์โมเดล'
                     else ' · มั่นใจทุกเรื่อง' end;
  update public.checkins
     set evidence = summary,
         score = p_timed,
         details = jsonb_build_object('kind', 'game', 'lessons', to_jsonb(ls),
                     'equation', left(trim(p_equation), 80), 'x', left(trim(p_x), 20),
                     'timed', p_timed, 'unsure', p_unsure),
         status = 'passed',
         completed_at = coalesce(completed_at, now())
   where id = c.id
  returning * into c;
  return json_build_object('status', c.status, 'score', c.score);
end;
$$;

-- กันส่งหลักฐานแบบเก่าเข้าสถานีที่ใช้แบบฟอร์มเกม (ข้ามเกณฑ์ไม่ได้)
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

revoke all on function public._eq_check(text, text) from public, anon, authenticated;
revoke all on function public.student_submit_game(bigint, bigint, text, jsonb, text, text, int, text) from public;
revoke all on function public.student_context(bigint) from public;
revoke all on function public.student_submit_evidence(bigint, bigint, text, text, int) from public;
grant execute on function public.student_submit_game(bigint, bigint, text, jsonb, text, text, int, text) to anon, authenticated;
grant execute on function public.student_context(bigint) to anon, authenticated;
grant execute on function public.student_submit_evidence(bigint, bigint, text, text, int) to anon, authenticated;

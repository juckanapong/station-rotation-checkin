-- =====================================================================
-- แก้บั๊กหน้านักเรียน (รันใน Supabase SQL Editor ได้เลย ไม่ลบข้อมูล)
--  1) หลังครูกด "จบคาบ" หน้านักเรียนแสดง "จบกิจกรรมแล้ว" แทน "รอครูเริ่มรอบ"
--  2) นักเรียนที่เคยเช็คอินสถานีแล้ว (เช่น เปลี่ยนเครื่องกลางทาง) เช็คอินซ้ำได้
--     แม้ระบบจะขึ้นรอบใหม่แล้ว โดยใช้รหัสของรอบที่เช็คอิน หรือรหัสรอบปัจจุบันของสถานีนั้น
-- =====================================================================

-- คาบที่นักเรียนเห็น: คาบที่กำลังใช้อยู่ ถ้าไม่มี ให้ใช้คาบล่าสุดที่จบไปภายใน 12 ชั่วโมง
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
        'evidence_kind', evidence_kind, 'evidence_prompt', evidence_prompt) order by id), '[]'::json)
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

create or replace function public.student_check_in(p_student_id bigint, p_station_id int, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  s   public.class_sessions;
  st  public.students;
  c   public.checkins;
  exp int;
begin
  select * into s from public.class_sessions
   where status = 'running' order by created_at desc limit 1;
  if not found then
    raise exception 'ยังไม่เริ่มรอบกิจกรรม รอครูกดเริ่มรอบก่อนนะ';
  end if;

  select * into st from public.students where id = p_student_id and active;
  if not found then
    raise exception 'ไม่พบชื่อนักเรียนในระบบ';
  end if;

  -- เคยเช็คอินสถานีนี้แล้ว (เช่น เปลี่ยนเครื่อง): ให้กลับเข้ามาส่งหลักฐานต่อได้
  select * into c from public.checkins
   where session_id = s.id and student_id = st.id and station_id = p_station_id;
  if found then
    if not exists (select 1 from public.station_codes
                    where session_id = s.id and round in (c.round, s.current_round)
                      and station_id = p_station_id and code = trim(coalesce(p_code, ''))) then
      raise exception 'รหัสสถานีไม่ถูกต้อง ลองดูรหัสที่สถานีอีกครั้ง';
    end if;
    return json_build_object('checkin_id', c.id, 'status', c.status,
                             'score', c.score, 'max_score', c.max_score);
  end if;

  if not exists (select 1 from public.station_codes
                  where session_id = s.id and round = s.current_round
                    and station_id = p_station_id and code = trim(coalesce(p_code, ''))) then
    raise exception 'รหัสสถานีไม่ถูกต้อง ลองดูรหัสที่สถานีอีกครั้ง';
  end if;

  exp := public.expected_station(st.group_no, s.current_round);
  if exp <> p_station_id then
    raise exception 'รอบนี้กลุ่ม % ต้องอยู่ที่ Station %', st.group_no, exp;
  end if;

  insert into public.checkins (session_id, student_id, station_id, round)
  values (s.id, st.id, p_station_id, s.current_round)
  on conflict (session_id, student_id, station_id) do update set round = public.checkins.round
  returning * into c;

  return json_build_object('checkin_id', c.id, 'status', c.status,
                           'score', c.score, 'max_score', c.max_score);
end;
$$;

-- ตรวจว่า checkin เป็นของนักเรียนคนนี้ และรหัสถูกต้อง (รหัสของรอบที่เช็คอิน หรือรอบปัจจุบัน)
create or replace function public._verify_checkin(p_checkin_id bigint, p_student_id bigint, p_code text)
returns public.checkins language plpgsql stable security definer set search_path = public as $$
declare c public.checkins; s public.class_sessions;
begin
  select * into c from public.checkins where id = p_checkin_id and student_id = p_student_id;
  if not found then
    raise exception 'ไม่พบการเช็คอินนี้ ลองเช็คอินใหม่อีกครั้ง';
  end if;
  select * into s from public.class_sessions where id = c.session_id and status = 'running';
  if not found then
    raise exception 'คาบเรียนนี้ปิดแล้ว';
  end if;
  if not exists (select 1 from public.station_codes
                  where session_id = c.session_id and round in (c.round, s.current_round)
                    and station_id = c.station_id and code = trim(coalesce(p_code, ''))) then
    raise exception 'รหัสสถานีไม่ถูกต้อง';
  end if;
  return c;
end;
$$;

revoke all on function public.student_context(bigint)               from public;
revoke all on function public.student_check_in(bigint, int, text)   from public;
revoke all on function public._verify_checkin(bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.student_context(bigint)             to anon, authenticated;
grant execute on function public.student_check_in(bigint, int, text) to anon, authenticated;

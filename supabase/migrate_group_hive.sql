-- =====================================================================
-- รวงผึ้งของกลุ่ม: หน้านักเรียนเห็นความคืบหน้าของทั้งกลุ่ม
-- รันใน Supabase > SQL Editor ครั้งเดียว หลัง migrate_game_link.sql (รันซ้ำได้ ไม่เสียข้อมูล)
--
-- เพิ่มช่อง 'group' ใน student_context: สมาชิกในกลุ่มเดียวกับนักเรียน + สถานีที่แต่ละคนผ่านแล้วในคาบนี้
-- รวง 1 ช่อง = เพื่อน 1 คนผ่าน 1 สถานี (คน × 3 สถานี) · ส่วนอื่นของฟังก์ชันเหมือน migrate_exit_ticket_bar.sql ทุกอย่าง
-- =====================================================================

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
    -- รวงผึ้งของกลุ่ม: สมาชิกทุกคนในกลุ่มเดียวกัน และสถานีที่แต่ละคนผ่านแล้วในคาบนี้
    'group', case when p_student_id is null or s.id is null then null else (
        select coalesce(json_agg(json_build_object(
          'id', m.id, 'number', m.number, 'name', m.name,
          'passed', (select coalesce(json_agg(c.station_id order by c.station_id), '[]'::json)
                       from public.checkins c
                      where c.session_id = s.id and c.student_id = m.id and c.status = 'passed'))
          order by m.number), '[]'::json)
          from public.students m
         where m.active and m.group_no = (select group_no from public.students where id = p_student_id)) end,
    'my_checkins', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'station_id', c.station_id, 'round', c.round, 'status', c.status,
        'score', c.score, 'max_score', c.max_score, 'details', c.details)), '[]'::json)
        from public.checkins c
        where p_student_id is not null and s.id is not null
          and c.session_id = s.id and c.student_id = p_student_id)
  );
end;
$$;

revoke all on function public.student_context(bigint) from public;
grant execute on function public.student_context(bigint) to anon, authenticated;

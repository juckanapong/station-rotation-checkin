-- =====================================================================
-- หลายห้องเรียน: แต่ละห้อง (เช่น ม.1/1, ม.1/2) มีรายชื่อนักเรียนของตัวเอง และคาบเรียนผูกกับห้อง
-- วิธีใช้: Supabase > SQL Editor > New query > วางทั้งไฟล์ > Run (ครั้งเดียว รันซ้ำได้ ไม่ลบข้อมูล)
-- รายชื่อและคาบเรียนเดิมทั้งหมดจะย้ายเข้า "ห้องเรียนของฉัน" ให้เอง (เปลี่ยนชื่อห้องได้ที่หน้าครู)
-- ต้องรัน migrate_group_hive.sql และ migrate_station1.sql มาก่อน (ฟังก์ชัน student_context ด้านล่างเป็นรุ่นต่อจากไฟล์นั้น)
-- =====================================================================

create table if not exists public.classrooms (
  id         bigint generated always as identity primary key,
  name       text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table public.students       add column if not exists classroom_id bigint references public.classrooms(id) on delete cascade;
alter table public.class_sessions add column if not exists classroom_id bigint references public.classrooms(id) on delete set null;
create index if not exists students_classroom_idx       on public.students (classroom_id);
create index if not exists class_sessions_classroom_idx on public.class_sessions (classroom_id, created_at desc);

-- ย้ายข้อมูลเดิม: ยังไม่มีห้องเลย → สร้าง "ห้องเรียนของฉัน" แล้วใส่รายชื่อและคาบเดิมทั้งหมดเข้าไป
do $$
declare cid bigint;
begin
  select id into cid from public.classrooms order by id limit 1;
  if cid is null then
    insert into public.classrooms (name) values ('ห้องเรียนของฉัน') returning id into cid;
  end if;
  update public.students       set classroom_id = cid where classroom_id is null;
  update public.class_sessions set classroom_id = cid where classroom_id is null;
end $$;

-- เพิ่มนักเรียนโดยไม่ระบุห้อง (เช่น หน้าเว็บรุ่นเก่าที่ยังเปิดค้างอยู่) → เข้าห้องแรก
create or replace function public._default_classroom()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.classroom_id is null then
    select id into new.classroom_id from public.classrooms order by id limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists students_default_classroom on public.students;
create trigger students_default_classroom before insert on public.students
  for each row execute function public._default_classroom();
drop trigger if exists sessions_default_classroom on public.class_sessions;
create trigger sessions_default_classroom before insert on public.class_sessions
  for each row execute function public._default_classroom();

alter table public.classrooms enable row level security;
drop policy if exists teacher_all on public.classrooms;
create policy teacher_all on public.classrooms for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

do $$
begin
  begin alter publication supabase_realtime add table public.classrooms; exception when others then null; end;
end $$;

-- ---------------------------------------------------------------------
-- เริ่มคาบใหม่ของห้องที่เลือก (ไม่ระบุห้อง → ห้องแรก) · คาบอื่นที่ยังเปิดอยู่จะจบให้เอง (สอนได้ทีละห้อง)
-- ---------------------------------------------------------------------
drop function if exists public.teacher_new_session(text);
create or replace function public.teacher_new_session(p_title text default null, p_classroom_id bigint default null)
returns public.class_sessions language plpgsql security definer set search_path = public as $$
declare s public.class_sessions; r public.classrooms;
begin
  if not public.is_teacher() then raise exception 'ต้องเป็นครูเท่านั้น'; end if;
  if p_classroom_id is null then select * into r from public.classrooms order by id limit 1;
  else select * into r from public.classrooms where id = p_classroom_id; end if;
  if r.id is null then raise exception 'ไม่พบห้องเรียนนี้ เพิ่มห้องที่แท็บรายชื่อนักเรียนก่อน'; end if;
  update public.class_sessions set status = 'ended' where status <> 'ended';
  insert into public.class_sessions (title, classroom_id)
  values (coalesce(nullif(trim(p_title), ''), r.name || ' · ' || to_char(now() at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI')), r.id)
  returning * into s;
  return s;
end;
$$;
revoke all on function public.teacher_new_session(text, bigint) from public, anon;
grant execute on function public.teacher_new_session(text, bigint) to authenticated;

-- ---------------------------------------------------------------------
-- เช็คอิน: ต้องเป็นนักเรียนของห้องที่กำลังเรียนอยู่ (ส่วนอื่นเหมือนเดิม)
-- ---------------------------------------------------------------------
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
  if s.classroom_id is not null and st.classroom_id is distinct from s.classroom_id then
    raise exception 'ชื่อนี้ไม่ได้อยู่ในห้องที่กำลังเรียน กด "ไม่ใช่ฉัน" แล้วเลือกชื่อใหม่';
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
revoke all on function public.student_check_in(bigint, int, text) from public;
grant execute on function public.student_check_in(bigint, int, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- หน้านักเรียน: รายชื่อและรวงผึ้งเฉพาะห้องที่กำลังเรียน + ชื่อห้อง ('classroom')
-- ยังไม่มีคาบเลย → ไม่ส่งรายชื่อ (ไม่ให้นักเรียนเห็นรายชื่อห้องอื่น) · ส่วนอื่นเหมือน migrate_group_hive.sql
-- ---------------------------------------------------------------------
create or replace function public.student_context(p_student_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions; passed3 boolean := false; room public.classrooms;
begin
  s := public.active_session();
  if s.id is null then
    select * into s from public.class_sessions
     where status = 'ended' and created_at > now() - interval '12 hours'
     order by created_at desc limit 1;
  end if;
  if s.id is not null then select * into room from public.classrooms where id = s.classroom_id; end if;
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
    'classroom', case when room.id is null then null else json_build_object('id', room.id, 'name', room.name) end,
    'stations', (select coalesce(json_agg(json_build_object(
        'id', id, 'name', name, 'subtitle', subtitle, 'mode', mode,
        'evidence_kind', evidence_kind, 'evidence_prompt', evidence_prompt, 'rules', rules) order by id), '[]'::json)
        from public.stations),
    'students', (select coalesce(json_agg(json_build_object(
        'id', id, 'number', number, 'name', name, 'group_no', group_no) order by group_no, number), '[]'::json)
        from public.students
       where active and s.id is not null and (s.classroom_id is null or classroom_id = s.classroom_id)),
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
revoke all on function public.student_context(bigint) from public;
grant execute on function public.student_context(bigint) to anon, authenticated;

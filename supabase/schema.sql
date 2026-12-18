-- =====================================================================
-- Station Rotation Check-in : Supabase schema
-- วิธีใช้: Supabase Dashboard > SQL Editor > New query > วางทั้งไฟล์ > Run
-- (รันซ้ำได้ ไฟล์นี้จะลบตารางเดิมของระบบนี้แล้วสร้างใหม่ รายชื่อนักเรียนและผลทุกคาบจะหาย)
-- ต้องวางและรันให้ครบทั้งไฟล์ ถ้ารันไม่ครบ Station 2 จะเป็นช่องกรอกคะแนนแทนเกม ซ่อมได้ด้วย supabase/repair_all.sql
-- =====================================================================

create extension if not exists pgcrypto;

drop table if exists public.exit_ticket_answers cascade;
drop table if exists public.exit_ticket_questions cascade;
drop table if exists public.checkins cascade;
drop table if exists public.station_codes cascade;
drop table if exists public.class_sessions cascade;
drop table if exists public.students cascade;
drop table if exists public.stations cascade;
drop table if exists public.teachers cascade;
drop table if exists public.classrooms cascade;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

-- อีเมลครูที่มีสิทธิ์เข้า Dashboard
create table public.teachers (
  email text primary key
);

create table public.stations (
  id              int primary key check (id between 1 and 3),
  name            text not null,
  subtitle        text,
  mode            text not null,               -- 'Face-to-Face' | 'Online'
  evidence_kind   text not null check (evidence_kind in ('text','score','exit_ticket')),
  evidence_prompt text
);

create table public.students (
  id         bigint generated always as identity primary key,
  number     int  not null,
  name       text not null,
  group_no   int  not null check (group_no between 1 and 3),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.class_sessions (
  id               uuid primary key default gen_random_uuid(),
  title            text not null default 'คาบเรียน',
  status           text not null default 'waiting' check (status in ('waiting','running','ended')),
  current_round    int  not null default 0 check (current_round between 0 and 3),
  round_minutes    int  not null default 15 check (round_minutes between 1 and 120),
  round_started_at timestamptz,
  created_at       timestamptz not null default now()
);

-- รหัส 4 หลักของแต่ละสถานี เปลี่ยนทุกรอบ
create table public.station_codes (
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  round      int  not null,
  station_id int  not null references public.stations(id),
  code       text not null,
  primary key (session_id, round, station_id)
);

create table public.checkins (
  id                  bigint generated always as identity primary key,
  session_id          uuid   not null references public.class_sessions(id) on delete cascade,
  student_id          bigint not null references public.students(id) on delete cascade,
  station_id          int    not null references public.stations(id),
  round               int    not null,
  status              text   not null default 'in_progress' check (status in ('in_progress','passed')),
  evidence            text,
  score               int,
  max_score           int,
  approved_by_teacher boolean not null default false,
  checked_in_at       timestamptz not null default now(),
  completed_at        timestamptz,
  unique (session_id, student_id, station_id)
);

create table public.exit_ticket_questions (
  id            bigint generated always as identity primary key,
  position      int   not null,
  question      text  not null,
  choices       jsonb not null,      -- ["ตัวเลือก 1","ตัวเลือก 2",...]
  correct_index int   not null,      -- เริ่มนับจาก 0
  active        boolean not null default true
);

create table public.exit_ticket_answers (
  id           bigint generated always as identity primary key,
  checkin_id   bigint not null references public.checkins(id) on delete cascade,
  question_id  bigint not null references public.exit_ticket_questions(id) on delete cascade,
  answer_index int,
  is_correct   boolean not null default false,
  unique (checkin_id, question_id)
);

create index on public.checkins (session_id);
create index on public.exit_ticket_answers (checkin_id);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.is_teacher()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.teachers
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- กลุ่ม g ในรอบ r ต้องอยู่สถานีไหน (หมุนตามเข็มนาฬิกา 1 → 2 → 3)
-- กลุ่ม 1: 1,2,3 | กลุ่ม 2: 2,3,1 | กลุ่ม 3: 3,1,2
create or replace function public.expected_station(g int, r int)
returns int language sql immutable as $$
  select ((g - 1 + r - 1) % 3) + 1;
$$;

create or replace function public.active_session()
returns public.class_sessions language sql stable security definer set search_path = public as $$
  select * from public.class_sessions
  where status in ('waiting','running')
  order by created_at desc limit 1;
$$;

-- ---------------------------------------------------------------------
-- RLS: ปิดการเข้าถึงตารางโดยตรงทั้งหมด ยกเว้นครู
-- นักเรียน (anon) ทำงานผ่านฟังก์ชัน student_* ด้านล่างเท่านั้น
-- ---------------------------------------------------------------------

alter table public.teachers              enable row level security;
alter table public.stations              enable row level security;
alter table public.students              enable row level security;
alter table public.class_sessions        enable row level security;
alter table public.station_codes         enable row level security;
alter table public.checkins              enable row level security;
alter table public.exit_ticket_questions enable row level security;
alter table public.exit_ticket_answers   enable row level security;

create policy teacher_read_self on public.teachers for select to authenticated using (public.is_teacher());
create policy teacher_all on public.stations              for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.students              for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.class_sessions        for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.station_codes         for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.checkins              for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.exit_ticket_questions for all to authenticated using (public.is_teacher()) with check (public.is_teacher());
create policy teacher_all on public.exit_ticket_answers   for all to authenticated using (public.is_teacher()) with check (public.is_teacher());

-- ---------------------------------------------------------------------
-- Student functions (เรียกได้โดยไม่ต้องล็อกอิน)
-- ---------------------------------------------------------------------

-- ข้อมูลที่หน้าเช็คอินต้องใช้: คาบปัจจุบัน สถานี รายชื่อ คำถาม (ไม่มีเฉลย) และสถานะของนักเรียนคนนั้น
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


-- Station 1 และ 2: ส่งหลักฐานเป็นข้อความ/คะแนน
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

-- Station 3: ส่ง Exit Ticket ตรวจคะแนนที่เซิร์ฟเวอร์ ส่งได้ครั้งเดียว
-- p_answers = {"<question_id>": <answer_index>, ...}
create or replace function public.student_submit_exit_ticket(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_answers jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; k text; q record; ans int; total int := 0; correct int := 0;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select evidence_kind into k from public.stations where id = c.station_id;
  if k <> 'exit_ticket' then
    raise exception 'สถานีนี้ไม่มี Exit Ticket';
  end if;
  if c.status = 'passed' then
    raise exception 'ส่ง Exit Ticket ไปแล้ว';
  end if;

  for q in select * from public.exit_ticket_questions where active order by position, id loop
    total := total + 1;
    ans := nullif(p_answers ->> q.id::text, '')::int;
    if ans is null then
      raise exception 'ยังตอบไม่ครบทุกข้อ';
    end if;
    insert into public.exit_ticket_answers (checkin_id, question_id, answer_index, is_correct)
    values (c.id, q.id, ans, ans = q.correct_index)
    on conflict (checkin_id, question_id) do update
      set answer_index = excluded.answer_index, is_correct = excluded.is_correct;
    if ans = q.correct_index then correct := correct + 1; end if;
  end loop;

  update public.checkins
     set score = correct, max_score = total,
         evidence = format('Exit Ticket %s/%s', correct, total),
         status = 'passed', completed_at = now()
   where id = c.id
  returning * into c;

  return json_build_object('status', c.status, 'score', c.score, 'max_score', c.max_score);
end;
$$;

-- ---------------------------------------------------------------------
-- Teacher functions
-- ---------------------------------------------------------------------

create or replace function public.teacher_new_session(p_title text default null)
returns public.class_sessions language plpgsql security definer set search_path = public as $$
declare s public.class_sessions;
begin
  if not public.is_teacher() then raise exception 'ต้องเป็นครูเท่านั้น'; end if;
  update public.class_sessions set status = 'ended' where status <> 'ended';
  insert into public.class_sessions (title)
  values (coalesce(nullif(trim(p_title), ''), 'คาบเรียน ' || to_char(now() at time zone 'Asia/Bangkok', 'DD/MM/YYYY HH24:MI')))
  returning * into s;
  return s;
end;
$$;

create or replace function public.teacher_next_round(p_session_id uuid)
returns public.class_sessions language plpgsql security definer set search_path = public as $$
declare s public.class_sessions; i int;
begin
  if not public.is_teacher() then raise exception 'ต้องเป็นครูเท่านั้น'; end if;
  select * into s from public.class_sessions where id = p_session_id for update;
  if not found then raise exception 'ไม่พบคาบเรียน'; end if;
  if s.status = 'ended' then raise exception 'คาบเรียนนี้จบแล้ว'; end if;
  if s.current_round >= 3 then raise exception 'ครบ 3 รอบแล้ว'; end if;

  update public.class_sessions
     set current_round = current_round + 1, status = 'running', round_started_at = now()
   where id = s.id
  returning * into s;

  for i in 1..3 loop
    insert into public.station_codes (session_id, round, station_id, code)
    values (s.id, s.current_round, i, lpad((floor(random() * 10000))::int::text, 4, '0'))
    on conflict do nothing;
  end loop;
  return s;
end;
$$;

-- เปลี่ยนรอบอัตโนมัติเมื่อหมดเวลา (หน้าเว็บทุกหน้าเรียกได้ แต่จะเปลี่ยนเฉพาะเมื่อหมดเวลาจริง)
-- เวลาเริ่มรอบใหม่ = เวลาเริ่มรอบเดิม + round_minutes เวลาจึงไม่เลื่อนสะสม
-- รอบที่ 3 หมดเวลาแล้วจะไม่ทำอะไร รอครูกด "จบคาบ" เอง
create or replace function public.auto_advance()
returns void language plpgsql security definer set search_path = public as $$
declare s public.class_sessions; i int;
begin
  select * into s from public.class_sessions
   where status = 'running' and current_round between 1 and 2
     and round_started_at + make_interval(mins => round_minutes) <= now()
   order by created_at desc limit 1
   for update skip locked;
  if not found then return; end if;

  while s.current_round < 3
        and s.round_started_at + make_interval(mins => s.round_minutes) <= now() loop
    s.current_round    := s.current_round + 1;
    s.round_started_at := s.round_started_at + make_interval(mins => s.round_minutes);
    for i in 1..3 loop
      insert into public.station_codes (session_id, round, station_id, code)
      values (s.id, s.current_round, i, lpad((floor(random() * 10000))::int::text, 4, '0'))
      on conflict do nothing;
    end loop;
  end loop;

  update public.class_sessions
     set current_round = s.current_round, round_started_at = s.round_started_at
   where id = s.id;
end;
$$;

create or replace function public.teacher_end_session(p_session_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_teacher() then raise exception 'ต้องเป็นครูเท่านั้น'; end if;
  update public.class_sessions set status = 'ended' where id = p_session_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------

revoke all on function public.student_context(bigint)                              from public;
revoke all on function public.student_check_in(bigint, int, text)                  from public;
revoke all on function public._verify_checkin(bigint, bigint, text)                from public, anon, authenticated;
revoke all on function public.student_submit_evidence(bigint, bigint, text, text, int) from public;
revoke all on function public.student_submit_exit_ticket(bigint, bigint, text, jsonb)  from public;
revoke all on function public.teacher_new_session(text)  from public, anon;
revoke all on function public.teacher_next_round(uuid)   from public, anon;
revoke all on function public.teacher_end_session(uuid)  from public, anon;
revoke all on function public.active_session()           from public, anon;
revoke all on function public.auto_advance()             from public;

grant execute on function public.student_context(bigint)                              to anon, authenticated;
grant execute on function public.student_check_in(bigint, int, text)                  to anon, authenticated;
grant execute on function public.student_submit_evidence(bigint, bigint, text, text, int) to anon, authenticated;
grant execute on function public.student_submit_exit_ticket(bigint, bigint, text, jsonb)  to anon, authenticated;
grant execute on function public.teacher_new_session(text) to authenticated;
grant execute on function public.teacher_next_round(uuid)  to authenticated;
grant execute on function public.teacher_end_session(uuid) to authenticated;
grant execute on function public.is_teacher()              to authenticated;
grant execute on function public.auto_advance()            to anon, authenticated;

-- Realtime สำหรับ Dashboard ของครู
do $$
begin
  begin alter publication supabase_realtime add table public.checkins;       exception when others then null; end;
  begin alter publication supabase_realtime add table public.class_sessions; exception when others then null; end;
  begin alter publication supabase_realtime add table public.station_codes;  exception when others then null; end;
  begin alter publication supabase_realtime add table public.students;       exception when others then null; end;
end $$;

-- ---------------------------------------------------------------------
-- ข้อมูลเริ่มต้น
-- ---------------------------------------------------------------------

insert into public.stations (id, name, subtitle, mode, evidence_kind, evidence_prompt) values
 (1, 'ชั่ง (มันส์) เถอะ Station', 'Teacher-led discussion · PhET Colorado', 'Face-to-Face', 'text',
     'จากการทดลองตาชั่งใน PhET ให้เขียนสมการที่ได้ และค่า x ที่ทำให้ตาชั่งสมดุล'),
 (2, 'Bee Math Game Station', 'เกมสมการเชิงเส้นตัวแปรเดียว · Bee Math', 'Online', 'score',
     'กรอกคะแนนที่ได้จากเกม Bee Math และด่านที่เล่นถึง'),
 (3, 'สมการนี้มีรัก Station', 'เรียนด้วยตนเองผ่าน Bee Book · Exit Ticket', 'Online', 'exit_ticket',
     'อ่าน Bee Book ให้จบ แล้วทำ Exit Ticket');

-- Exit Ticket (ร่าง) แก้ได้ที่ Table Editor > exit_ticket_questions
-- correct_index เริ่มนับจาก 0
insert into public.exit_ticket_questions (position, question, choices, correct_index) values
 (1, 'คำตอบของสมการ 2x + 5 = 19 คือข้อใด',
     '["x = 7", "x = 12", "x = 24", "x = 5"]', 0),
 (2, 'คำตอบของสมการ 5x − 8 = 3x + 4 คือข้อใด',
     '["x = 2", "x = −2", "x = 6", "x = 12"]', 2),
 (3, 'ซื้อปากกา 3 ด้าม ราคาด้ามละ x บาท จ่ายเงิน 100 บาท ได้เงินทอน 25 บาท ข้อใดเป็นสมการที่ถูกต้อง',
     '["3x − 25 = 100", "3x + 25 = 100", "x + 25 = 100", "3x = 125"]', 1);

-- รายชื่อนักเรียนตัวอย่าง 14 คน (กลุ่ม 1 = 5 คน, กลุ่ม 2 = 5 คน, กลุ่ม 3 = 4 คน)
-- แก้ชื่อจริงได้ที่หน้า Dashboard > แท็บ "รายชื่อนักเรียน"
insert into public.students (number, name, group_no)
select n, 'นักเรียน ' || n, case when n <= 5 then 1 when n <= 10 then 2 else 3 end
from generate_series(1, 14) as n;

-- =====================================================================
-- สำคัญ: ใส่อีเมลครูที่ใช้ล็อกอิน แล้ว Run บรรทัดนี้ (แก้อีเมลก่อน)
-- =====================================================================
insert into public.teachers (email) values ('teacher@example.com');


-- ===== Station 2 แบบฟอร์มเกม (เหมือนไฟล์ supabase/migrate_game_station.sql) =====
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

-- ===== Station 3 Exit Ticket บาร์โมเดล (เหมือนไฟล์ supabase/migrate_exit_ticket_bar.sql) =====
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


-- ===== (เหมือนไฟล์ supabase/migrate_game_link.sql) =====

-- =====================================================================
-- Station 2: เกม Bee Math ส่งผลเข้าระบบเอง
-- รันใน Supabase > SQL Editor ครั้งเดียว หลัง migrate_exit_ticket_bar.sql (รันซ้ำได้ ไม่เสียข้อมูล)
--
-- ลำดับการทำงาน
--   1) นักเรียนเช็คอิน Station 2 → หน้าสถานีขอ "ลิงก์เกม" (student_game_link) ได้ token ของการเช็คอินนั้น
--   2) ปุ่ม "เปิดเกม" เปิด https://juckanapong.github.io/Bee-math/?station=<token>
--   3) เกมจำ token ไว้ แล้วทุกครั้งที่จบบทเรียน ด่านทดสอบ วัดระดับ หรือผึ้งเร่งรีบ จะเรียก game_report
--   4) หน้าสถานีเห็นความคืบหน้าเอง (checkins.details.kind = 'game_live') ถึงเกณฑ์แล้วนักเรียนเลือกเรื่องที่ยังไม่มั่นใจ
--      แล้วกดส่ง (student_submit_game_auto) เซิร์ฟเวอร์ตรวจเกณฑ์จากผลที่เกมส่งมาเท่านั้น
-- แบบฟอร์มกรอกเองเดิม (student_submit_game) ยังใช้ได้ สำหรับเครื่องที่เกมส่งผลไม่ได้
-- เกณฑ์ผ่านใช้ค่าเดิมใน stations.rules ของแถว id 2: min_lessons, min_timed
-- =====================================================================

alter table public.checkins add column if not exists game_token uuid;
update public.checkins set game_token = gen_random_uuid() where game_token is null;
alter table public.checkins alter column game_token set default gen_random_uuid();
create unique index if not exists checkins_game_token_key on public.checkins (game_token);

-- หน้าสถานีขอ token สำหรับเปิดเกม (ตรวจรหัสสถานีเหมือนการส่งหลักฐาน)
create or replace function public.student_game_link(p_checkin_id bigint, p_student_id bigint, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare c public.checkins; k text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select evidence_kind into k from public.stations where id = c.station_id;
  if k <> 'game' then
    raise exception 'สถานีนี้ไม่ได้ใช้เกม';
  end if;
  return json_build_object('token', c.game_token);
end;
$$;

-- เกมส่งผล 1 รอบ: p_kind = lesson | test | placement | timed
--   lesson/test: p_node = id ด่านในเกม เช่น u1l1, u2-test (บทที่ 4 ขึ้นไปนับเป็น u4plus)
--   timed: p_score = ข้อที่ถูกในผึ้งเร่งรีบ
-- รับเฉพาะการเช็คอินที่ยังไม่ผ่าน และคาบยังเปิดอยู่ · เก็บเหตุการณ์ล่าสุด 30 รายการ · สูงสุด 200 ครั้งต่อการเช็คอิน
create or replace function public.game_report(
  p_token uuid, p_kind text, p_node text default null, p_passed boolean default false,
  p_score int default null, p_total int default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; d jsonb; node text; lessons jsonb; ev jsonb; n int;
begin
  if p_token is null or p_kind is null or not (p_kind = any(array['lesson','test','placement','timed'])) then
    return json_build_object('ok', false, 'reason', 'bad_input');
  end if;
  select * into c from public.checkins where game_token = p_token for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'unknown_token');
  end if;
  if not exists (select 1 from public.class_sessions where id = c.session_id and status = 'running') then
    return json_build_object('ok', false, 'reason', 'session_closed');
  end if;
  if c.status = 'passed' then
    return json_build_object('ok', true, 'reason', 'already_passed');
  end if;
  d := case when c.details->>'kind' = 'game_live' then c.details
            else jsonb_build_object('kind', 'game_live', 'lessons', '[]'::jsonb, 'timed', null, 'events', '[]'::jsonb, 'reports', 0) end;
  n := coalesce((d->>'reports')::int, 0);
  if n >= 200 then
    return json_build_object('ok', false, 'reason', 'too_many');
  end if;

  node := case
    when p_kind = 'placement' then 'placement'
    when p_node ~ '^u[1-3](l[1-3]|-test)$' then p_node
    when p_node ~ '^u([4-9]|[1-9][0-9])' then 'u4plus'
    else null end;
  if p_kind in ('lesson', 'test') and node is null then
    return json_build_object('ok', false, 'reason', 'bad_node');
  end if;

  lessons := coalesce(d->'lessons', '[]'::jsonb);
  if coalesce(p_passed, false) and node is not null and not lessons ? node then
    lessons := lessons || to_jsonb(node);
  end if;
  ev := jsonb_build_object('k', p_kind, 'n', node, 'ok', coalesce(p_passed, false), 'at', now())
     || case when p_score is not null then jsonb_build_object('s', greatest(0, least(p_score, 500))) else '{}'::jsonb end
     || case when p_total is not null then jsonb_build_object('t', greatest(0, least(p_total, 500))) else '{}'::jsonb end;

  d := d || jsonb_build_object(
    'lessons', lessons,
    'timed', case when p_kind = 'timed' and p_score is not null
                  then to_jsonb(greatest(coalesce((d->>'timed')::int, 0), least(greatest(p_score, 0), 500)))
                  else coalesce(d->'timed', 'null'::jsonb) end,
    'events', (select coalesce(jsonb_agg(e order by i), '[]'::jsonb) from (
                 select e, i from jsonb_array_elements(coalesce(d->'events', '[]'::jsonb) || jsonb_build_array(ev))
                   with ordinality as t(e, i)
                 order by i desc limit 30) x),
    'reports', n + 1,
    'last_at', now());
  update public.checkins set details = d where id = c.id;
  return json_build_object('ok', true, 'lessons', jsonb_array_length(lessons), 'timed', d->'timed');
end;
$$;

-- ส่งหลักฐาน Station 2 จากผลที่เกมส่งมา: นักเรียนเลือกแค่เรื่องที่ยังไม่มั่นใจ
create or replace function public.student_submit_game_auto(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare
  c public.checkins; st public.stations; d jsonb; nles int; timed int; minl int; mint int; summary text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select * into st from public.stations where id = c.station_id;
  if st.evidence_kind <> 'game' then
    raise exception 'สถานีนี้ไม่ได้ใช้เกม';
  end if;
  if c.status = 'passed' then
    return json_build_object('status', c.status, 'score', c.score);
  end if;
  if p_unsure is null or not (p_unsure = any(array['addsub','muldiv','twostep','bar','none'])) then
    raise exception 'เลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อ';
  end if;
  d := case when c.details->>'kind' = 'game_live' then c.details else '{}'::jsonb end;
  nles := jsonb_array_length(coalesce(d->'lessons', '[]'::jsonb));
  timed := (d->>'timed')::int;
  minl := coalesce((st.rules->>'min_lessons')::int, 2);
  mint := coalesce((st.rules->>'min_timed')::int, 8);
  if nles < minl and coalesce(timed, 0) < mint then
    raise exception 'เกมยังส่งผลไม่ถึงเกณฑ์: ผ่านบทเรียน % บท หรือผึ้งเร่งรีบ % ข้อ', minl, mint;
  end if;
  summary := 'จากเกม: บทเรียน ' || nles || ' บท'
    || case when timed is not null then ' · ผึ้งเร่งรีบ ' || timed || ' ข้อ' else '' end
    || case p_unsure when 'addsub' then ' · ไม่มั่นใจ: บวก/ลบ' when 'muldiv' then ' · ไม่มั่นใจ: คูณ/หาร'
                     when 'twostep' then ' · ไม่มั่นใจ: สองขั้นตอน' when 'bar' then ' · ไม่มั่นใจ: บาร์โมเดล'
                     else ' · มั่นใจทุกเรื่อง' end;
  update public.checkins
     set evidence = summary,
         score = timed,
         details = jsonb_build_object('kind', 'game', 'source', 'auto', 'lessons', coalesce(d->'lessons', '[]'::jsonb),
                     'timed', timed, 'unsure', p_unsure, 'events', coalesce(d->'events', '[]'::jsonb)),
         status = 'passed',
         completed_at = coalesce(completed_at, now())
   where id = c.id
  returning * into c;
  return json_build_object('status', c.status, 'score', c.score);
end;
$$;

revoke all on function public.student_game_link(bigint, bigint, text) from public;
revoke all on function public.game_report(uuid, text, text, boolean, int, int) from public;
revoke all on function public.student_submit_game_auto(bigint, bigint, text, text) from public;
grant execute on function public.student_game_link(bigint, bigint, text) to anon, authenticated;
grant execute on function public.game_report(uuid, text, text, boolean, int, int) to anon, authenticated;
grant execute on function public.student_submit_game_auto(bigint, bigint, text, text) to anon, authenticated;


-- ===== (เหมือนไฟล์ supabase/migrate_group_hive.sql) =====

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


-- ===== (เหมือนไฟล์ supabase/migrate_station1.sql) =====

-- Station 1 (ชั่ง (มันส์) เถอะ · PhET): หลักฐานแบบตรวจได้ แทนข้อความอิสระ
-- นักเรียนส่ง: สมการจากตาชั่ง + ค่า x (ตรวจด้วยการแทนค่า), สิ่งที่ทำกับตาชั่งทั้งสองข้าง, เรื่องที่ยังไม่มั่นใจ
-- ต้องรัน migrate_game_station.sql มาก่อน (ใช้ public._eq_check)
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม · หน้าเว็บเดิมยังใช้ได้ระหว่างรอรัน (Station 1 ยังเป็นแบบข้อความจนกว่าจะรันไฟล์นี้)

alter table public.stations drop constraint if exists stations_evidence_kind_check;
alter table public.stations add constraint stations_evidence_kind_check
  check (evidence_kind in ('text', 'score', 'exit_ticket', 'game', 'balance', 'balance_check'));

update public.stations
   set evidence_kind = 'balance',
       evidence_prompt = 'จากตาชั่งใน PhET เขียนสมการที่ได้ หาค่า x ที่ทำให้ตาชั่งสมดุล และบอกว่าทำอะไรกับตาชั่งทั้งสองข้าง'
 where id = 1 and evidence_kind <> 'balance_check'; -- ไม่ย้อนกลับถ้าเปลี่ยนเป็นเช็กความเข้าใจแล้ว

create or replace function public.student_submit_balance(
  p_checkin_id bigint, p_student_id bigint, p_code text,
  p_equation text, p_x text, p_steps text, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare c public.checkins; k text; chk text; summary text;
begin
  c := public._verify_checkin(p_checkin_id, p_student_id, p_code);
  select evidence_kind into k from public.stations where id = c.station_id;
  if k <> 'balance' then
    raise exception 'สถานีนี้ไม่ได้ใช้แบบฟอร์มตาชั่ง รีเฟรชหน้าแล้วลองใหม่';
  end if;
  if p_unsure is null or not (p_unsure = any(array['write','same','order','check','none'])) then
    raise exception 'เลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อ';
  end if;
  if length(trim(coalesce(p_steps, ''))) < 4 then
    raise exception 'เขียนสั้น ๆ ว่าทำอะไรกับตาชั่งทั้งสองข้าง';
  end if;
  chk := public._eq_check(p_equation, p_x);
  if chk = 'trivial' then raise exception 'ใส่สมการจากตาชั่ง เช่น 3x + 4 = 19 ไม่ใช่แค่ x = คำตอบ'; end if;
  if chk = 'badx' then raise exception 'ค่า x ต้องเป็นตัวเลข เช่น 5, -3 หรือ 2.5'; end if;
  if chk = 'invalid' then raise exception 'อ่านสมการไม่ได้ ลองเขียนแบบ 3x + 4 = 19'; end if;
  if chk <> 'ok' then raise exception 'แทนค่า x แล้วตาชั่งยังไม่สมดุล ลองตรวจอีกครั้ง'; end if;
  summary := left(trim(p_equation), 60) || ' ได้ x = ' || left(trim(p_x), 20)
    || ' · ' || left(trim(p_steps), 200)
    || case p_unsure when 'write' then ' · ไม่มั่นใจ: เขียนสมการจากตาชั่ง' when 'same' then ' · ไม่มั่นใจ: ทำเหมือนกันทั้งสองข้าง'
                     when 'order' then ' · ไม่มั่นใจ: ลำดับขั้นตอน' when 'check' then ' · ไม่มั่นใจ: แทนค่าตรวจคำตอบ'
                     else ' · มั่นใจทุกเรื่อง' end;
  update public.checkins
     set evidence = summary,
         details = jsonb_build_object('kind', 'balance', 'equation', left(trim(p_equation), 80), 'x', left(trim(p_x), 20),
                     'steps', left(trim(p_steps), 300), 'unsure', p_unsure),
         status = 'passed',
         completed_at = coalesce(completed_at, now())
   where id = c.id
  returning * into c;
  return json_build_object('status', c.status);
end;
$$;

-- กันส่งข้อความอิสระเข้าสถานีตาชั่ง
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
  if k = 'balance' then
    raise exception 'สถานีนี้ต้องส่งสมการจากตาชั่ง รีเฟรชหน้าแล้วลองใหม่';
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

revoke all on function public.student_submit_balance(bigint, bigint, text, text, text, text, text) from public;
grant execute on function public.student_submit_balance(bigint, bigint, text, text, text, text, text) to anon, authenticated;


-- ===== หลายห้องเรียน (เหมือนไฟล์ supabase/migrate_classrooms.sql) =====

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


-- ######## migrate_game_submit.sql ########

-- =====================================================================
-- Station 2: ส่งผ่านสถานีจากในเกม Bee Math ได้เลย (ไม่ต้องกลับมาที่หน้าสถานี)
-- รันใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้ ไม่เสียข้อมูล) · ต้องรัน migrate_game_link.sql มาก่อน
--
-- เกมถือ token ของการเช็คอินอยู่แล้ว (ได้จากปุ่มเปิดเกมในหน้าสถานี) เมื่อครบภารกิจ
-- เกมถาม "ยังไม่มั่นใจเรื่องไหน" แล้วเรียก game_submit(token, unsure)
-- เซิร์ฟเวอร์ตรวจเกณฑ์จากผลที่เกมส่งมาเท่านั้น ด้วยฟังก์ชันเดียวกับปุ่มส่งในหน้าสถานี (_game_finish)
-- =====================================================================

-- ตรวจเกณฑ์แล้วบันทึกผ่าน (ใช้ร่วมกันทั้งหน้าสถานีและเกม) · เรียกตรงจากภายนอกไม่ได้
create or replace function public._game_finish(c public.checkins, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare
  st public.stations; d jsonb; nles int; timed int; minl int; mint int; summary text;
begin
  select * into st from public.stations where id = c.station_id;
  if st.evidence_kind <> 'game' then
    raise exception 'สถานีนี้ไม่ได้ใช้เกม';
  end if;
  if c.status = 'passed' then
    return json_build_object('status', c.status, 'score', c.score);
  end if;
  if p_unsure is null or not (p_unsure = any(array['addsub','muldiv','twostep','bar','none'])) then
    raise exception 'เลือกเรื่องที่ยังไม่มั่นใจ 1 ข้อ';
  end if;
  d := case when c.details->>'kind' = 'game_live' then c.details else '{}'::jsonb end;
  nles := jsonb_array_length(coalesce(d->'lessons', '[]'::jsonb));
  timed := (d->>'timed')::int;
  minl := coalesce((st.rules->>'min_lessons')::int, 2);
  mint := coalesce((st.rules->>'min_timed')::int, 8);
  if nles < minl and coalesce(timed, 0) < mint then
    raise exception 'เกมยังส่งผลไม่ถึงเกณฑ์: ผ่านบทเรียน % บท หรือผึ้งเร่งรีบ % ข้อ', minl, mint;
  end if;
  summary := 'จากเกม: บทเรียน ' || nles || ' บท'
    || case when timed is not null then ' · ผึ้งเร่งรีบ ' || timed || ' ข้อ' else '' end
    || case p_unsure when 'addsub' then ' · ไม่มั่นใจ: บวก/ลบ' when 'muldiv' then ' · ไม่มั่นใจ: คูณ/หาร'
                     when 'twostep' then ' · ไม่มั่นใจ: สองขั้นตอน' when 'bar' then ' · ไม่มั่นใจ: บาร์โมเดล'
                     else ' · มั่นใจทุกเรื่อง' end;
  update public.checkins
     set evidence = summary,
         score = timed,
         details = jsonb_build_object('kind', 'game', 'source', 'auto', 'lessons', coalesce(d->'lessons', '[]'::jsonb),
                     'timed', timed, 'unsure', p_unsure, 'events', coalesce(d->'events', '[]'::jsonb)),
         status = 'passed',
         completed_at = coalesce(completed_at, now())
   where id = c.id
  returning * into c;
  return json_build_object('status', c.status, 'score', c.score);
end;
$$;

-- หน้าสถานี: ปุ่ม "ส่งและผ่านสถานี" (เหมือนเดิม แต่ใช้ _game_finish)
create or replace function public.student_submit_game_auto(
  p_checkin_id bigint, p_student_id bigint, p_code text, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
begin
  return public._game_finish(public._verify_checkin(p_checkin_id, p_student_id, p_code), p_unsure);
end;
$$;

-- เกม: ส่งผ่านสถานีด้วย token · ตอบเป็น json เสมอ (เกมอ่าน reason ได้โดยไม่ต้องแปลข้อผิดพลาด)
--   ok=true                                  ผ่านแล้ว (reason already_passed ถ้าผ่านไปก่อนหน้านี้)
--   ok=false reason unknown_token/session_closed  เลิกเชื่อม
--   ok=false reason rejected + message       ยังไม่ถึงเกณฑ์ หรือยังไม่ได้เลือกเรื่องที่ไม่มั่นใจ
create or replace function public.game_submit(p_token uuid, p_unsure text)
returns json language plpgsql security definer set search_path = public as $$
declare c public.checkins; r json;
begin
  if p_token is null then
    return json_build_object('ok', false, 'reason', 'unknown_token');
  end if;
  select * into c from public.checkins where game_token = p_token for update;
  if not found then
    return json_build_object('ok', false, 'reason', 'unknown_token');
  end if;
  if not exists (select 1 from public.class_sessions where id = c.session_id and status = 'running') then
    return json_build_object('ok', false, 'reason', 'session_closed');
  end if;
  if c.status = 'passed' then
    return json_build_object('ok', true, 'reason', 'already_passed');
  end if;
  begin
    r := public._game_finish(c, p_unsure);
  exception when raise_exception then
    return json_build_object('ok', false, 'reason', 'rejected', 'message', sqlerrm);
  end;
  return json_build_object('ok', true, 'status', r->>'status');
end;
$$;

revoke all on function public._game_finish(public.checkins, text) from public, anon, authenticated;
revoke all on function public.student_submit_game_auto(bigint, bigint, text, text) from public;
revoke all on function public.game_submit(uuid, text) from public;
grant execute on function public.student_submit_game_auto(bigint, bigint, text, text) to anon, authenticated;
grant execute on function public.game_submit(uuid, text) to anon, authenticated;


-- ===== Station 3 นิทานบาร์โมเดล + คลังข้อสอบ (เหมือนไฟล์ supabase/migrate_exit_story.sql) =====
-- =====================================================================
-- Station 3 (สมการนี้มีรัก): อ่านนิทาน "ผจญภัยไขปริศนาบาร์โมเดล" แล้วทำ Exit Ticket จากคลังข้อสอบ
-- รันใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้ ไม่เสียข้อมูล) · ต้องรัน migrate_classrooms.sql มาก่อน
--
-- ข้อ 1 อ่านแท่งแล้วเขียนสมการ · ข้อ 2 ต่อกันหรือเทียบกัน · ข้อ 3 หาจำนวนเดิม
-- ข้อ 4ก เขียนสมการจากเรื่อง · ข้อ 4ข แก้สมการ · ข้อ 5 ขั้นที่ยังไม่มั่นใจ (สี่ขั้นตอนของคุณปู่ ไม่คิดคะแนน)
-- แต่ละข้อมี 12 แบบ นักเรียนแต่ละคนได้แบบที่สุ่มจากรหัสคาบกับรหัสนักเรียน (ข้อ 4ก กับ 4ข เป็นเรื่องเดียวกัน)
-- ชุดของแต่ละคนคงเดิมตลอดคาบ ส่งใหม่ก็ยังเป็นชุดเดิม · คาบใหม่ได้ชุดใหม่
-- ปิดแบบที่ไม่อยากใช้ได้ที่ Table Editor > exit_ticket_questions > active = false (ปิดทั้งแถว 4ก และ 4ข ของแบบเดียวกัน)
-- แก้โจทย์ทั้งคลังได้ที่ scripts/exit-bank.mjs แล้วรัน node scripts/exit-bank.mjs --write
-- =====================================================================

alter table public.exit_ticket_questions add column if not exists slot    int;  -- ข้อที่ (1–4) ของคลังข้อสอบ
alter table public.exit_ticket_questions add column if not exists variant int;  -- แบบที่ของข้อนั้น

-- ข้อความของสถานี (เปลี่ยนเฉพาะที่ยังเป็นข้อความเดิมของระบบ ถ้าครูแก้เองไว้แล้วจะไม่ทับ)
update public.stations set subtitle = 'อ่านนิทานบาร์โมเดล · Exit Ticket'
 where id = 3 and (subtitle is null or subtitle like '%Bee Book%');
update public.stations set evidence_prompt = 'อ่านนิทาน ผจญภัยไขปริศนาบาร์โมเดล แล้วทำ Exit Ticket'
 where id = 3 and (evidence_prompt is null or evidence_prompt like '%Bee Book%');

-- >>> คลังข้อสอบ (สร้างจาก scripts/exit-bank.mjs ห้ามแก้ตรงนี้)
do $$
begin
  if not exists (select 1 from public.exit_ticket_questions where slot is not null) then
    update public.exit_ticket_questions set active = false;
    insert into public.exit_ticket_questions
      (slot, variant, position, label, kind, question, choices, correct_index, answer, unit, figure, hint, solution) values
  (1, 1, 1, '1', 'choice', 'คลังส่งน้ำผึ้งไปงานเทศกาล 12 ขวด เหลือ 26 ขวด ให้ x แทนจำนวนขวดเดิม แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["x − 12 = 26","x + 12 = 26","x = 26 − 12","12 − x = 26"]'::jsonb, 0, null, null, '{"rows":[[{"t":"เดิม x","w":38,"x":true}],[{"t":"เหลือ 26","w":26},{"t":"ส่งไป 12","w":12}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"ส่วนที่เหลือต่อกับส่วนที่ส่งไปได้จำนวนเดิม จึงเขียนได้ว่า x − 12 = 26 แก้สมการ: x = 26 + 12 = 38 ตรวจ: 38 − 12 = 26 ✓","figure":{"rows":[[{"t":"เดิม x","w":38,"x":true}],[{"t":"เหลือ 26","w":26},{"t":"ส่งไป 12","w":12}]]}}'::jsonb),
  (1, 2, 1, '1', 'choice', 'ฮันนี่ตัดริบบิ้นไปผูกโบ 9 ซม. เหลือ 35 ซม. ให้ x แทนความยาวเดิมของริบบิ้น (ซม.) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["x + 9 = 35","9 − x = 35","x − 9 = 35","x = 35 − 9"]'::jsonb, 2, null, null, '{"rows":[[{"t":"เดิม x","w":44,"x":true}],[{"t":"เหลือ 35","w":35},{"t":"ตัดไป 9","w":9}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"ส่วนที่เหลือต่อกับส่วนที่ตัดไปได้ความยาวเดิม จึงเขียนได้ว่า x − 9 = 35 แก้สมการ: x = 35 + 9 = 44 ตรวจ: 44 − 9 = 35 ✓","figure":{"rows":[[{"t":"เดิม x","w":44,"x":true}],[{"t":"เหลือ 35","w":35},{"t":"ตัดไป 9","w":9}]]}}'::jsonb),
  (1, 3, 1, '1', 'choice', 'คุกกี้ 3 ตะกร้า ตะกร้าละเท่ากัน กับคุกกี้บนถาดอีก 7 ชิ้น รวม 31 ชิ้น ให้ x แทนจำนวนคุกกี้ในตะกร้าหนึ่งใบ แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["3x = 31 + 7","3x + 7 = 31","x + 7 = 31","7x + 3 = 31"]'::jsonb, 1, null, null, '{"rows":[[{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"7","w":7}],[{"t":"รวม 31","w":31}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่ง x สามส่วนต่อกับ 7 ยาวเท่ากับ 31 จึงเขียนได้ว่า 3x + 7 = 31 แก้สมการ: 3x = 31 − 7 = 24 → x = 24 ÷ 3 = 8 ตรวจ: 3 × 8 + 7 = 31 ✓","figure":{"rows":[[{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"7","w":7}],[{"t":"รวม 31","w":31}]]}}'::jsonb),
  (1, 4, 1, '1', 'choice', 'เทียน 2 กล่อง กล่องละเท่ากัน กับเทียนนอกกล่องอีก 5 แท่ง รวม 29 แท่ง ให้ x แทนจำนวนเทียนในกล่องหนึ่ง แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["2x − 5 = 29","x + 5 = 29","5x + 2 = 29","2x + 5 = 29"]'::jsonb, 3, null, null, '{"rows":[[{"t":"x","w":12,"x":true},{"t":"x","w":12,"x":true},{"t":"5","w":5}],[{"t":"รวม 29","w":29}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่ง x สองส่วนต่อกับ 5 ยาวเท่ากับ 29 จึงเขียนได้ว่า 2x + 5 = 29 แก้สมการ: 2x = 29 − 5 = 24 → x = 24 ÷ 2 = 12 ตรวจ: 2 × 12 + 5 = 29 ✓","figure":{"rows":[[{"t":"x","w":12,"x":true},{"t":"x","w":12,"x":true},{"t":"5","w":5}],[{"t":"รวม 29","w":29}]]}}'::jsonb),
  (1, 5, 1, '1', 'choice', 'เกสร 4 ถุง ถุงละเท่ากัน กับเกสรในถ้วยอีก 6 กรัม รวม 34 กรัม ให้ x แทนน้ำหนักเกสรต่อถุง (กรัม) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["4x + 6 = 34","4x = 34 + 6","6x + 4 = 34","x + 6 = 34"]'::jsonb, 0, null, null, '{"rows":[[{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"6","w":6}],[{"t":"รวม 34","w":34}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่ง x สี่ส่วนต่อกับ 6 ยาวเท่ากับ 34 จึงเขียนได้ว่า 4x + 6 = 34 แก้สมการ: 4x = 34 − 6 = 28 → x = 28 ÷ 4 = 7 ตรวจ: 4 × 7 + 6 = 34 ✓","figure":{"rows":[[{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"x","w":7,"x":true},{"t":"6","w":6}],[{"t":"รวม 34","w":34}]]}}'::jsonb),
  (1, 6, 1, '1', 'choice', 'เกสร 3 ถุงหนักเท่ากัน แม่ครัวตักออกไป 5 กรัม รวมกันเหลือ 31 กรัม ให้ y แทนน้ำหนักเกสรเดิมต่อถุง (กรัม) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["3y + 5 = 31","y − 5 = 31","3y − 5 = 31","3y = 31 − 5"]'::jsonb, 2, null, null, '{"rows":[[{"t":"y","w":12,"x":true},{"t":"y","w":12,"x":true},{"t":"y","w":12,"x":true}],[{"t":"เหลือ 31","w":31},{"t":"ตักไป 5","w":5}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่ง y สามส่วน ถ้าตักออก 5 จะเหลือ 31 จึงเขียนได้ว่า 3y − 5 = 31 แก้สมการ: 3y = 31 + 5 = 36 → y = 36 ÷ 3 = 12 ตรวจ: 3 × 12 − 5 = 31 ✓","figure":{"rows":[[{"t":"y","w":12,"x":true},{"t":"y","w":12,"x":true},{"t":"y","w":12,"x":true}],[{"t":"เหลือ 31","w":31},{"t":"ตักไป 5","w":5}]]}}'::jsonb),
  (1, 7, 1, '1', 'choice', 'น้ำหวาน 2 ถ้วยเท่ากัน บีบีจิบไป 8 มิลลิลิตร รวมกันเหลือ 40 มิลลิลิตร ให้ y แทนปริมาณน้ำหวานเดิมต่อถ้วย (มิลลิลิตร) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["2y + 8 = 40","2y − 8 = 40","2y = 40 − 8","y − 8 = 40"]'::jsonb, 1, null, null, '{"rows":[[{"t":"y","w":24,"x":true},{"t":"y","w":24,"x":true}],[{"t":"เหลือ 40","w":40},{"t":"จิบไป 8","w":8}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่ง y สองส่วน ถ้าจิบออก 8 จะเหลือ 40 จึงเขียนได้ว่า 2y − 8 = 40 แก้สมการ: 2y = 40 + 8 = 48 → y = 48 ÷ 2 = 24 ตรวจ: 2 × 24 − 8 = 40 ✓","figure":{"rows":[[{"t":"y","w":24,"x":true},{"t":"y","w":24,"x":true}],[{"t":"เหลือ 40","w":40},{"t":"จิบไป 8","w":8}]]}}'::jsonb),
  (1, 8, 1, '1', 'choice', 'บีบีมีเงิน 25 บาท ป้าให้เพิ่มอีกจำนวนหนึ่ง ซื้อขนมไป 20 บาท เหลือ 45 บาท ให้ x แทนเงินที่ป้าให้เพิ่ม (บาท) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["25 + x + 20 = 45","25 − x − 20 = 45","x − 20 = 45","25 + x − 20 = 45"]'::jsonb, 3, null, null, '{"rows":[[{"t":"เดิม 25","w":25},{"t":"ป้าให้ x","w":40,"x":true}],[{"t":"เหลือ 45","w":45},{"t":"จ่าย 20","w":20}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"ทั้งสองแท่งคือเงินก่อนซื้อขนม จึงเขียนได้ว่า 25 + x − 20 = 45 แก้สมการ: x + 5 = 45 → x = 45 − 5 = 40 ตรวจ: 25 + 40 − 20 = 45 ✓","figure":{"rows":[[{"t":"เดิม 25","w":25},{"t":"ป้าให้ x","w":40,"x":true}],[{"t":"เหลือ 45","w":45},{"t":"จ่าย 20","w":20}]]}}'::jsonb),
  (1, 9, 1, '1', 'choice', 'ฮันนี่มีดอกไม้ 14 ดอก เก็บเพิ่มอีกจำนวนหนึ่ง ใช้ประดับเวทีไป 9 ดอก เหลือ 30 ดอก ให้ x แทนจำนวนดอกไม้ที่เก็บเพิ่ม แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["14 + x − 9 = 30","14 + x + 9 = 30","x − 9 = 30","14 − x − 9 = 30"]'::jsonb, 0, null, null, '{"rows":[[{"t":"เดิม 14","w":14},{"t":"เก็บเพิ่ม x","w":25,"x":true}],[{"t":"เหลือ 30","w":30},{"t":"ใช้ไป 9","w":9}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"ทั้งสองแท่งคือดอกไม้ก่อนนำไปประดับ จึงเขียนได้ว่า 14 + x − 9 = 30 แก้สมการ: x + 5 = 30 → x = 30 − 5 = 25 ตรวจ: 14 + 25 − 9 = 30 ✓","figure":{"rows":[[{"t":"เดิม 14","w":14},{"t":"เก็บเพิ่ม x","w":25,"x":true}],[{"t":"เหลือ 30","w":30},{"t":"ใช้ไป 9","w":9}]]}}'::jsonb),
  (1, 10, 1, '1', 'choice', 'บีบีมีลูกอม x เม็ด เพื่อนให้เพิ่มอีก 2 เท่าของที่มี บีบีกินไป 6 เม็ด เหลือ 30 เม็ด ให้ x แทนจำนวนลูกอมเดิม แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["x + 2 − 6 = 30","x + 2x + 6 = 30","x + 2x − 6 = 30","2x − 6 = 30"]'::jsonb, 2, null, null, '{"rows":[[{"t":"เดิม x","w":12,"x":true},{"t":"x","w":12,"x":true},{"t":"x","w":12,"x":true}],[{"t":"เหลือ 30","w":30},{"t":"กิน 6","w":6}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"ของเดิม 1 ส่วนกับที่ได้เพิ่ม 2 ส่วน รวม 3 ส่วน จึงเขียนได้ว่า x + 2x − 6 = 30 แก้สมการ: 3x − 6 = 30 → 3x = 30 + 6 = 36 → x = 36 ÷ 3 = 12 ตรวจ: 12 + 2 × 12 − 6 = 30 ✓","figure":{"rows":[[{"t":"เดิม x","w":12,"x":true},{"t":"x","w":12,"x":true},{"t":"x","w":12,"x":true}],[{"t":"เหลือ 30","w":30},{"t":"กิน 6","w":6}]]}}'::jsonb),
  (1, 11, 1, '1', 'choice', 'ฮันนี่มีเงิน x บาท แม่ให้เพิ่มอีก 3 เท่าของที่มี ซื้อสมุดไป 40 บาท เหลือ 80 บาท ให้ x แทนเงินเดิมของฮันนี่ (บาท) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["x + 3 − 40 = 80","x + 3x − 40 = 80","3x − 40 = 80","x + 3x + 40 = 80"]'::jsonb, 1, null, null, '{"rows":[[{"t":"เดิม x","w":30,"x":true},{"t":"x","w":30,"x":true},{"t":"x","w":30,"x":true},{"t":"x","w":30,"x":true}],[{"t":"เหลือ 80","w":80},{"t":"จ่าย 40","w":40}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"เงินเดิม 1 ส่วนกับเงินจากแม่ 3 ส่วน รวม 4 ส่วน จึงเขียนได้ว่า x + 3x − 40 = 80 แก้สมการ: 4x − 40 = 80 → 4x = 80 + 40 = 120 → x = 120 ÷ 4 = 30 ตรวจ: 30 + 3 × 30 − 40 = 80 ✓","figure":{"rows":[[{"t":"เดิม x","w":30,"x":true},{"t":"x","w":30,"x":true},{"t":"x","w":30,"x":true},{"t":"x","w":30,"x":true}],[{"t":"เหลือ 80","w":80},{"t":"จ่าย 40","w":40}]]}}'::jsonb),
  (1, 12, 1, '1', 'choice', 'บีบีเก็บน้ำหวานได้น้อยกว่าฮันนี่ 13 มิลลิลิตร ฮันนี่เก็บได้ 61 มิลลิลิตร ให้ x แทนน้ำหวานที่บีบีเก็บได้ (มิลลิลิตร) แท่งบนกับแท่งล่างยาวเท่ากัน เขียนเป็นสมการได้ข้อใด', '["x − 13 = 61","13 − x = 61","x = 61 + 13","x + 13 = 61"]'::jsonb, 3, null, null, '{"rows":[[{"t":"บีบี x","w":48,"x":true},{"t":"13","w":13}],[{"t":"ฮันนี่ 61","w":61}]]}'::jsonb, 'นิทานหน้า 23–28 (สมุดของฮันนี่: จากแท่งสู่สมการ)', '{"text":"แท่งของบีบีต่ออีก 13 จะยาวเท่าของฮันนี่ จึงเขียนได้ว่า x + 13 = 61 แก้สมการ: x = 61 − 13 = 48 ตรวจ: 48 + 13 = 61 ✓","figure":{"rows":[[{"t":"บีบี x","w":48,"x":true},{"t":"13","w":13}],[{"t":"ฮันนี่ 61","w":61}]]}}'::jsonb),
  (2, 1, 2, '2', 'number', 'ทีมผึ้งงานเก็บน้ำหวานได้ 86 มิลลิลิตร ทีมผึ้งน้อยเก็บได้ 59 มิลลิลิตร ทีมผึ้งงานเก็บได้มากกว่ากี่มิลลิลิตร', null, null, 27, 'มิลลิลิตร', '{"rows":[[{"t":"ผึ้งน้อย 59","w":59}],[{"t":"ผึ้งงาน 59","w":59},{"t":"?","w":27,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"เริ่มสองแท่งตรงกัน ส่วนที่ยื่นออกมาคือผลต่าง จึงได้ 86 − 59 = 27 มิลลิลิตร","figure":{"rows":[[{"t":"ผึ้งน้อย 59","w":59}],[{"t":"ผึ้งงาน 59","w":59},{"t":"?","w":27,"x":true}]]}}'::jsonb),
  (2, 2, 2, '2', 'number', 'ฮันนี่มีสติกเกอร์ 42 แผ่น บีบีมี 67 แผ่น บีบีมีมากกว่าฮันนี่กี่แผ่น', null, null, 25, 'แผ่น', '{"rows":[[{"t":"ฮันนี่ 42","w":42}],[{"t":"บีบี 42","w":42},{"t":"?","w":25,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"เริ่มสองแท่งตรงกัน ส่วนที่ยื่นออกมาคือผลต่าง จึงได้ 67 − 42 = 25 แผ่น","figure":{"rows":[[{"t":"ฮันนี่ 42","w":42}],[{"t":"บีบี 42","w":42},{"t":"?","w":25,"x":true}]]}}'::jsonb),
  (2, 3, 2, '2', 'number', 'แม่ครัวอบคุกกี้ตอนเช้า 75 ชิ้น ตอนบ่าย 39 ชิ้น ตอนเช้าอบมากกว่าตอนบ่ายกี่ชิ้น', null, null, 36, 'ชิ้น', '{"rows":[[{"t":"บ่าย 39","w":39}],[{"t":"เช้า 39","w":39},{"t":"?","w":36,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"เริ่มสองแท่งตรงกัน ส่วนที่ยื่นออกมาคือผลต่าง จึงได้ 75 − 39 = 36 ชิ้น","figure":{"rows":[[{"t":"บ่าย 39","w":39}],[{"t":"เช้า 39","w":39},{"t":"?","w":36,"x":true}]]}}'::jsonb),
  (2, 4, 2, '2', 'number', 'ริบบิ้นสีฟ้ายาว 93 ซม. ริบบิ้นสีชมพูยาว 58 ซม. ริบบิ้นสีฟ้ายาวกว่ากี่เซนติเมตร', null, null, 35, 'ซม.', '{"rows":[[{"t":"ชมพู 58","w":58}],[{"t":"ฟ้า 58","w":58},{"t":"?","w":35,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"เริ่มสองแท่งตรงกัน ส่วนที่ยื่นออกมาคือผลต่าง จึงได้ 93 − 58 = 35 ซม.","figure":{"rows":[[{"t":"ชมพู 58","w":58}],[{"t":"ฟ้า 58","w":58},{"t":"?","w":35,"x":true}]]}}'::jsonb),
  (2, 5, 2, '2', 'number', 'ปราสาทแขวนโคมไฟ 54 ดวง มากกว่าในสวน 17 ดวง ในสวนแขวนโคมไฟกี่ดวง', null, null, 37, 'ดวง', '{"rows":[[{"t":"ปราสาท 54","w":54}],[{"t":"สวน ?","w":37,"x":true},{"t":"17","w":17,"ghost":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"แท่งของสวนสั้นกว่าแท่งของปราสาทอยู่ 17 จึงได้ 54 − 17 = 37 ดวง","figure":{"rows":[[{"t":"ปราสาท 54","w":54}],[{"t":"สวน ?","w":37,"x":true},{"t":"17","w":17,"ghost":true}]]}}'::jsonb),
  (2, 6, 2, '2', 'number', 'ฮันนี่อ่านนิทานได้ 62 หน้า มากกว่าบีบี 19 หน้า บีบีอ่านได้กี่หน้า', null, null, 43, 'หน้า', '{"rows":[[{"t":"ฮันนี่ 62","w":62}],[{"t":"บีบี ?","w":43,"x":true},{"t":"19","w":19,"ghost":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"แท่งของบีบีสั้นกว่าแท่งของฮันนี่อยู่ 19 จึงได้ 62 − 19 = 43 หน้า","figure":{"rows":[[{"t":"ฮันนี่ 62","w":62}],[{"t":"บีบี ?","w":43,"x":true},{"t":"19","w":19,"ghost":true}]]}}'::jsonb),
  (2, 7, 2, '2', 'number', 'บีบีมีเงินน้อยกว่าฮันนี่ 28 บาท ฮันนี่มีเงิน 75 บาท บีบีมีเงินกี่บาท', null, null, 47, 'บาท', '{"rows":[[{"t":"ฮันนี่ 75","w":75}],[{"t":"บีบี ?","w":47,"x":true},{"t":"28","w":28,"ghost":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"แท่งของบีบีสั้นกว่าแท่งของฮันนี่อยู่ 28 จึงได้ 75 − 28 = 47 บาท","figure":{"rows":[[{"t":"ฮันนี่ 75","w":75}],[{"t":"บีบี ?","w":47,"x":true},{"t":"28","w":28,"ghost":true}]]}}'::jsonb),
  (2, 8, 2, '2', 'number', 'ทีมฟ้าเก็บดอกไม้ได้ 38 ดอก ทีมส้มเก็บได้มากกว่าทีมฟ้า 24 ดอก ทีมส้มเก็บได้กี่ดอก', null, null, 62, 'ดอก', '{"rows":[[{"t":"ส้ม ?","w":62,"x":true}],[{"t":"ฟ้า 38","w":38},{"t":"24","w":24}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"แท่งของทีมส้มคือแท่งของทีมฟ้าต่ออีก 24 จึงได้ 38 + 24 = 62 ดอก","figure":{"rows":[[{"t":"ส้ม ?","w":62,"x":true}],[{"t":"ฟ้า 38","w":38},{"t":"24","w":24}]]}}'::jsonb),
  (2, 9, 2, '2', 'number', 'คลังมีน้ำผึ้งดอกส้ม 17 ขวด กับน้ำผึ้งดอกลำไยอีกจำนวนหนึ่ง รวม 52 ขวด มีน้ำผึ้งดอกลำไยกี่ขวด', null, null, 35, 'ขวด', '{"rows":[[{"t":"รวม 52","w":52}],[{"t":"ดอกส้ม 17","w":17},{"t":"?","w":35,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"นำสองส่วนมาต่อกันได้ยอดรวม ส่วนที่หายไปคือยอดรวมลบส่วนที่รู้ จึงได้ 52 − 17 = 35 ขวด","figure":{"rows":[[{"t":"รวม 52","w":52}],[{"t":"ดอกส้ม 17","w":17},{"t":"?","w":35,"x":true}]]}}'::jsonb),
  (2, 10, 2, '2', 'number', 'ร้านขนมมีคุกกี้กับเค้กรวม 64 ชิ้น เป็นคุกกี้ 26 ชิ้น มีเค้กกี่ชิ้น', null, null, 38, 'ชิ้น', '{"rows":[[{"t":"รวม 64","w":64}],[{"t":"คุกกี้ 26","w":26},{"t":"?","w":38,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"นำสองส่วนมาต่อกันได้ยอดรวม ส่วนที่หายไปคือยอดรวมลบส่วนที่รู้ จึงได้ 64 − 26 = 38 ชิ้น","figure":{"rows":[[{"t":"รวม 64","w":64}],[{"t":"คุกกี้ 26","w":26},{"t":"?","w":38,"x":true}]]}}'::jsonb),
  (2, 11, 2, '2', 'number', 'ริบบิ้นยาว 80 ซม. ตัดเป็น 2 ท่อน ท่อนแรกยาว 46 ซม. ท่อนที่สองยาวกี่เซนติเมตร', null, null, 34, 'ซม.', '{"rows":[[{"t":"ยาว 80","w":80}],[{"t":"ท่อนแรก 46","w":46},{"t":"?","w":34,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"สองท่อนต่อกันได้ความยาวเดิม จึงได้ 80 − 46 = 34 ซม.","figure":{"rows":[[{"t":"ยาว 80","w":80}],[{"t":"ท่อนแรก 46","w":46},{"t":"?","w":34,"x":true}]]}}'::jsonb),
  (2, 12, 2, '2', 'number', 'งานเทศกาลมีแขกรอบเช้ากับรอบบ่ายรวม 91 คน รอบเช้ามา 47 คน รอบบ่ายมากี่คน', null, null, 44, 'คน', '{"rows":[[{"t":"รวม 91","w":91}],[{"t":"เช้า 47","w":47},{"t":"?","w":44,"x":true}]]}'::jsonb, 'นิทานหน้า 22 (ต่อกันหรือเทียบกันดี?)', '{"text":"นำสองส่วนมาต่อกันได้ยอดรวม ส่วนที่หายไปคือยอดรวมลบส่วนที่รู้ จึงได้ 91 − 47 = 44 คน","figure":{"rows":[[{"t":"รวม 91","w":91}],[{"t":"เช้า 47","w":47},{"t":"?","w":44,"x":true}]]}}'::jsonb),
  (3, 1, 3, '3', 'number', 'แม่ครัวใช้แป้งทำขนมไป 27 ถ้วย เหลือแป้ง 19 ถ้วย เดิมมีแป้งกี่ถ้วย', null, null, 46, 'ถ้วย', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 27 = 19 แก้สมการ: x = 19 + 27 = 46 ตรวจ: 46 − 27 = 19 ✓","figure":{"rows":[[{"t":"เดิม x","w":46,"x":true}],[{"t":"เหลือ 19","w":19},{"t":"ใช้ 27","w":27}]]}}'::jsonb),
  (3, 2, 3, '3', 'number', 'บีบีแจกสติกเกอร์ให้เพื่อน 16 แผ่น เหลือ 38 แผ่น เดิมบีบีมีสติกเกอร์กี่แผ่น', null, null, 54, 'แผ่น', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 16 = 38 แก้สมการ: x = 38 + 16 = 54 ตรวจ: 54 − 16 = 38 ✓","figure":{"rows":[[{"t":"เดิม x","w":54,"x":true}],[{"t":"เหลือ 38","w":38},{"t":"แจก 16","w":16}]]}}'::jsonb),
  (3, 3, 3, '3', 'number', 'ร้านค้าขายน้ำผึ้งไป 34 ขวด เหลือ 29 ขวด เดิมร้านมีน้ำผึ้งกี่ขวด', null, null, 63, 'ขวด', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 34 = 29 แก้สมการ: x = 29 + 34 = 63 ตรวจ: 63 − 34 = 29 ✓","figure":{"rows":[[{"t":"เดิม x","w":63,"x":true}],[{"t":"เหลือ 29","w":29},{"t":"ขาย 34","w":34}]]}}'::jsonb),
  (3, 4, 3, '3', 'number', 'ฮันนี่ใช้ด้ายเย็บธงไป 45 ซม. เหลือด้าย 55 ซม. เดิมด้ายยาวกี่เซนติเมตร', null, null, 100, 'ซม.', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 45 = 55 แก้สมการ: x = 55 + 45 = 100 ตรวจ: 100 − 45 = 55 ✓","figure":{"rows":[[{"t":"เดิม x","w":100,"x":true}],[{"t":"เหลือ 55","w":55},{"t":"ใช้ 45","w":45}]]}}'::jsonb),
  (3, 5, 3, '3', 'number', 'บีบีมีเงิน 30 บาท แม่ให้เพิ่มอีกจำนวนหนึ่ง บีบีซื้อสมุดไป 25 บาท เหลือ 45 บาท แม่ให้เงินเพิ่มกี่บาท', null, null, 40, 'บาท', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า 30 + x − 25 = 45 แก้สมการ: x + 5 = 45 → x = 45 − 5 = 40 ตรวจ: 30 + 40 − 25 = 45 ✓","figure":{"rows":[[{"t":"เดิม 30","w":30},{"t":"แม่ให้ x","w":40,"x":true}],[{"t":"เหลือ 45","w":45},{"t":"จ่าย 25","w":25}]]}}'::jsonb),
  (3, 6, 3, '3', 'number', 'ฮันนี่มีดอกไม้ 18 ดอก เก็บเพิ่มอีกจำนวนหนึ่ง นำไปประดับเวที 14 ดอก เหลือ 26 ดอก ฮันนี่เก็บเพิ่มกี่ดอก', null, null, 22, 'ดอก', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า 18 + x − 14 = 26 แก้สมการ: x + 4 = 26 → x = 26 − 4 = 22 ตรวจ: 18 + 22 − 14 = 26 ✓","figure":{"rows":[[{"t":"เดิม 18","w":18},{"t":"เก็บเพิ่ม x","w":22,"x":true}],[{"t":"เหลือ 26","w":26},{"t":"ใช้ 14","w":14}]]}}'::jsonb),
  (3, 7, 3, '3', 'number', 'คลังมีน้ำผึ้ง 40 ขวด ฟาร์มส่งมาเพิ่มอีกจำนวนหนึ่ง คลังส่งไปปราสาท 35 ขวด เหลือ 52 ขวด ฟาร์มส่งมาเพิ่มกี่ขวด', null, null, 47, 'ขวด', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า 40 + x − 35 = 52 แก้สมการ: x + 5 = 52 → x = 52 − 5 = 47 ตรวจ: 40 + 47 − 35 = 52 ✓","figure":{"rows":[[{"t":"เดิม 40","w":40},{"t":"รับเพิ่ม x","w":47,"x":true}],[{"t":"เหลือ 52","w":52},{"t":"ส่งไป 35","w":35}]]}}'::jsonb),
  (3, 8, 3, '3', 'number', 'คุณปู่มีเทียน 12 แท่ง ซื้อมาเพิ่มอีกจำนวนหนึ่ง จุดไป 9 แท่ง เหลือ 23 แท่ง คุณปู่ซื้อเทียนมาเพิ่มกี่แท่ง', null, null, 20, 'แท่ง', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า 12 + x − 9 = 23 แก้สมการ: x + 3 = 23 → x = 23 − 3 = 20 ตรวจ: 12 + 20 − 9 = 23 ✓","figure":{"rows":[[{"t":"เดิม 12","w":12},{"t":"ซื้อ x","w":20,"x":true}],[{"t":"เหลือ 23","w":23},{"t":"จุด 9","w":9}]]}}'::jsonb),
  (3, 9, 3, '3', 'number', 'ฮันนี่มีเงินอยู่จำนวนหนึ่ง พ่อให้เพิ่ม 20 บาท ฮันนี่ซื้อริบบิ้นไป 35 บาท เหลือ 50 บาท เดิมฮันนี่มีเงินกี่บาท', null, null, 65, 'บาท', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x + 20 − 35 = 50 แก้สมการ: x − 15 = 50 → x = 50 + 15 = 65 ตรวจ: 65 + 20 − 35 = 50 ✓","figure":{"rows":[[{"t":"เดิม x","w":65,"x":true},{"t":"พ่อให้ 20","w":20}],[{"t":"เหลือ 50","w":50},{"t":"จ่าย 35","w":35}]]}}'::jsonb),
  (3, 10, 3, '3', 'number', 'บีบีมีลูกอมอยู่จำนวนหนึ่ง เพื่อนให้อีก 8 เม็ด บีบีแบ่งให้น้อง 15 เม็ด เหลือ 21 เม็ด เดิมบีบีมีลูกอมกี่เม็ด', null, null, 28, 'เม็ด', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x + 8 − 15 = 21 แก้สมการ: x − 7 = 21 → x = 21 + 7 = 28 ตรวจ: 28 + 8 − 15 = 21 ✓","figure":{"rows":[[{"t":"เดิม x","w":28,"x":true},{"t":"ได้ 8","w":8}],[{"t":"เหลือ 21","w":21},{"t":"แบ่ง 15","w":15}]]}}'::jsonb),
  (3, 11, 3, '3', 'number', 'ร้านขนมขายคุกกี้ตอนเช้า 24 ชิ้น ตอนบ่าย 18 ชิ้น เหลือคุกกี้ 13 ชิ้น เดิมร้านมีคุกกี้กี่ชิ้น', null, null, 55, 'ชิ้น', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 24 − 18 = 13 แก้สมการ: x − 42 = 13 → x = 13 + 42 = 55 ตรวจ: 55 − 24 − 18 = 13 ✓","figure":{"rows":[[{"t":"เดิม x","w":55,"x":true}],[{"t":"เหลือ 13","w":13},{"t":"เช้า 24","w":24},{"t":"บ่าย 18","w":18}]]}}'::jsonb),
  (3, 12, 3, '3', 'number', 'คลังส่งน้ำผึ้งออกไป 26 ขวด แล้วได้รับคืนมา 9 ขวด ตอนนี้คลังมีน้ำผึ้ง 41 ขวด เดิมคลังมีน้ำผึ้งกี่ขวด', null, null, 58, 'ขวด', null, 'นิทานหน้า 24 และ 27 (ขวดน้ำผึ้งที่หายไป · ถุงเหรียญของบีบี)', '{"text":"ให้ x แทนจำนวนที่ถาม วาดแท่งแล้วเขียนได้ว่า x − 26 + 9 = 41 แก้สมการ: x − 17 = 41 → x = 41 + 17 = 58 ตรวจ: 58 − 26 + 9 = 41 ✓","figure":{"rows":[[{"t":"เดิม x","w":58,"x":true},{"t":"รับคืน 9","w":9}],[{"t":"ตอนนี้ 41","w":41},{"t":"ส่งไป 26","w":26}]]}}'::jsonb),
  (4, 1, 4, '4ก', 'choice', 'แม่ครัวใส่ขนมในกล่อง 4 กล่อง กล่องละเท่ากัน กับขนมบนถาดอีก 9 ชิ้น รวมเป็น 45 ชิ้น ให้ x แทนจำนวนขนมในกล่องหนึ่ง เขียนเป็นสมการได้ข้อใด', '["4x − 9 = 45","x + 9 = 45","4x + 9 = 45","9x + 4 = 45"]'::jsonb, 2, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 4x + 9 = 45","figure":{"rows":[[{"t":"x","w":9,"x":true},{"t":"x","w":9,"x":true},{"t":"x","w":9,"x":true},{"t":"x","w":9,"x":true},{"t":"9","w":9}],[{"t":"รวม 45","w":45}]]}}'::jsonb),
  (4, 1, 5, '4ข', 'number', 'จากข้อ 4ก แต่ละกล่องมีขนมกี่ชิ้น', null, null, 9, 'ชิ้น', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"4x = 45 − 9 = 36 → x = 36 ÷ 4 = 9 ตรวจ: 4 × 9 + 9 = 45 ✓","figure":null}'::jsonb),
  (4, 2, 4, '4ก', 'choice', 'ร้านแบ่งน้ำผึ้งใส่ 3 ลัง ลังละเท่ากัน และวางขายหน้าร้านอีก 8 ขวด รวมเป็น 38 ขวด ให้ x แทนจำนวนขวดในลังหนึ่ง เขียนเป็นสมการได้ข้อใด', '["3x + 8 = 38","3x − 8 = 38","8x + 3 = 38","x + 8 = 38"]'::jsonb, 0, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 3x + 8 = 38","figure":{"rows":[[{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true},{"t":"8","w":8}],[{"t":"รวม 38","w":38}]]}}'::jsonb),
  (4, 2, 5, '4ข', 'number', 'จากข้อ 4ก แต่ละลังมีน้ำผึ้งกี่ขวด', null, null, 10, 'ขวด', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"3x = 38 − 8 = 30 → x = 30 ÷ 3 = 10 ตรวจ: 3 × 10 + 8 = 38 ✓","figure":null}'::jsonb),
  (4, 3, 4, '4ก', 'choice', 'ฮันนี่ตัดริบบิ้นเป็น 5 เส้นยาวเท่ากัน เหลือเศษ 6 ซม. ริบบิ้นทั้งม้วนยาว 61 ซม. ให้ x แทนความยาวริบบิ้นหนึ่งเส้น (ซม.) เขียนเป็นสมการได้ข้อใด', '["5x − 6 = 61","x + 6 = 61","6x + 5 = 61","5x + 6 = 61"]'::jsonb, 3, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 5x + 6 = 61","figure":{"rows":[[{"t":"x","w":11,"x":true},{"t":"x","w":11,"x":true},{"t":"x","w":11,"x":true},{"t":"x","w":11,"x":true},{"t":"x","w":11,"x":true},{"t":"6","w":6}],[{"t":"รวม 61","w":61}]]}}'::jsonb),
  (4, 3, 5, '4ข', 'number', 'จากข้อ 4ก ริบบิ้นแต่ละเส้นยาวกี่เซนติเมตร', null, null, 11, 'ซม.', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"5x = 61 − 6 = 55 → x = 55 ÷ 5 = 11 ตรวจ: 5 × 11 + 6 = 61 ✓","figure":null}'::jsonb),
  (4, 4, 4, '4ก', 'choice', 'บีบีหยอดกระปุกวันละเท่ากัน 6 วัน รวมกับเงินที่มีอยู่แล้ว 15 บาท เป็นเงิน 63 บาท ให้ x แทนเงินที่หยอดต่อวัน (บาท) เขียนเป็นสมการได้ข้อใด', '["6x = 63 + 15","6x + 15 = 63","x + 15 = 63","15x + 6 = 63"]'::jsonb, 1, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 6x + 15 = 63","figure":{"rows":[[{"t":"15","w":15},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true},{"t":"x","w":8,"x":true}],[{"t":"รวม 63","w":63}]]}}'::jsonb),
  (4, 4, 5, '4ข', 'number', 'จากข้อ 4ก บีบีหยอดกระปุกวันละกี่บาท', null, null, 8, 'บาท', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"6x = 63 − 15 = 48 → x = 48 ÷ 6 = 8 ตรวจ: 6 × 8 + 15 = 63 ✓","figure":null}'::jsonb),
  (4, 5, 4, '4ก', 'choice', 'เกสร 4 ถุงหนักเท่ากัน แม่ครัวตักจากถุงแรกไป 3 กรัม ตอนนี้เกสรรวมกันหนัก 25 กรัม ให้ y แทนน้ำหนักเกสรเดิมต่อถุง (กรัม) เขียนเป็นสมการได้ข้อใด', '["4y + 3 = 25","4y − 3 = 25","y − 3 = 25","4y = 25 − 3"]'::jsonb, 1, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 4y − 3 = 25","figure":{"rows":[[{"t":"y","w":7,"x":true},{"t":"y","w":7,"x":true},{"t":"y","w":7,"x":true},{"t":"y","w":7,"x":true}],[{"t":"เหลือ 25","w":25},{"t":"3","w":3}]]}}'::jsonb),
  (4, 5, 5, '4ข', 'number', 'จากข้อ 4ก เดิมเกสรหนักถุงละกี่กรัม', null, null, 7, 'กรัม', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"4y = 25 + 3 = 28 → y = 28 ÷ 4 = 7 ตรวจ: 4 × 7 − 3 = 25 ✓","figure":null}'::jsonb),
  (4, 6, 4, '4ก', 'choice', 'เทียน 3 กล่องมีจำนวนเท่ากัน คุณปู่ทิ้งเทียนที่หักไป 4 แท่ง เหลือเทียนรวม 35 แท่ง ให้ x แทนจำนวนเทียนเดิมในกล่องหนึ่ง เขียนเป็นสมการได้ข้อใด', '["3x + 4 = 35","x − 4 = 35","4x − 3 = 35","3x − 4 = 35"]'::jsonb, 3, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 3x − 4 = 35","figure":{"rows":[[{"t":"x","w":13,"x":true},{"t":"x","w":13,"x":true},{"t":"x","w":13,"x":true}],[{"t":"เหลือ 35","w":35},{"t":"4","w":4}]]}}'::jsonb),
  (4, 6, 5, '4ข', 'number', 'จากข้อ 4ก เดิมเทียนมีกล่องละกี่แท่ง', null, null, 13, 'แท่ง', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"3x = 35 + 4 = 39 → x = 39 ÷ 3 = 13 ตรวจ: 3 × 13 − 4 = 35 ✓","figure":null}'::jsonb),
  (4, 7, 4, '4ก', 'choice', 'น้ำหวาน 5 ถ้วยมีปริมาณเท่ากัน บีบีทำหกไป 7 มิลลิลิตร เหลือน้ำหวานรวม 68 มิลลิลิตร ให้ x แทนน้ำหวานเดิมต่อถ้วย (มิลลิลิตร) เขียนเป็นสมการได้ข้อใด', '["5x − 7 = 68","5x + 7 = 68","5x = 68 − 7","x − 7 = 68"]'::jsonb, 0, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 5x − 7 = 68","figure":{"rows":[[{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true}],[{"t":"เหลือ 68","w":68},{"t":"7","w":7}]]}}'::jsonb),
  (4, 7, 5, '4ข', 'number', 'จากข้อ 4ก เดิมน้ำหวานมีถ้วยละกี่มิลลิลิตร', null, null, 15, 'มิลลิลิตร', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"5x = 68 + 7 = 75 → x = 75 ÷ 5 = 15 ตรวจ: 5 × 15 − 7 = 68 ✓","figure":null}'::jsonb),
  (4, 8, 4, '4ก', 'choice', 'ลูกอม 2 โหลมีจำนวนเท่ากัน ฮันนี่หยิบไปกิน 9 เม็ด เหลือลูกอมรวม 41 เม็ด ให้ x แทนจำนวนลูกอมเดิมในโหลหนึ่ง เขียนเป็นสมการได้ข้อใด', '["2x + 9 = 41","x − 9 = 41","2x − 9 = 41","9x − 2 = 41"]'::jsonb, 2, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า 2x − 9 = 41","figure":{"rows":[[{"t":"x","w":25,"x":true},{"t":"x","w":25,"x":true}],[{"t":"เหลือ 41","w":41},{"t":"9","w":9}]]}}'::jsonb),
  (4, 8, 5, '4ข', 'number', 'จากข้อ 4ก เดิมลูกอมมีโหลละกี่เม็ด', null, null, 25, 'เม็ด', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"2x = 41 + 9 = 50 → x = 50 ÷ 2 = 25 ตรวจ: 2 × 25 − 9 = 41 ✓","figure":null}'::jsonb),
  (4, 9, 4, '4ก', 'choice', 'ฮันนี่มีเงินอยู่ x บาท แม่ให้เพิ่มอีก 2 เท่าของเงินที่มี ฮันนี่ซื้อหนังสือ 45 บาท เหลือ 75 บาท ให้ x แทนเงินเดิมของฮันนี่ (บาท) เขียนเป็นสมการได้ข้อใด', '["x + 2 − 45 = 75","x + 2x + 45 = 75","2x − 45 = 75","x + 2x − 45 = 75"]'::jsonb, 3, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า x + 2x − 45 = 75","figure":{"rows":[[{"t":"เดิม x","w":40,"x":true},{"t":"x","w":40,"x":true},{"t":"x","w":40,"x":true}],[{"t":"เหลือ 75","w":75},{"t":"จ่าย 45","w":45}]]}}'::jsonb),
  (4, 9, 5, '4ข', 'number', 'จากข้อ 4ก เดิมฮันนี่มีเงินกี่บาท', null, null, 40, 'บาท', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"3x − 45 = 75 → 3x = 75 + 45 = 120 → x = 120 ÷ 3 = 40 ตรวจ: 40 + 2 × 40 − 45 = 75 ✓","figure":null}'::jsonb),
  (4, 10, 4, '4ก', 'choice', 'บีบีมีสติกเกอร์ x แผ่น ได้เพิ่มอีก 3 เท่าของที่มี บีบีแจกเพื่อนไป 14 แผ่น เหลือ 46 แผ่น ให้ x แทนจำนวนสติกเกอร์เดิม เขียนเป็นสมการได้ข้อใด', '["x + 3 − 14 = 46","x + 3x − 14 = 46","3x − 14 = 46","x + 3x + 14 = 46"]'::jsonb, 1, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า x + 3x − 14 = 46","figure":{"rows":[[{"t":"เดิม x","w":15,"x":true},{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true},{"t":"x","w":15,"x":true}],[{"t":"เหลือ 46","w":46},{"t":"แจก 14","w":14}]]}}'::jsonb),
  (4, 10, 5, '4ข', 'number', 'จากข้อ 4ก เดิมบีบีมีสติกเกอร์กี่แผ่น', null, null, 15, 'แผ่น', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"4x − 14 = 46 → 4x = 46 + 14 = 60 → x = 60 ÷ 4 = 15 ตรวจ: 15 + 3 × 15 − 14 = 46 ✓","figure":null}'::jsonb),
  (4, 11, 4, '4ก', 'choice', 'คลังมีน้ำผึ้ง x ขวด ฟาร์มส่งมาเพิ่มอีก 2 เท่าของที่มี คลังส่งไปปราสาท 20 ขวด เหลือ 61 ขวด ให้ x แทนจำนวนน้ำผึ้งเดิมในคลัง เขียนเป็นสมการได้ข้อใด', '["x + 2 − 20 = 61","x + 2x + 20 = 61","x + 2x − 20 = 61","2x − 20 = 61"]'::jsonb, 2, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า x + 2x − 20 = 61","figure":{"rows":[[{"t":"เดิม x","w":27,"x":true},{"t":"x","w":27,"x":true},{"t":"x","w":27,"x":true}],[{"t":"เหลือ 61","w":61},{"t":"ส่งไป 20","w":20}]]}}'::jsonb),
  (4, 11, 5, '4ข', 'number', 'จากข้อ 4ก เดิมคลังมีน้ำผึ้งกี่ขวด', null, null, 27, 'ขวด', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"3x − 20 = 61 → 3x = 61 + 20 = 81 → x = 81 ÷ 3 = 27 ตรวจ: 27 + 2 × 27 − 20 = 61 ✓","figure":null}'::jsonb),
  (4, 12, 4, '4ก', 'choice', 'แม่ครัวมีแป้ง x ถ้วย ซื้อมาเพิ่มอีก 4 เท่าของที่มี ใช้ทำขนมไป 18 ถ้วย เหลือ 32 ถ้วย ให้ x แทนจำนวนแป้งเดิม (ถ้วย) เขียนเป็นสมการได้ข้อใด', '["x + 4x − 18 = 32","x + 4 − 18 = 32","4x − 18 = 32","x + 4x + 18 = 32"]'::jsonb, 0, null, null, null, 'นิทานหน้า 25, 26 และ 28 (แท่งเท่า ๆ กันหลายส่วน)', '{"text":"วาดแท่งจากเรื่องแล้วเขียนได้ว่า x + 4x − 18 = 32","figure":{"rows":[[{"t":"เดิม x","w":10,"x":true},{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true},{"t":"x","w":10,"x":true}],[{"t":"เหลือ 32","w":32},{"t":"ใช้ 18","w":18}]]}}'::jsonb),
  (4, 12, 5, '4ข', 'number', 'จากข้อ 4ก เดิมแม่ครัวมีแป้งกี่ถ้วย', null, null, 10, 'ถ้วย', null, 'นิทานหน้า 34 (สี่ขั้นตอนของคุณปู่: แทนค่ากลับไปตรวจ)', '{"text":"5x − 18 = 32 → 5x = 32 + 18 = 50 → x = 50 ÷ 5 = 10 ตรวจ: 10 + 4 × 10 − 18 = 32 ✓","figure":null}'::jsonb);
  end if;
end $$;
-- <<< จบคลังข้อสอบ

-- เลือกข้อสอบ 1 แบบต่อข้อจากคลัง ด้วยค่า seed (รหัสคาบ:รหัสนักเรียน) ได้ผลเดิมทุกครั้ง
-- แถวที่ไม่มี slot (ชุดเก่าที่ครูเปิดใช้เอง) ส่งให้ทุกคนเหมือนเดิม
create or replace function public._et_pick(p_seed text)
returns setof public.exit_ticket_questions language sql stable security definer set search_path = public as $$
  with v as (select distinct slot, variant from public.exit_ticket_questions where active and slot is not null),
       pick as (select distinct on (slot) slot, variant from v order by slot, md5(p_seed || ':' || slot || ':' || variant))
  select q.* from public.exit_ticket_questions q
   where q.active and (q.slot is null or exists (select 1 from pick p where p.slot = q.slot and p.variant = q.variant))
   order by q.position, q.id
$$;
revoke all on function public._et_pick(text) from public, anon, authenticated;

-- ส่งชุดข้อสอบของแต่ละคนไปหน้านักเรียน · ส่วนอื่นเหมือน migrate_classrooms.sql
create or replace function public.student_context(p_student_id bigint default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare s public.class_sessions; passed3 boolean := false; room public.classrooms; seed text;
begin
  s := public.active_session();
  if s.id is null then
    select * into s from public.class_sessions
     where status = 'ended' and created_at > now() - interval '12 hours'
     order by created_at desc limit 1;
  end if;
  if s.id is not null then select * into room from public.classrooms where id = s.classroom_id; end if;
  seed := coalesce(s.id::text, '') || ':' || coalesce(p_student_id::text, '0');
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

-- Station 3: ตรวจ Exit Ticket ตามชุดของนักเรียนคนนั้น · ส่วนอื่นเหมือน migrate_exit_ticket_bar.sql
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
  -- ขั้นตามสี่ขั้นตอนของคุณปู่ในนิทาน (หน้า 34) · draw/cut/split/write เป็นตัวเลือกชุดเดิม ยังรับไว้
  unsure_name := case p_unsure when 'read' then 'อ่านเรื่องให้เข้าใจ' when 'plan' then 'วาดแท่งจากเรื่อง'
                   when 'solve' then 'เขียนสมการและแก้สมการ' when 'check' then 'แทนค่าตรวจคำตอบ'
                   when 'draw' then 'วาดบาร์จากโจทย์' when 'cut' then 'ตัดส่วนที่เท่ากัน'
                   when 'split' then 'แบ่งส่วนเท่ากัน' when 'write' then 'เขียนสมการจากโจทย์'
                   when 'none' then 'มั่นใจทุกขั้น' end;
  if unsure_name is null then
    raise exception 'เลือกขั้นที่ยังไม่มั่นใจ 1 ข้อ (ข้อ 5)';
  end if;

  -- ตรวจเฉพาะชุดที่นักเรียนคนนี้ได้ (สุ่มจากคลังด้วยรหัสคาบ + รหัสนักเรียน เหมือนใน student_context)
  for q in select * from public._et_pick(c.session_id::text || ':' || c.student_id::text) order by position, id loop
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

-- ===== Station 1 ครูสอนด้วย PhET + เช็กความเข้าใจจากตาชั่ง (เหมือนไฟล์ supabase/migrate_balance_check.sql) =====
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

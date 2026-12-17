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

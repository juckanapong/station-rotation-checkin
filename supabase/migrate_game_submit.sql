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

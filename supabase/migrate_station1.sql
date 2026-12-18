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

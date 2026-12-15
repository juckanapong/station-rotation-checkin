-- =====================================================================
-- เพิ่มการเปลี่ยนรอบอัตโนมัติ (รันครั้งเดียวกับฐานข้อมูลที่มีอยู่แล้ว ไม่ลบข้อมูลเดิม)
-- Supabase Dashboard > SQL Editor > New query > วางทั้งไฟล์ > Run
-- =====================================================================

-- ถ้ารอบปัจจุบันหมดเวลาแล้ว ให้ขึ้นรอบถัดไปและสร้างรหัสสถานีใหม่
-- เวลาเริ่มรอบใหม่ = เวลาเริ่มรอบเดิม + round_minutes (ไม่ใช่เวลาที่มีคนเรียก) เวลาจึงไม่เลื่อนสะสม
-- รอบที่ 3 หมดเวลาแล้วจะไม่ทำอะไร รอครูกด "จบคาบ" เอง
-- หน้าเว็บทุกหน้าเรียกฟังก์ชันนี้ได้ แต่จะเปลี่ยนรอบเฉพาะเมื่อหมดเวลาจริงเท่านั้น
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

revoke all on function public.auto_advance() from public;
grant execute on function public.auto_advance() to anon, authenticated;

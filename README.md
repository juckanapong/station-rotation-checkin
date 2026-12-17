# Station Rotation Check-in

ระบบเช็คอินสถานีการเรียนรู้แบบหมุนเวียน (Station Rotation Model)
เรื่อง สมการเชิงเส้นตัวแปรเดียว · 3 สถานี × 15 นาที

- **นักเรียน:** สแกน QR ของสถานี → เลือกชื่อ → กรอกรหัสสถานี 4 หลัก → ส่งหลักฐาน → ผ่านสถานี
- **ครู:** Dashboard แบบ realtime แสดงสถานะนักเรียนทุกคน ตัวจับเวลารอบ รหัสสถานี การแจ้งเตือน ผล Exit Ticket และดาวน์โหลด CSV

ใช้ React + Vite (หน้าเว็บบน GitHub Pages) และ Supabase (ฐานข้อมูล + ล็อกอินครู)

---

## หน้าต่าง ๆ ในระบบ

| ลิงก์ | ใช้ทำอะไร | ต้องล็อกอิน |
|---|---|---|
| `#/station/1` `#/station/2` `#/station/3` | หน้าเช็คอินของนักเรียนแต่ละสถานี (QR ลิงก์มาที่นี่) | ไม่ต้อง |
| `#/teacher` | Dashboard ครู + แก้รายชื่อนักเรียน | ครู |
| `#/qr` | พิมพ์ QR Code ของ 3 สถานี | ไม่ต้อง |
| `#/screen` | จอห้องเรียน เปิดบนโปรเจกเตอร์: เวลา QR และรหัสของทั้ง 3 สถานี (เปลี่ยนทุกรอบ) และกลุ่มที่อยู่แต่ละสถานี | ครู |
| `#/display/1` (2, 3) | จอที่สถานี (แท็บเล็ต/มือถือเก่า): QR และรหัสตัวใหญ่ของรอบนี้ | ครู |

**เช็คอินด้วย QR ที่เปลี่ยนทุกรอบ:** QR บนจอห้องเรียนและจอที่สถานีมีรหัสของรอบนั้นอยู่ในลิงก์ (`#/station/2?c=1234`) นักเรียนสแกนแล้วกดยืนยันชื่อครั้งเดียว ไม่ต้องพิมพ์รหัส · QR ของรอบก่อนใช้ไม่ได้ ระบบจะให้สแกนใหม่หรือพิมพ์รหัสเอง · QR ที่พิมพ์ติดสถานี (`#/qr`) ยังใช้ได้ (สแกนแล้วพิมพ์รหัส) · ไม่ต้องรัน SQL เพิ่ม

---

## ขั้นที่ 1: ตั้งค่า Supabase (ประมาณ 5 นาที)

1. ไปที่ <https://supabase.com> สมัครและกด **New project** (เลือก Region: Southeast Asia (Singapore))
2. เปิด **SQL Editor → New query** วางเนื้อหาทั้งหมดจากไฟล์ `supabase/schema.sql`
3. **แก้บรรทัดสุดท้าย** ของไฟล์ ให้เป็นอีเมลครู แล้วกด **Run**
   ```sql
   insert into public.teachers (email) values ('อีเมลของครู@example.com');
   ```
4. ไปที่ **Authentication → Users → Add user → Create new user**
   ใส่อีเมลเดียวกับข้อ 3 และตั้งรหัสผ่าน (ติ๊ก *Auto Confirm User*)
5. (แนะนำ) **Authentication → Sign In / Providers** ปิด *Allow new users to sign up*
6. ไปที่ **Project Settings → API** คัดลอก 2 ค่านี้ไว้
   - **Project URL**
   - **anon public key** (หรือ *publishable key*)

> ไฟล์ SQL รันซ้ำได้ แต่ **จะลบข้อมูลเดิมของระบบนี้ทั้งหมด** ใช้เมื่อต้องการเริ่มใหม่เท่านั้น
>
> ถ้าเคยรัน `schema.sql` เวอร์ชันก่อนที่จะมีการเปลี่ยนรอบอัตโนมัติ ให้รัน `supabase/migrate_auto_advance.sql` เพิ่มครั้งเดียว (ไม่ลบข้อมูล)
>
> ถ้าติดตั้งก่อนเดือนธันวาคม 2026 ให้รัน `supabase/migrate_fix_bugs.sql` เพิ่มครั้งเดียวด้วย (หน้านักเรียนแสดง "จบกิจกรรมแล้ว" หลังจบคาบ และเช็คอินซ้ำได้เมื่อเปลี่ยนเครื่อง)
>
> ถ้าติดตั้งก่อนมีแบบฟอร์มเกมของ Station 2 ให้รัน `supabase/migrate_game_station.sql` เพิ่มครั้งเดียว (รันหลัง `migrate_fix_bugs.sql`) ไม่ลบข้อมูล
> เกณฑ์ผ่าน Station 2 แก้ได้ที่ Table Editor → `stations` → แถว id 2 → คอลัมน์ `rules` เช่น `{"min_lessons": 2, "min_timed": 8}`
>
> ถ้าติดตั้งก่อนมี Exit Ticket บาร์โมเดลของ Station 3 ให้รัน `supabase/migrate_exit_ticket_bar.sql` เพิ่มครั้งเดียว (รันหลัง `migrate_game_station.sql`) โจทย์ชุดเดิมจะถูกปิดไว้ ไม่ลบ
> เกณฑ์ผ่าน Station 3 แก้ได้ที่ `stations` → แถว id 3 → `rules` เช่น `{"min_correct": 4}` ส่วนโจทย์ เฉลย และหน้า Bee Book ที่แนะนำ แก้ได้ที่ตาราง `exit_ticket_questions`
>
> **เกมส่งผลให้ Station 2 เอง:** รัน `supabase/migrate_game_link.sql` เพิ่มครั้งเดียว (หลัง `migrate_exit_ticket_bar.sql`) ไม่ลบข้อมูล
> ปุ่ม "เปิดเกม" ที่ Station 2 จะแนบรหัสของการเช็คอินไปกับลิงก์เกม เกมรายงานทุกครั้งที่จบบทเรียน ด่านทดสอบ วัดระดับ หรือผึ้งเร่งรีบ นักเรียนเห็นภารกิจติ๊กเองแล้วเลือกแค่เรื่องที่ยังไม่มั่นใจ
> ต้องใช้เกม Bee Math รุ่น v36 ขึ้นไป (มีไฟล์ `js/station.js`) · ถ้ายังไม่ได้รัน SQL นี้ หน้าสถานีจะใช้แบบฟอร์มกรอกเองแบบเดิมให้อัตโนมัติ

---

## ขั้นที่ 2: รันบนเครื่องด้วย VS Code

ต้องมี [Node.js](https://nodejs.org) เวอร์ชัน 18 ขึ้นไป

```bash
cd ~/Desktop/station-rotation-checkin
npm install
cp .env.example .env      # แล้วเปิด .env ใส่ Project URL และ anon key
npm run dev
```

เปิดลิงก์ที่ขึ้นใน Terminal (เช่น `http://localhost:5173`)
ไฟล์ `.env` ถูกใส่ไว้ใน `.gitignore` แล้ว จะไม่ถูก commit ขึ้น GitHub

---

## ขั้นที่ 3: ขึ้น GitHub และเปิด GitHub Pages

1. สร้าง repository ใหม่บน GitHub (Public หรือ Private ก็ได้ ถ้า Private ต้องเป็นบัญชีที่ใช้ Pages กับ Private repo ได้)
2. ใน VS Code: **Source Control → Initialize Repository → Commit → Publish Branch** (ชื่อ branch ต้องเป็น `main`)
   หรือใช้ Terminal:
   ```bash
   git init && git add . && git commit -m "Station rotation check-in"
   git branch -M main
   git remote add origin https://github.com/<ชื่อผู้ใช้>/<ชื่อ-repo>.git
   git push -u origin main
   ```
3. บน GitHub ไปที่ **Settings → Secrets and variables → Actions → New repository secret** เพิ่ม 2 ตัว
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon key
4. **Settings → Pages → Build and deployment → Source** เลือก **GitHub Actions**
5. ไปที่แท็บ **Actions** กด workflow *Deploy to GitHub Pages* → **Run workflow** (ครั้งต่อไปจะ deploy เองทุกครั้งที่ push)
6. เว็บจะอยู่ที่ `https://<ชื่อผู้ใช้>.github.io/<ชื่อ-repo>/`

---

## วิธีใช้ในห้องเรียน

**ก่อนเรียน**
1. เปิด `#/teacher` ล็อกอิน → แท็บ **รายชื่อนักเรียน** วางรายชื่อจริง (`เลขที่,ชื่อ,กลุ่ม` บรรทัดละคน) แล้วกด *แทนที่รายชื่อทั้งหมด*
2. เปิด `#/qr` พิมพ์ QR ติดที่แต่ละสถานี

**ระหว่างเรียน**
1. Dashboard → **เริ่มคาบใหม่** → **เริ่มรอบที่ 1**
2. แต่ละสถานีจะได้ **รหัส 4 หลักใหม่ทุกรอบ** ครูบอกหรือเขียนรหัสไว้ที่สถานี
   (หรือเปิด `#/display/<เลขสถานี>` บนแท็บเล็ตที่ล็อกอินครูไว้ วางที่สถานี รหัสจะเปลี่ยนเอง)
3. ครบ 15 นาที ระบบจะ **เริ่มรอบถัดไปให้เอง** ทันที พร้อมรหัสสถานีชุดใหม่ (ไม่มีการนับเวลาเกิน)
   ถ้าต้องการข้ามไปรอบถัดไปก่อนหมดเวลา กด **เริ่มรอบที่ 2** / **3** ได้
   รอบที่ 3 หมดเวลาแล้วตัวจับเวลาจะหยุดที่ 00:00 นักเรียนยังส่งหลักฐานได้จนกว่าครูจะกดจบคาบ
4. จบกิจกรรม → **ดาวน์โหลด CSV** (เปิดใน Excel ได้ ภาษาไทยไม่เพี้ยน) → **จบคาบ**

**ลำดับการหมุนเวียน (ตามเข็มนาฬิกา)**

| กลุ่ม | รอบที่ 1 | รอบที่ 2 | รอบที่ 3 |
|---|---|---|---|
| 1 | Station 1 | Station 2 | Station 3 |
| 2 | Station 2 | Station 3 | Station 1 |
| 3 | Station 3 | Station 1 | Station 2 |

ระบบจะไม่ให้นักเรียนเช็คอินผิดสถานีหรือผิดรอบ ถ้ามีปัญหา ครูกดที่ช่องของนักเรียนบน Dashboard แล้วเลือก **อนุมัติให้ผ่าน** หรือ **รีเซ็ตสถานีนี้** ได้

**หลักฐานที่นักเรียนส่งในแต่ละสถานี**
- Station 1: เขียนสมการและค่า x จากการทดลอง PhET
- Station 2: คะแนนและด่านในเกม Bee Math
- Station 3: Exit Ticket 3 ข้อ ตรวจอัตโนมัติ ส่งได้ครั้งเดียว

---

## แก้ไขเนื้อหา

- **คำถาม Exit Ticket:** Supabase → Table Editor → `exit_ticket_questions`
  `choices` เป็นรายการตัวเลือก เช่น `["x = 7","x = 12","x = 24","x = 5"]` และ `correct_index` คือข้อที่ถูก **เริ่มนับจาก 0**
- **ชื่อสถานี / คำสั่งหลักฐาน:** Table Editor → `stations`
- **เวลาต่อรอบ:** ค่าเริ่มต้น 15 นาที (คอลัมน์ `round_minutes` ใน `class_sessions`)
- **เวลาแจ้งเตือนคนยังไม่เช็คอิน:** `ALERT_AFTER_MIN` ใน `src/config.js` (ค่าเริ่มต้น 3 นาที)

---

## ความปลอดภัย

- นักเรียนไม่ต้องล็อกอิน และ **อ่าน/แก้ตารางโดยตรงไม่ได้** (Row Level Security) ส่งข้อมูลได้ผ่านฟังก์ชันที่ตรวจรหัสสถานีเท่านั้น
- เฉลย Exit Ticket อยู่ในฐานข้อมูล ตรวจคะแนนฝั่งเซิร์ฟเวอร์ นักเรียนเปิดดูจากหน้าเว็บไม่ได้
- รายชื่อนักเรียน (เลขที่ ชื่อ กลุ่ม) **ทุกคนที่มีลิงก์จะเห็น** เพราะต้องใช้ให้นักเรียนเลือกชื่อ แนะนำใช้ชื่อเล่นหรือชื่อจริงไม่มีนามสกุล
- anon key ใส่ในหน้าเว็บได้ตามปกติ (ออกแบบมาให้เปิดเผย) แต่ **ห้าม** ใส่ `service_role` key ในโปรเจกต์นี้

## โครงสร้างไฟล์

```
supabase/schema.sql        ตาราง สิทธิ์ ฟังก์ชัน และข้อมูลเริ่มต้น
src/pages/StationPage.jsx  หน้าเช็คอินนักเรียน
src/pages/TeacherPage.jsx  Dashboard ครู + จัดการรายชื่อ
src/pages/QrPage.jsx       หน้าพิมพ์ QR
src/pages/ScreenPage.jsx   จอห้องเรียน (โปรเจกเตอร์)
src/pages/DisplayPage.jsx  จอแสดงรหัสสถานี
src/bee.css, src/bee.jsx   ธีม Bee Math ของหน้าครูและจอห้องเรียน
src/config.js              สีสถานี ลำดับหมุนเวียน ค่าตั้งค่า รายชื่อบทเรียนในเกม
src/equation.js            ตรวจสมการด้วยการแทนค่า (กติกาเดียวกับ _eq_check ใน SQL)
.github/workflows/deploy.yml  deploy ขึ้น GitHub Pages อัตโนมัติ
```

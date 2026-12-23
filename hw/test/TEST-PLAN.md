# Test Plan · CoolerCheck

- **ขอบเขต:** เว็บโหมดจำลอง (`AI_MODE=mock`) ผ่านเบราว์เซอร์จริงด้วย Playwright
- **ก่อนทุกข้อ:** เรียก `POST /api/test/reset` แต่ละข้อไม่พึ่งผลของข้ออื่น
- **ข้อมูล:** ไฟล์ JPG ที่สร้างเอง ผลมาจากชื่อไฟล์ ตาม [TEST-DATA.md](../docs/TEST-DATA.md)
- **โค้ด:** [e2e/cases.mjs](e2e/cases.mjs) เป็นต้นทางเดียวของตารางนี้และของการรัน
- **ผู้เขียน:** Claude Code

## Exit Criteria

1. ผ่าน **64 จาก 64** Test Case (100%)
2. Test Case ของ BR ผ่าน **54 จาก 54** และข้อผิดพลาดรุนแรงสูงค้าง **0** ข้อ
3. รันกับ `BUG_MODE=1` แล้วจับกติกาที่ผิดได้ **3 จาก 3**
4. `/api/health` ตอบ 200 ภายใน **600 วินาที**

## Test Case (64 ข้อ)

| รหัส | ทดสอบ | ผลที่คาดหวัง | ครอบคลุม |
|---|---|---|---|
| TC-SYS-1 | เปิดระบบและตรวจ /api/health | 200 และ {"status":"ok"} | FR-15 |
| TC-SYS-2 | API ทดสอบต้องมี key | ไม่มี key ถูกปฏิเสธ 401/403 | FR-15 |
| TC-SYS-3 | build-stamp อยู่ทุกหน้า | มีป้ายเครื่อง โหมด commit แบบสั้น และเวลา UTC ปัจจุบัน | FR-15 · FR-17 |
| TC-AUTH-1 | ล็อกอินครบ 4 บัญชี | เข้าได้ทุกบัญชี | FR-01 |
| TC-AUTH-2 | รหัสผ่านผิด | อยู่หน้าเดิมและแสดง login-error | FR-01 |
| TC-R1-1 | `a3_f3_s3.jpg` (T 9) | ALERT | BR-R1 · FR-08 |
| TC-R1-2 | `a4_f3_s3.jpg` (T 10) | WARN | BR-R1 · FR-08 |
| TC-R1-3 | `a5_f3_s3.jpg` (T 11) | WARN | BR-R1 · FR-08 |
| TC-R1-4 | `a7_f6_s6.jpg` (T 19) | WARN | BR-R1 · FR-08 |
| TC-R1-5 | `a8_f6_s6.jpg` (T 20) | OK | BR-R1 · FR-08 |
| TC-R1-6 | `a9_f6_s6.jpg` (T 21) | OK | BR-R1 · FR-08 |
| TC-R2-1 | `a12_f12_s0.jpg` (N 0) | ALERT | BR-R2 · FR-08 |
| TC-R3-1 | `a12_f12_s1.jpg` (N 1) | WARN | BR-R3 · BR-R2 · FR-08 |
| TC-R3-2 | `a12_f12_s2.jpg` (N 2) | WARN | BR-R3 · BR-R2 · FR-08 |
| TC-R3-3 | `a12_f12_s3.jpg` (N 3) | OK | BR-R3 · FR-08 |
| TC-R3-4 | `a12_f12_s4.jpg` (N 4) | OK | BR-R3 · FR-08 |
| TC-R4-1 | `a0_f0_s0.jpg` (T 0) | INVALID | BR-R4 · FR-08 |
| TC-R4-2 | `a1_f0_s0.jpg` (T 1) | ALERT | BR-R4 · FR-08 |
| TC-R4-3 | `a1_f1_s0.jpg` (T 2) | ALERT | BR-R4 · FR-08 |
| TC-R4-4 | `a20_f18_s6.jpg` (T 44) | OK | BR-R4 · FR-08 |
| TC-R4-5 | `a20_f19_s6.jpg` (T 45) | OK | BR-R4 · FR-08 |
| TC-R4-6 | `a20_f20_s6.jpg` (T 46) | INVALID | BR-R4 · FR-08 |
| TC-PRI-1 | `a0_f0_s0_p.jpg` (R2 ชน R4) | INVALID | BR-G7 · FR-08 |
| TC-PRI-2 | `a30_f15_s1.jpg` (T 46 N 1) | INVALID | BR-G7 · FR-08 |
| TC-MOCK-1 | `cooler.jpg` (ชื่อไม่ตรงรูปแบบ) | OK | FR-17 · FR-08 |
| TC-G1-1 | ชุด 30 รายการ | รับ และได้สถานะครบใน 60 วินาที | BR-G1 · FR-02 |
| TC-G1-2 | ชุด 31 รายการ | ปฏิเสธทั้งชุด ไม่บันทึก | BR-G1 · FR-04 |
| TC-G1-3 | ชุด 0 รายการ | ปฏิเสธ | BR-G1 · FR-04 |
| TC-G1-4 | ชุด 29 รายการ | รับครบ | BR-G1 |
| TC-G2-1 | ไฟล์ 5,242,880 ไบต์ | รับ | BR-G2 |
| TC-G2-2 | ไฟล์ 5,242,881 ไบต์ปนกับไฟล์ปกติ | ปฏิเสธทั้งชุด | BR-G2 · FR-04 |
| TC-G2-3 | ไฟล์ .gif ปนกับไฟล์ปกติ | ปฏิเสธทั้งชุด | BR-G2 · FR-04 |
| TC-G2-4 | ไฟล์ 5,242,879 ไบต์ | รับ | BR-G2 |
| TC-G2-5 | ไฟล์ .png | รับ และได้สถานะตามชื่อไฟล์ | BR-G2 · FR-02 |
| TC-G3-1 | ชุดด่วน 5 รายการ | รับ และ data-urgent = true | BR-G3 · FR-03 |
| TC-G3-2 | ชุดด่วน 6 รายการ | ปฏิเสธทั้งชุด | BR-G3 · FR-03 · FR-04 |
| TC-G3-3 | ชุดด่วน 4 รายการ | รับ | BR-G3 · FR-03 |
| TC-G4-1 | หยุด Dispatcher → ปกติ 10 + ด่วน 5 + 5 → เปิด | ด่วนติดกันไม่เกิน 4 และด่วนหมดก่อนปกติรายการที่ 3 | BR-G4 · FR-05 |
| TC-G4-2 | มีแต่ด่วน 10 รายการ ไม่มีปกติรอ | หยิบด่วนติดกันได้ครบ 10 | BR-G4 · FR-05 |
| TC-G5-1 | ล้มเหลว 2 ครั้งแล้วสำเร็จ (fail2) | ได้ OK และ data-attempts = 3 | BR-G5 · FR-06 |
| TC-G5-2 | poison ปนกับรายการปกติ 3 รายการ | poison = ERROR attempts 3 · ที่เหลือ OK | BR-G5 · FR-06 |
| TC-G5-3 | ส่งรายการ ERROR ใหม่ | เกิดรายการใหม่ในคิว | FR-10 |
| TC-G6-1 | คิวปกติค้าง 200 แล้วส่งเพิ่ม | 200 รับ · 201 ได้ 429 + Retry-After 60 · ด่วนยังรับ | BR-G6 · FR-04 · FR-13 |
| TC-G6-2 | คิวปกติรวมเป็น 199 พอดี แล้วส่งอีก 1 และอีก 1 | 199 รับ · 200 รับ · 201 ได้ 429 | BR-G6 |
| TC-G6-3 | คิวปกติ 190 แล้วส่ง 30 (เกินเพดาน 20) | 429 และ Retry-After = 180 | BR-G6 |
| TC-G8-1 | เหตุผล 9 ตัวอักษร (มีช่องว่างหัวท้าย) | ปฏิเสธ สถานะเดิมอยู่ | BR-G8 · FR-09 |
| TC-G8-2 | เหตุผลไทย 10 code point พอดี | รับ และเก็บสถานะเดิม ผู้แก้ และเหตุผล | BR-G8 · FR-09 |
| TC-G8-3 | เหตุผล 11 ตัวอักษร | รับ | BR-G8 · FR-09 |
| TC-G9-1 | OK 1 · ALERT 2 · INVALID 1 | อัตรา 33.3 ไม่นับ INVALID · total 4 | BR-G9 · FR-11 |
| TC-G9-2 | ไม่มีรายการที่เป็นตัวหาร | NA และไม่แดง | BR-G9 · FR-11 |
| TC-G9-3 | แก้ผล ALERT เป็น OK | อัตราเปลี่ยนจาก 0.0 เป็น 100.0 | BR-G9 · FR-11 |
| TC-G9-4 | OK 1 · ALERT 1 · ERROR 1 | อัตรา 50.0 ไม่นับ ERROR · total 3 | BR-G9 · FR-11 |
| TC-G9-5 | OK 1 จาก 16 รายการ (6.25%) | ปัดครึ่งขึ้นเป็น 6.3 | BR-G9 |
| TC-G10-1 | อัตรา 59.9 | แดง | BR-G10 |
| TC-G10-2 | อัตรา 60.0 | ไม่แดง | BR-G10 |
| TC-G10-3 | อัตรา 60.1 | ไม่แดง | BR-G10 |
| TC-G11-1 | ดาวน์โหลด CSV | หัวคอลัมน์ตรง และตัวเลขตรงกับ report-row | BR-G11 · FR-12 |
| TC-G12-1 | staff2 เปิดผลของ U1 | ไม่เห็นรายการของ U1 | BR-G12 · FR-14 |
| TC-G12-2 | admin1 ส่งงานและแก้ผล | API ตอบ 401/403 | BR-G12 · FR-14 |
| TC-G12-3 | staff1 เปิด /telemetry และ /report | กลับ /login หรือ 403 | BR-G12 · FR-14 |
| TC-G12-4 | staff1 เห็นปุ่มแก้ผลหรือไม่ | ไม่มีปุ่ม และ API ตอบ 401/403 | BR-G12 · BR-G8 · FR-14 |
| TC-UI-1 | ลำดับในหน้า /results | รายการใหม่อยู่บน อยู่ในหน้าเดียว | FR-07 |
| TC-LB-1 | ส่ง 30 รายการผ่าน NGINX | upstream-row 2 แถว data-count > 0 ทั้งคู่ และทุก request_id อยู่ใน nginx_access.log | FR-13 · FR-16 |
| TC-LB-2 | หยุด mock-ai-1 แล้วส่ง 20 รายการ | ไม่มี ERROR | FR-16 |

## Traceability

| Requirement | Test Case |
|---|---|
| FR-01 | TC-AUTH-1 · TC-AUTH-2 |
| FR-02 | TC-G1-1 · TC-G2-5 |
| FR-03 | TC-G3-1 · TC-G3-2 · TC-G3-3 |
| FR-04 | TC-G1-2 · TC-G1-3 · TC-G2-2 · TC-G2-3 · TC-G3-2 · TC-G6-1 |
| FR-05 | TC-G4-1 · TC-G4-2 |
| FR-06 | TC-G5-1 · TC-G5-2 |
| FR-07 | TC-UI-1 |
| FR-08 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 · TC-R2-1 · TC-R3-1 และอีก 12 ข้อ |
| FR-09 | TC-G8-1 · TC-G8-2 · TC-G8-3 |
| FR-10 | TC-G5-3 |
| FR-11 | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 |
| FR-12 | TC-G11-1 |
| FR-13 | TC-G6-1 · TC-LB-1 |
| FR-14 | TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-G12-4 |
| FR-15 | TC-SYS-1 · TC-SYS-2 · TC-SYS-3 |
| FR-16 | TC-LB-1 · TC-LB-2 |
| FR-17 | TC-SYS-3 · TC-MOCK-1 |
| BR-G1 | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G1-4 |
| BR-G2 | TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G2-4 · TC-G2-5 |
| BR-G3 | TC-G3-1 · TC-G3-2 · TC-G3-3 |
| BR-G4 | TC-G4-1 · TC-G4-2 |
| BR-G5 | TC-G5-1 · TC-G5-2 |
| BR-G6 | TC-G6-1 · TC-G6-2 · TC-G6-3 |
| BR-G7 | TC-PRI-1 · TC-PRI-2 |
| BR-G8 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G12-4 |
| BR-G9 | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 · TC-G9-5 |
| BR-G10 | TC-G10-1 · TC-G10-2 · TC-G10-3 |
| BR-G11 | TC-G11-1 |
| BR-G12 | TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-G12-4 |
| BR-R1 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 |
| BR-R2 | TC-R2-1 · TC-R3-1 · TC-R3-2 |
| BR-R3 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R3-4 |
| BR-R4 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-R4-4 · TC-R4-5 · TC-R4-6 |

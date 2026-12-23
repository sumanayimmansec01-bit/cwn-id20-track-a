# TEST-RUN · B13 รวมระบบและทดสอบ

รันจริงเมื่อ 2026-12-23 (เวลา UTC ประมาณ 10:55–11:08) · Node v22.23.4 · npm 12.2.2 · Python 3.12.3 · Docker 29.9.3 + Compose v5.7.0 · ไม่มี GPU

## สรุป

| รายการ | คำสั่ง | ผล |
|---|---|---|
| ติดตั้ง | `cd web && npm install` | ผ่าน (Next 15.5.31 · React 19.1.1 · pg 8.16.3 · ได้ `package-lock.json`) |
| Build | `cd web && npm run build` | **ผ่าน** ได้ 19 route (5 หน้า + 13 API + `/`) |
| Unit test JS | `cd web && npm test` (= `node --test lib/*.test.mjs`) | **60/60 ผ่าน** (rules 33 · mock+ai+rules 25 · db 2) |
| Unit test Python | `cd app && python3 -m unittest ai.loadgen.test_loadgen` | **9/9 ผ่าน** (ต้องรันจาก `app/` เพราะ import `ai.loadgen...`) |
| `python3 -m py_compile` | ไฟล์ .py ทั้ง 6 ไฟล์ใน `ai/` | ผ่านทุกไฟล์ |
| `bash -n` | `ai/serve/start.sh` (มี .sh ไฟล์เดียว) | ผ่าน |
| `node --check` | .mjs/.js ทั้งหมดนอก `web/app` `web/components` (ส่วนนั้นตรวจด้วย next build) รวม `dashboard/server.mjs` | ผ่าน |
| `docker compose config -q` | | ผ่าน |
| ทดสอบทั้งระบบใน Docker | `node smoke/smoke.mjs` + สคริปต์เฉพาะกิจ (ดูหัวข้อถัดไป) | **13/13 ผ่าน** และ V16 · V17 · กู้คืนหลัง restart ผ่าน |

## ทดสอบทั้งระบบด้วย Docker (โหมดจำลอง)

ข้อจำกัดของเครื่องนี้ที่ทำให้ไม่ได้รันคำสั่งตามข้อกำหนดแบบตรงตัว:
1. **BuildKit รันขั้น `RUN` ไม่ได้บนเครื่องนี้**: ได้ `rosetta error: failed to open elf at -exec-root=/var/run/docker` ตอน `npm ci` แต่ `docker run` ปกติใช้ได้ จึงสร้าง image ของ web ด้วย builder แบบเดิม (`DOCKER_BUILDKIT=0 docker build -t cc20b13-web web/`) ใช้ Dockerfile เดียวกัน และ build ผ่าน ส่วน image ของ mock-ai สร้างด้วย BuildKit ได้เพราะไม่มีขั้น `RUN`
2. **พอร์ต 3430 บน host มี stack ของคนอื่นใช้อยู่** (`if20b13-*`) จึงไม่ได้แตะ stack นั้น แล้วใช้ไฟล์ override ชั่วคราวนอก repo ย้ายพอร์ตของ web ไปที่ `127.0.0.1:13430` และใช้ชื่อโปรเจกต์ `cc20b13` ไฟล์ใน repo ไม่ได้แก้
3. คำสั่งที่ใช้จริง: `cp .env.example .env` → `COMPOSE_PROJECT_NAME=cc20b13 docker compose -f docker-compose.yml -f <override> up -d --no-build` · ทดสอบเสร็จแล้วสั่ง `down -v --rmi local` และลบ `.env` กับ `logs/*.log` ที่เกิดจากการทดสอบแล้ว

ผลที่ได้:
- container ครบ 5 ตัว (`web` `db` `nginx` `mock-ai-0` `mock-ai-1`) · `GET /api/health` ได้ 200 `{"status":"ok"}` ในประมาณ 15 วินาทีหลัง up
- ล็อกของ web มี `[dispatcher] เริ่ม worker 8 ตัว` · nginx สร้าง `conf.d/apikey.conf` จาก template ได้ · เขียน `logs/nginx_access.log` ตามรูปแบบ `hw` และลงท้ายด้วย `|hw-20a-b03s6e`
- `smoke/smoke.mjs` ผ่าน 13 ข้อ ได้แก่ health · API ทดสอบ (key ผิดได้ 403) · ล็อกอินบัญชี 4 บัญชีด้วย `Hw-test-pass` และรหัสผิดได้ 401 · G12 (401/403) · **R1–R4 + G7 ค่าขอบ 20 ไฟล์ตาม TEST-DATA ที่วิ่งผ่าน nginx → mock-ai จริง** (สถานะตรงทุกไฟล์ รวม `cooler.jpg` → OK · `request_id` มี 32 ตัวฐาน 16 · มี upstream) · G5 (`fail2` → OK attempts 3 · `poison` → ERROR attempts 3 · ส่งใหม่ได้รายการใหม่) · การแยกหน่วยงาน · G1/G2/G3 (0 และ 31 ไฟล์ · `.gif` · 5,242,881 ไบต์ · ด่วน 6 ได้ 400 ส่วน 5,242,880 ไบต์และด่วน 5 ได้ 201) · **ชุด 30 รายการเสร็จใน 1.2 วินาที** · G4 ได้ลำดับ seq `UUUUNUUUUNUUNNNNNNNN` และ seq 1–20 ต่อเนื่อง · G6 (ปกติ 200 รับ · +1 ได้ 429 `Retry-After: 60` · ด่วน 1 รับ) · G8 (staff 403 · เหตุผล 9 ตัวได้ 400 · 10 ตัวได้ 200 · `original_status` คงเดิม) · รายงานมีแถว U1 U2 และ CSV ตรงกัน · V15 (upstream 2 ตัว count รวม 30 และทุก `request_id` พบใน `nginx_access.log`)
- **NGINX ตรวจ key**: เรียกจากใน container ของ web ด้วย key ผิดได้ 401 (มีบรรทัดในล็อก upstream `-`) ส่วน key ของ `.env.example` ได้ 200 พร้อม `X-Upstream` และ `X-Request-Id`
- **V16**: สั่ง `docker stop` ที่ mock-ai-1 แล้วส่ง 30 รายการ ได้ **OK 30 · ERROR 0** ภายใน 2.6 วินาที · บางคำขอมี `X-Upstream` = `172.20.0.4:8201, 172.20.0.2:8101` (NGINX ลองซ้ำเอง attempts ของเว็บยังเป็น 1) · telemetry แสดง 8201 เป็น `down` และ 8101 เป็น `up`
- **V17**: เปิด `BUG_MODE=1` แล้ว smoke ล้มที่ `a20_f19_s6.jpg` (ได้ INVALID แทน OK) · จาก rules.mjs ตรงกับที่ผิด 3 ข้อ ได้แก่ R1 (T=20), R4 (T=45) และ G3 (ด่วน 6 รับ) · ปิดกลับเป็น 0 แล้ว smoke ผ่าน 13/13 อีกครั้ง
- **G5 กู้คืนหลังเปิดใหม่**: ส่ง 30 รายการแล้ว `docker restart -t 0` web ระหว่างทำงาน ล็อกขึ้น `กู้คืน 8 รายการ PROCESSING → QUEUED` สุดท้ายได้ OK 30 · attempts {1,2} (ไม่ถูกล้าง) · seq ไม่ซ้ำ 30 ค่า
- **หน้าเว็บ (Playwright MCP)**: ล็อกอิน reviewer1 ด้วยฟอร์ม `/login` แล้วไป `/results` ได้ `result-row` 30 แถวที่มี data-* ครบ และ `override-open` · admin1 ที่ `/telemetry` เห็น `telemetry-pending` = 0 และ `upstream-row` 2 แถวเป็น `up` · `build-stamp` = `hw-20a-b03s6e · mock · unknown · <เวลา UTC>` (เครื่องนี้ไม่มี .git จึงได้ `unknown`) · คอนโซลมี error เดียวคือ `favicon.ico` 404
- ไม่ล็อกอินแล้วเปิด `/submit` `/results` `/report` `/telemetry` ได้ 307 ไป `/login`

## ไฟล์ที่ B13 เขียนหรือแก้

เขียนใหม่: `docker-compose.yml` (เขียนทับของเดิมที่ให้ mock-ai ใช้ Dockerfile ของ web และเปิดพอร์ต nginx บน host) · `.env.example` · `.dockerignore` · `.gitignore` · `nginx/nginx.conf` · `nginx/apikey.conf.template` · `mock-ai/Dockerfile` · `mock-ai/.dockerignore` · `logs/.gitkeep` · `web/package.json` · `web/package-lock.json` · `web/next.config.mjs` · `web/Dockerfile` · `web/.dockerignore` · `web/instrumentation.js` · `web/lib/db.mjs` · `web/lib/ai.mjs` · `web/lib/mock.test.mjs` · `web/lib/db.test.mjs` · `smoke/smoke.mjs` · `TEST-RUN.md`

แก้ไฟล์ของบล็อกอื่นเท่าที่จำเป็น:
- `web/lib/auth.mjs`: `import ... from 'next/headers'` → `'next/headers.js'` เพราะ Node ESM โหลดแบบไม่มีนามสกุลไม่ได้ (unit test ที่ import db.mjs → auth.mjs ล้ม) · next build ยังผ่าน
- `mock-ai/server.mjs`: ให้ชื่อไฟล์ต้อง**ขึ้นต้น**ด้วย `a<n>_f<n>_s<n>` (ตัด path ออกก่อน) ของเดิมจับกลางชื่อได้ เช่น `xa9_f7_s5.jpg` จะได้ 9/7/5 แทนค่าตั้งต้น

ข้อออกแบบที่ควรรู้:
- API key ไม่อยู่ใน `nginx.conf` · image nginx ใช้ envsubst สร้าง `map $http_authorization $hw_key_ok` จาก `AI_API_KEY` ตอนเปิด · `.env.example` มี `AI_API_KEY=mock-not-a-secret` ซึ่งใช้ได้เฉพาะโหมดจำลอง ไม่ใช่ key จริง
- nginx ไม่เปิดพอร์ตบน host · web เปิดที่ `127.0.0.1:3430` · mock-ai-0 ใช้พอร์ต 8101 และ mock-ai-1 ใช้ 8201 (ในเครือข่าย compose) · `proxy_next_upstream error timeout non_idempotent` · `proxy_connect_timeout 2s` · `max_fails=1 fail_timeout=10s`
- `ai.mjs` ส่งไบต์ต้นฉบับตามที่ได้รับเสมอ ไม่ย่อและไม่ถอดรหัสภาพ ไฟล์ที่ไม่ใช่ภาพจริงในโหมดจำลองจึงไม่เป็น ERROR (ทดสอบแล้วทั้งใน unit test และ smoke ซึ่งส่งไบต์ `0xff` ล้วน) · นับ `answer` ด้วย `round(conf*1e4) >= round(thr*1e4)` แบบเดียวกับ run_eval.py
- `seedUsers()` ในโหมด mock ใช้ `Hw-test-pass` เสมอ ส่วนโหมด gpu ใช้ `SEED_PASSWORD` (ไม่ตั้งไว้ = ไม่สร้างบัญชีและขึ้นล็อกเตือน) และอัปเดตรหัสผ่านทุกครั้งที่เปิด

## สิ่งที่ยังไม่ได้ทดสอบ หรือทดสอบได้ไม่ครบ

- **`docker compose up -d --build` แบบตรงตัวด้วย BuildKit** ยังไม่ผ่านบนเครื่องนี้เพราะปัญหา rosetta/runc ของเครื่อง ส่วน Dockerfile เดียวกันผ่านกับ builder แบบเดิม จึงคาดว่าเครื่องปกติหรือ GitHub Actions จะผ่าน แต่ยังไม่ได้ยืนยัน
- **พอร์ต 3430 จริง** ยังไม่ได้ทดสอบเพราะ stack ของคนอื่นใช้อยู่ ทดสอบที่ 13430 แทน
- เวลาเปิดระบบครั้งแรกจากเครื่องเปล่า (pull image + npm ci + build) เทียบกับเพดาน 600 วินาที ยังไม่ได้วัด เพราะ image base อยู่ใน cache แล้ว
- commit ใน build-stamp: บนเครื่องนี้ไม่มี `.git` จึงแสดง `unknown` · ยังไม่ได้ทดสอบกับ repo จริง (HEAD · detached · packed-refs) · ถ้าไม่มี `../../.git` Docker จะสร้างโฟลเดอร์ว่างขึ้นมาให้ (ระหว่างทดสอบมันสร้าง `/workspace/plans/.git` ว่างไว้ ผมลบแล้ว)
- ชุดทดสอบ Playwright ของผู้สอน (V1–V17) ไม่มีให้รัน ทดสอบแทนด้วย smoke ผ่าน HTTP และเปิดหน้าเว็บด้วย Playwright MCP บางส่วน ยังไม่ได้ทดสอบผ่าน UI: การอัปโหลดในหน้า `/submit` · กล่อง override · ปุ่ม export CSV · ข้อความ G8 ภาษาไทยที่มีสระและวรรณยุกต์ (มีเฉพาะ unit test ใน rules.test.mjs)
- เรื่องเวลา: กรองวันที่ของรายงานข้ามเที่ยงคืนตามเวลาไทย · telemetry `down` เพราะเงียบเกิน 30 วินาที (ทดสอบแค่กรณีคำขอล่าสุดล้มเหลว)
- **โหมด GPU ทั้งหมด** (`AI_MODE=gpu` เรียก `AI_BASE_URL` ระยะไกล · `ai/serve` · `ai/train` · `ai/eval` · `ai/loadgen` ตัวจริง · `dashboard/`) ตรวจได้แค่ py_compile / bash -n / node --check และ unit test ของ loadgen เพราะไม่มี GPU · ไม่ได้แก้ `ai/` และ `dashboard/` ตามที่สั่ง
- `npm audit`: มี 2 รายการ (postcss ที่ติดมากับ next 15 ใช้ตอน build) ถ้าจะแก้ต้องอัปเป็น next 16 ซึ่ง breaking จึงยังไม่ได้แก้

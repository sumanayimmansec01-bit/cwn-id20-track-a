# REPORT · coolercheck20

**run:** `coolercheck20-20261223-173127` · `/workspace/.agent-team/coolercheck20-20261223-173127` · โจทย์: สร้างระบบ CoolerCheck ตามเอกสารใน /workspace/plans/coolercheck20/docs/ (README.md = โจทย์กลาง · PROBLEM.md = โจทย์ข้อนี้ · DESIGN.md = โครงไฟล์และ interface ที่ทุกบล็อกต้องยึด · REQUIREMENTS.md · TEST-DATA.md) · อ่านเฉพาะส่วนที่บล็อกต้องใช้ · โค้ดอ้างอิงของวิชาอยู่ที่ /workspace/plans/coolercheck20/ref/ · ป้ายเครื่อง hw-20a-b03s6e · SEED 3075059775 · ห้ามเปิดอ่านโฟลเดอร์อื่นใน /workspace/plans หรือ /workspace/.agent-team ของงานอื่น (เป็นงานของผู้สอบคนอื่น) · ห้ามเปิด docs/BUGS-SECRET.md ยกเว้นบล็อก B02 · ห้ามใส่ key จริงในไฟล์ใด · เขียนโค้ดสั้น อ่านง่าย ไม่สร้างผลหรือล็อกปลอม · container นี้ไม่มี GPU และไม่มี docker ให้ทดสอบเท่าที่ทำได้แล้วบอกตรง ๆ ว่าอะไรยังไม่ได้ทดสอบ

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 1.39 | 1.07 | 13,326 | 1 | ok | ✅ docker-compose.yml |
| B02 | 🔍 review | yolo1(ทำ), cyolo2(ตรวจ) | yolo1(ทำ), cyolo1(ตรวจ), yolo2(ทำ), cyolo2(ตรวจ) | 2.79 | 3.65 | 105,458 | 4 | ok | ✅ web/lib/rules.mjs |
| B03 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 0.56 | 1.82 | 18,391 | 1 | ok | ✅ mock-ai/server.mjs |
| B04 | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 3.86 | 3.12 | 59,455 | 1 | ok | ✅ web/lib/dispatcher.mjs |
| **B05** | 🧠 yolo | yolo1(ทำ) | yolo1(ทำ) | 7.71 | 6.58 | 117,665 | 1 | ok | ✅ web/lib/auth.mjs |
| B06 | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 7.71 | 8.05 | 135,132 | 1 | ok | ✅ web/app/layout.js |
| B07 | ⚖️ debate | yolo1(ตอบ), cyolo2(ตอบ), yolo2(ตัดสิน) | cyolo1(ตอบ), yolo2(ตอบ), yolo1(ตัดสิน) | 1.03 | 1.42 | 67,405 | 3 | ok | ✅ decision.md |
| B08 | 🧠 yolo | yolo1(ทำ) | yolo2(ทำ) | 3.86 | 7.37 | 113,053 | 1 | ok | ✅ ai/train/train.py |
| B09 | ⚙️ cyolo | cyolo2(ทำ) | cyolo2(ทำ) | 1.39 | 2.52 | 43,180 | 1 | ok | ✅ ai/serve/start.sh |
| B10 | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 3.86 | 2.92 | 82,853 | 1 | ok | ✅ ai/eval/run_eval.py |
| B11 | 🔍 review | cyolo1(ทำ), yolo2(ตรวจ) | cyolo2(ทำ), yolo2(ตรวจ), cyolo1(ทำ), yolo1(ตรวจ) | 8.67 | 7.00 | 392,733 | 9 | ok | ✅ ai/loadgen/loadgen.py |
| B12 | ⚙️ cyolo | cyolo2(ทำ) | cyolo1(ทำ) | 1.39 | 3.85 | 38,351 | 1 | ok | ✅ dashboard/server.mjs |
| **B13** | 🧠 yolo | yolo2(ทำ) | yolo2(ทำ) | 7.71 | 14.87 | 171,857 | 1 | ok | ✅ TEST-RUN.md |

- tokens รวมของบล็อก **1,358,859** = ผลรวมจาก ledger ของ run (26 การเรียก) **1,358,859** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 18.2 นาที · จริง 38.1 นาที
- บล็อกเสร็จ 13/13

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- B02: แผน yolo1(ทำ), cyolo2(ตรวจ) → จริง yolo1(ทำ), cyolo1(ตรวจ), yolo2(ทำ), cyolo2(ตรวจ)
- B07: แผน yolo1(ตอบ), cyolo2(ตอบ), yolo2(ตัดสิน) → จริง cyolo1(ตอบ), yolo2(ตอบ), yolo1(ตัดสิน)
- B08: แผน yolo1(ทำ) → จริง yolo2(ทำ)
- B10: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B11: แผน cyolo1(ทำ), yolo2(ตรวจ) → จริง cyolo2(ทำ), yolo2(ตรวจ), cyolo1(ทำ), yolo1(ตรวจ)
- B12: แผน cyolo2(ทำ) → จริง cyolo1(ทำ)
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)
- event worker_stop:  → โควตา 83% ≥ เกณฑ์ 80%

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"cyolo": 0.1451, "review": 0.358, "yolo": 0.3813, "debate": 0.1574}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น

## บันทึกของผู้คุมงาน

- **คลาดจากแผนมากที่สุด:** ดูแถว B11 และ B08 ในตาราง · B11 ใช้ 2 run เพราะรอบแรกตัวตรวจไม่อนุมัติใน 2 รอบ (6 ข้อ เช่น นับ error ช่วง Failover ซ้ำ และ `status` เป็น `null`) · รอบ resume ครั้งที่ 2 แก้ครบและได้ APPROVED
- **B11 รอบแรกของ run ล้มจากหน่วยความจำ:** Docker มี 7.75 GB แต่รันหลายงานพร้อมกัน จึงถูกระบบหยุด
- **ลำดับที่ต่างจากแผน:** B13 (รวมเว็บ) รันพร้อมการแก้ B11 รอบสุดท้าย ไม่ได้รอ B11 ตาม DAG เพราะ B13 ใช้เฉพาะเว็บ จึงไม่ขึ้นกับตัวยิงโหลด · เวลา resume ไม่รวมช่วงที่รอระหว่างรอบ
- **ไฟล์ที่ทีมเขียนไม่ครบและผู้คุมงาน (Claude Code) เขียนเติม:** ตัวเปิดโมเดลและ NGINX ใน `ai/serve/` · `ai/run.sh` · `ai/serve/telemetry.py` · `dashboard/` · `ai/train/prepare.py` · `ai/eval/pick_threshold.py` · แหล่งข้อมูล upstream โหมด GPU ใน `web/app/api/telemetry/route.js`

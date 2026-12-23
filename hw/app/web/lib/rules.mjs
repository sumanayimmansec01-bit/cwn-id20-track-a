// กติกา R1–R4 · G1–G3 · G6–G10 ของ CoolerCheck (เทียบด้วยจำนวนเต็มทั้งหมด)
// bug=true ทำผิด 3 จุดตาม docs/BUGS-SECRET.md: R1 (T > 20) · R4 (T ≥ 45) · G3 (≤ 6)

const RANK = { OK: 0, WARN: 1, ALERT: 2, INVALID: 3 }; // G7
export const MAX_FILES = 30;               // G1
export const MAX_BYTES = 5 * 1024 * 1024;  // G2
export const MAX_URGENT = 5;               // G3
export const MAX_PENDING = 200;            // G6
export const RED_BELOW_TENTHS = 600;       // G10: < 60.0

const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 999;

// answer {cola, fanta, sprite} -> {status, reasons[]}
export function computeStatus(answer, { bug = false } = {}) {
  const { cola, fanta, sprite } = answer || {};
  if (![cola, fanta, sprite].every(isCount)) {
    return { status: 'INVALID', reasons: ['answer ไม่ใช่จำนวนเต็ม 0–999 ครบ 3 ช่อง'] };
  }
  const T = cola + fanta + sprite;
  const N = Math.min(cola, fanta, sprite);
  const hits = [];

  // R1 สต็อกรวม
  // เหตุผลบอกเส้นที่ใช้จริง: bug=true เส้น OK คือ T > 20 จึง WARN ถึง 20
  const okMin = bug ? 21 : 20;
  if (T >= okMin) hits.push(['OK', `R1 T=${T} ≥ ${okMin}`]);
  else if (T >= 10) hits.push(['WARN', `R1 10 ≤ T=${T} ≤ ${okMin - 1}`]);
  else hits.push(['ALERT', `R1 T=${T} < 10`]);

  // R2 ยี่ห้อหมด · R3 ยี่ห้อใกล้หมด
  if (N === 0) hits.push(['ALERT', 'R2 N=0']);
  else if (N <= 2) hits.push(['WARN', `R3 N=${N}`]);

  // R4 ภาพใช้ไม่ได้
  const maxT = bug ? 44 : 45; // bug=true: T ≥ 45 → INVALID
  if (T === 0) hits.push(['INVALID', 'R4 T=0']);
  else if (T > maxT) hits.push(['INVALID', `R4 T=${T} > ${maxT}`]);

  // G7 เลือกสถานะที่สำคัญที่สุด · reasons = กติกาที่ทำให้ได้สถานะนั้น
  const status = hits.reduce((s, [h]) => (RANK[h] > RANK[s] ? h : s), 'OK');
  return { status, reasons: hits.filter(([h]) => h === status).map(([, r]) => r) };
}

// files [{name, size}] -> null (ผ่าน) | ข้อความเหตุผลที่ปฏิเสธทั้งชุด
export function validateBatch(files, urgent, { bug = false } = {}) {
  const n = Array.isArray(files) ? files.length : 0;
  if (n < 1 || n > MAX_FILES) return `G1: ชุดต้องมี 1–${MAX_FILES} รายการ (ได้ ${n})`;
  for (const f of files) {
    if (!/\.(jpe?g|png)$/i.test(f?.name || '')) return `G2: รับเฉพาะ JPG หรือ PNG (${f?.name})`;
    if (!Number.isInteger(f.size) || f.size > MAX_BYTES) return `G2: ไฟล์เกิน 5 MB (${f.name})`;
  }
  const maxUrgent = bug ? MAX_URGENT + 1 : MAX_URGENT;
  if (urgent && n > maxUrgent) return `G3: ชุดด่วนมีได้ไม่เกิน ${maxUrgent} รายการ (ได้ ${n})`;
  return null;
}

// G6: P = ปกติที่ QUEUED+PROCESSING · n = ขนาดชุดปกติใหม่ -> null (รับ) | Retry-After วินาที
export function retryAfter(P, n) {
  const over = P + n - MAX_PENDING;
  if (over <= 0) return null;
  return Math.max(60, Math.ceil(over / 8) * 60);
}

// G9: OK ÷ (OK+WARN+ALERT) × 100 ปัดครึ่งขึ้น 1 ตำแหน่ง -> "90.0" | "NA"
export function okRate(ok, warn, alert) {
  const d = ok + warn + alert;
  if (d === 0) return 'NA';
  const tenths = Math.floor((ok * 2000 + d) / (2 * d)); // round(ok*1000/d) แบบจำนวนเต็ม
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

// G10: แดงเมื่อ < 60.0 (แปลงเป็นหน่วย 0.1 แล้วเทียบจำนวนเต็ม)
export function isRed(okRateText) {
  const m = /^(\d+)\.(\d)$/.exec(String(okRateText));
  if (!m) return false; // "NA" ไม่แดง
  return Number(m[1]) * 10 + Number(m[2]) < RED_BELOW_TENTHS;
}

// G8: เหตุผล ≥ 10 ตัวอักษร (นับ code point หลังตัดช่องว่างหัวท้าย)
export function validReason(text) {
  return typeof text === 'string' && [...text.trim()].length >= 10;
}

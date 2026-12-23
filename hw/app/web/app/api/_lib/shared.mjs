// ส่วนกลางของ route ใน app/api: ธุรกรรมรับงานเข้า Outbox (G6) และตัวเลขรายงาน (G9–G11)
import { pool } from '../../../lib/db.mjs';
import { retryAfter, okRate, isRed } from '../../../lib/rules.mjs';
import { json } from '../../../lib/auth.mjs';

export const G6_LOCK = 3430006; // advisory lock เดียวกันทุกคำขอส่งงาน
export const UNITS = ['U1', 'U2'];
export const mimeOf = (name) => (/\.png$/i.test(name) ? 'image/png' : 'image/jpeg');

// เปิดธุรกรรม → ถือ advisory lock → ชุดปกตินับ P และตรวจ P + n ≤ 200 → insert(c)
// เกินเพดาน throw 429 + Retry-After โดยไม่บันทึกอะไร · ด่วนไม่นับและไม่ถูกปฏิเสธ
export async function withQueueSlot(n, urgent, insert) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [G6_LOCK]);
    if (!urgent) {
      const { rows: [{ p }] } = await c.query(
        "SELECT count(*)::int AS p FROM items WHERE urgent = false AND status IN ('QUEUED', 'PROCESSING')");
      const wait = retryAfter(p, n);
      if (wait !== null) {
        await c.query('ROLLBACK');
        throw json({ error: `G6: คิวงานปกติเต็ม (รออยู่ ${p} + ส่งใหม่ ${n} > 200)`, retryAfter: wait },
          429, { 'Retry-After': String(wait) });
      }
    }
    const out = await insert(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export function bangkokToday() {
  return new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
}

// ?date=YYYY-MM-DD (ค่าว่าง = วันนี้ตามเวลาไทย) · รูปแบบผิด throw 400
export function reportDate(req) {
  const d = new URL(req.url).searchParams.get('date') || bangkokToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) throw json({ error: 'date ต้องเป็น YYYY-MM-DD' }, 400);
  return d;
}

// แถวของ U1 U2 เสมอ · นับสถานะหลังแก้ · วันตาม Asia/Bangkok
export async function reportRows(date) {
  const { rows } = await pool.query(
    `SELECT unit, count(*)::int AS total,
       count(*) FILTER (WHERE status = 'OK')::int AS ok,
       count(*) FILTER (WHERE status = 'WARN')::int AS warn,
       count(*) FILTER (WHERE status = 'ALERT')::int AS alert,
       count(*) FILTER (WHERE status = 'INVALID')::int AS invalid,
       count(*) FILTER (WHERE status = 'ERROR')::int AS error
     FROM items WHERE (created_at AT TIME ZONE 'Asia/Bangkok')::date = $1::date
     GROUP BY unit`, [date]);
  return UNITS.map((unit) => {
    const r = rows.find((x) => x.unit === unit) || { total: 0, ok: 0, warn: 0, alert: 0, invalid: 0, error: 0 };
    const ok_rate = okRate(r.ok, r.warn, r.alert);
    return { date, unit, total: r.total, ok: r.ok, warn: r.warn, alert: r.alert,
      invalid: r.invalid, error: r.error, ok_rate, red: isRed(ok_rate) };
  });
}

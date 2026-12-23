import { json, requireRole, route } from '../../../../../lib/auth.mjs';
import { pool } from '../../../../../lib/db.mjs';
import { validReason } from '../../../../../lib/rules.mjs';

export const dynamic = 'force-dynamic';

const TARGETS = ['OK', 'WARN', 'ALERT', 'INVALID'];
const FINAL = [...TARGETS, 'ERROR'];

// G8: ผู้ตรวจทานเท่านั้น · เหตุผล ≥ 10 ตัวอักษร · original_status คงเดิม · เก็บประวัติใน overrides
export const POST = route(async (req, ctx) => {
  const user = await requireRole('reviewer');
  const id = Number((await ctx.params).id);
  const body = await req.json().catch(() => ({}));
  if (!Number.isInteger(id)) return json({ error: 'id ไม่ถูกต้อง' }, 400);
  if (!TARGETS.includes(body.status)) return json({ error: `สถานะใหม่ต้องเป็น ${TARGETS.join(' ')}` }, 400);
  if (!validReason(body.reason)) return json({ error: 'G8: เหตุผลต้องมีอย่างน้อย 10 ตัวอักษร' }, 400);

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows: [it] } = await c.query('SELECT id, status FROM items WHERE id = $1 FOR UPDATE', [id]);
    if (!it) { await c.query('ROLLBACK'); return json({ error: 'ไม่พบรายการ' }, 404); }
    if (!FINAL.includes(it.status)) { await c.query('ROLLBACK'); return json({ error: 'รายการยังประมวลผลไม่เสร็จ' }, 409); }
    await c.query(
      'INSERT INTO overrides (item_id, from_status, to_status, reason, by_user, at) VALUES ($1, $2, $3, $4, $5, now())',
      [id, it.status, body.status, body.reason.trim(), user.username]);
    await c.query('UPDATE items SET status = $2 WHERE id = $1', [id, body.status]);
    await c.query('COMMIT');
    return json({ id, from_status: it.status, status: body.status });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
});

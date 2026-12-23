import { json, requireRole, route } from '../../../../../lib/auth.mjs';
import { pool } from '../../../../../lib/db.mjs';
import { withQueueSlot } from '../../../_lib/shared.mjs';

export const dynamic = 'force-dynamic';

// ผู้ส่งงานส่งรายการ ERROR ของหน่วยงานตัวเองใหม่ → รายการใหม่ QUEUED (ไฟล์เดิม · ด่วนเท่าเดิม) · ผ่าน G6
export const POST = route(async (req, ctx) => {
  const user = await requireRole('staff');
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return json({ error: 'id ไม่ถูกต้อง' }, 400);
  const { rows: [it] } = await pool.query('SELECT id, batch_id, name, unit, urgent, status FROM items WHERE id = $1', [id]);
  if (!it || it.unit !== user.unit) return json({ error: 'ไม่พบรายการ' }, 404);
  if (it.status !== 'ERROR') return json({ error: 'ส่งใหม่ได้เฉพาะรายการ ERROR' }, 409);

  const newId = await withQueueSlot(1, it.urgent, async (c) => {
    const { rows: [n] } = await c.query(
      `INSERT INTO items (batch_id, name, unit, urgent, status, attempts)
       VALUES ($1, $2, $3, $4, 'QUEUED', 0) RETURNING id`, [it.batch_id, it.name, it.unit, it.urgent]);
    await c.query('INSERT INTO item_files (item_id, mime, data) SELECT $1, mime, data FROM item_files WHERE item_id = $2',
      [n.id, id]);
    return Number(n.id);
  });
  return json({ id: newId, from_id: id }, 201);
});

import { bugMode, json, requireRole, route } from '../../../lib/auth.mjs';
import { validateBatch } from '../../../lib/rules.mjs';
import { mimeOf, withQueueSlot } from '../_lib/shared.mjs';

export const dynamic = 'force-dynamic';

// multipart: files (หลายไฟล์) + urgent · ตรวจ G1–G3 ทั้งชุดก่อน แล้ว G6 + INSERT ในธุรกรรมเดียว
export const POST = route(async (req) => {
  const user = await requireRole('staff');
  const form = await req.formData().catch(() => null);
  if (!form) return json({ error: 'ต้องส่งแบบ multipart/form-data' }, 400);

  const files = form.getAll('files');
  const urgent = ['true', '1', 'on'].includes(String(form.get('urgent') || '').toLowerCase());
  const meta = files.map((f) => (typeof f === 'string' ? { name: '', size: NaN } : { name: f.name, size: f.size }));
  const err = validateBatch(meta, urgent, { bug: bugMode() });
  if (err) return json({ error: err }, 400);

  const datas = await Promise.all(files.map(async (f) => Buffer.from(await f.arrayBuffer())));
  const ids = await withQueueSlot(files.length, urgent, async (c) => {
    const { rows: [b] } = await c.query(
      'INSERT INTO batches (user_id, unit, urgent) VALUES ($1, $2, $3) RETURNING id', [user.id, user.unit, urgent]);
    const out = [];
    for (const [i, f] of files.entries()) {
      const { rows: [it] } = await c.query(
        `INSERT INTO items (batch_id, name, unit, urgent, status, attempts)
         VALUES ($1, $2, $3, $4, 'QUEUED', 0) RETURNING id`, [b.id, f.name, user.unit, urgent]);
      await c.query('INSERT INTO item_files (item_id, mime, data) VALUES ($1, $2, $3)', [it.id, mimeOf(f.name), datas[i]]);
      out.push(Number(it.id));
    }
    return { batchId: Number(b.id), ids: out };
  });
  return json({ batch_id: ids.batchId, item_ids: ids.ids, urgent }, 201);
});

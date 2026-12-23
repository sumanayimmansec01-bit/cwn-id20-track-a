import { bugMode, json, requireRole, route } from '../../../lib/auth.mjs';
import { pool } from '../../../lib/db.mjs';
import { computeStatus } from '../../../lib/rules.mjs';

export const dynamic = 'force-dynamic';

const RULED = ['OK', 'WARN', 'ALERT', 'INVALID'];

// ทุกรายการที่มีสิทธิ์เห็นในครั้งเดียว (ไม่แบ่งหน้า) ใหม่อยู่บน · ผู้ส่งงานเห็นเฉพาะหน่วยงานตัวเอง
export const GET = route(async () => {
  const user = await requireRole('staff', 'reviewer');
  const mine = user.role === 'staff';
  const { rows } = await pool.query(
    `SELECT i.id, i.batch_id, i.name, i.unit, i.urgent, i.status, i.original_status, i.seq, i.attempts,
            i.upstream, i.request_id, i.answer, i.error, i.created_at, i.finished_at,
            CASE WHEN o.id IS NULL THEN NULL ELSE json_build_object(
              'from_status', o.from_status, 'to_status', o.to_status, 'reason', o.reason,
              'by_user', o.by_user, 'at', o.at) END AS last_override
     FROM items i
     LEFT JOIN LATERAL (SELECT * FROM overrides WHERE item_id = i.id ORDER BY id DESC LIMIT 1) o ON true
     ${mine ? 'WHERE i.unit = $1' : ''}
     ORDER BY i.id DESC`, mine ? [user.unit] : []);
  const items = rows.map((r) => ({
    ...r,
    id: Number(r.id),
    batch_id: Number(r.batch_id),
    reasons: RULED.includes(r.original_status) ? computeStatus(r.answer, { bug: bugMode() }).reasons : [],
  }));
  return json({ items });
});

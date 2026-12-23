import { json, route, testGate } from '../../../../lib/auth.mjs';
import { pool } from '../../../../lib/db.mjs';

export const dynamic = 'force-dynamic';

// body {"paused": true|false} · มีผลก่อนการหยิบครั้งถัดไป
export const POST = route(async (req) => {
  testGate(req);
  const body = await req.json().catch(() => ({}));
  if (typeof body.paused !== 'boolean') return json({ error: 'body ต้องเป็น {"paused": true|false}' }, 400);
  await pool.query(
    `INSERT INTO dispatcher_state (id, paused, next_seq, urgent_streak) VALUES (1, $1, 0, 0)
     ON CONFLICT (id) DO UPDATE SET paused = EXCLUDED.paused`, [body.paused]);
  return json({ paused: body.paused });
});

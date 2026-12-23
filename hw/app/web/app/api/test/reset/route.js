import { json, route, testGate } from '../../../../lib/auth.mjs';
import { pool } from '../../../../lib/db.mjs';

export const dynamic = 'force-dynamic';

// ล้างรายการ ผล สถิติ · seq กลับเป็น 0 · เปิด Dispatcher · คงบัญชีผู้ใช้
export const POST = route(async (req) => {
  testGate(req);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT id FROM dispatcher_state WHERE id = 1 FOR UPDATE'); // กันการหยิบระหว่างล้าง
    await c.query('DELETE FROM overrides');
    await c.query('DELETE FROM item_files');
    await c.query('DELETE FROM items');
    await c.query('DELETE FROM batches');
    await c.query('DELETE FROM upstream_stats');
    await c.query(
      `INSERT INTO dispatcher_state (id, paused, next_seq, urgent_streak) VALUES (1, false, 0, 0)
       ON CONFLICT (id) DO UPDATE SET paused = false, next_seq = 0, urgent_streak = 0`);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  return json({ ok: true });
});

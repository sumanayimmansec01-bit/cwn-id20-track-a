import { pool } from '../../../lib/db.mjs';

export const dynamic = 'force-dynamic';

// 200 {"status":"ok"} เมื่อฐานข้อมูลตอบ
export async function GET() {
  try {
    await pool.query('SELECT 1');
    return Response.json({ status: 'ok' });
  } catch (e) {
    return Response.json({ status: 'error', error: e.message }, { status: 503 });
  }
}

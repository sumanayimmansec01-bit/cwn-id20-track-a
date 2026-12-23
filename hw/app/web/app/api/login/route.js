import { pool } from '../../../lib/db.mjs';
import { json, makeToken, route, sessionCookie, verifyPassword } from '../../../lib/auth.mjs';

export const dynamic = 'force-dynamic';

// body {username, password} → ตั้ง cookie ลงนาม · ผิด 401
export const POST = route(async (req) => {
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const { rows: [u] } = await pool.query(
    'SELECT id, username, password_hash, role, unit FROM users WHERE username = $1', [username]);
  if (!u || !verifyPassword(String(body.password || ''), u.password_hash)) {
    return json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }, 401);
  }
  const user = { id: Number(u.id), username: u.username, role: u.role, unit: u.unit };
  return json({ user }, 200, { 'Set-Cookie': sessionCookie(makeToken(user)) });
});

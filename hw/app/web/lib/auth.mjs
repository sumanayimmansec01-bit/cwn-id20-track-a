// สิทธิ์ฝั่ง server (G12): cookie ลงนาม HMAC-SHA256 · getUser() · requireRole(...roles)
// รวม helper เล็ก ๆ ที่ทุก route ใน app/api ใช้ร่วมกัน: json() · route() · testGate()
import crypto from 'node:crypto';
import { cookies } from 'next/headers.js'; // .js ให้ Node ESM (unit test) โหลดได้ด้วย

export const COOKIE = 'cc_session';
const MAX_AGE = 12 * 60 * 60; // วินาที

// ไม่มี SESSION_SECRET ใน .env → สุ่มต่อ process (เปิดใหม่ต้องล็อกอินใหม่) · ไม่มี key ใน repo
const SECRET = process.env.SESSION_SECRET
  || (globalThis.__ccSessionSecret ??= crypto.randomBytes(32).toString('hex'));

const b64 = (s) => Buffer.from(s).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

// {id, username, role, unit} -> ค่าของ cookie "payload.sig"
export function makeToken(user, now = Date.now()) {
  const { id, username, role, unit = null } = user;
  const data = b64(JSON.stringify({ id, username, role, unit, exp: Math.floor(now / 1000) + MAX_AGE }));
  return `${data}.${sign(data)}`;
}

// ค่าของ cookie -> user | null (ลายเซ็นผิดหรือหมดอายุ = null)
export function readToken(token, now = Date.now()) {
  const [data, sig] = String(token || '').split('.');
  if (!data || !sig) return null;
  const want = Buffer.from(sign(data));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const u = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return u.exp > now / 1000 ? { id: u.id, username: u.username, role: u.role, unit: u.unit } : null;
  } catch { return null; }
}

// รหัสผ่าน: "scrypt$<salt hex>$<hash hex>" (seedUsers ใช้ hashPassword ตัวนี้ได้)
export function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return `scrypt$${salt}$${crypto.scryptSync(String(pw), salt, 32).toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [kind, salt, hex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hex) return false;
  const want = Buffer.from(hex, 'hex');
  const got = crypto.scryptSync(String(pw), salt, want.length);
  return crypto.timingSafeEqual(want, got);
}

// ค่า header Set-Cookie · token ว่าง = ลบ cookie
export function sessionCookie(token) {
  const parts = [`${COOKIE}=${token || ''}`, 'Path=/', `Max-Age=${token ? MAX_AGE : 0}`, 'HttpOnly', 'SameSite=Lax'];
  if (process.env.COOKIE_SECURE === '1') parts.push('Secure');
  return parts.join('; ');
}

export async function getUser() {
  const jar = await cookies();
  return readToken(jar.get(COOKIE)?.value);
}

export const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });

// ไม่ล็อกอิน → 401 · บทบาทไม่ตรง → 403 (throw Response ให้ route() ส่งกลับ)
export async function requireRole(...roles) {
  const user = await getUser();
  if (!user) throw json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (roles.length && !roles.includes(user.role)) throw json({ error: 'ไม่มีสิทธิ์ใช้งานส่วนนี้' }, 403);
  return user;
}

// ห่อ handler: Response ที่ถูก throw = คำตอบ · error อื่น = 500 พร้อมล็อก
export function route(fn) {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof Response) return e;
      console.error('[api]', req.method, new URL(req.url).pathname, e);
      return json({ error: 'เกิดข้อผิดพลาดในเซิร์ฟเวอร์' }, 500);
    }
  };
}

// API ทดสอบ: ต้องมี ENABLE_TEST_API=1 และ X-Test-Key ตรง TEST_KEY
export function testGate(req) {
  if (process.env.ENABLE_TEST_API !== '1') throw json({ error: 'not found' }, 404);
  const key = req.headers.get('x-test-key') || '';
  const want = process.env.TEST_KEY || '';
  if (!want || key !== want) throw json({ error: 'X-Test-Key ไม่ถูกต้อง' }, 403);
}

export const bugMode = () => process.env.BUG_MODE === '1';

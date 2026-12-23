import { json, sessionCookie } from '../../../lib/auth.mjs';

export const dynamic = 'force-dynamic';

export async function POST() {
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('') });
}

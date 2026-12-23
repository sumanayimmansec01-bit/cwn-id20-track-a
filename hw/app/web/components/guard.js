// ตรวจสิทธิ์ฝั่ง server ของหน้าเว็บ · ไม่มีสิทธิ์ → พากลับ /login (G12)
import { redirect } from 'next/navigation';
import { getUser } from '../lib/auth.mjs';

export const HOME = { staff: '/submit', reviewer: '/results', admin: '/telemetry' };

export async function currentUser() {
  try { return (await getUser()) || null; } catch { return null; }
}

export async function requirePage(...roles) {
  const user = await currentUser();
  if (!user || !roles.includes(user.role)) redirect('/login');
  return user;
}

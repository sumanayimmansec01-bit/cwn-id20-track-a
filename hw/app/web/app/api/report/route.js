import { json, requireRole, route } from '../../../lib/auth.mjs';
import { reportDate, reportRows } from '../_lib/shared.mjs';

export const dynamic = 'force-dynamic';

// รายงานรายวัน (ผู้ตรวจทาน) · มีแถว U1 U2 เสมอ
export const GET = route(async (req) => {
  await requireRole('reviewer');
  const date = reportDate(req);
  return json({ date, rows: await reportRows(date) });
});

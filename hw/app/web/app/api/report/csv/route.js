import { requireRole, route } from '../../../../lib/auth.mjs';
import { reportDate, reportRows } from '../../_lib/shared.mjs';

export const dynamic = 'force-dynamic';

const COLS = ['date', 'unit', 'total', 'ok', 'warn', 'alert', 'invalid', 'error', 'ok_rate']; // G11

// CSV ไม่มี BOM · ตัวเลขชุดเดียวกับ /api/report
export const GET = route(async (req) => {
  await requireRole('reviewer');
  const date = reportDate(req);
  const rows = await reportRows(date);
  const body = [COLS.join(','), ...rows.map((r) => COLS.map((k) => r[k]).join(','))].join('\n') + '\n';
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="report-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
});

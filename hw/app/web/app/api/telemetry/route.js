import { json, requireRole, route } from '../../../lib/auth.mjs';
import { pool } from '../../../lib/db.mjs';

export const dynamic = 'force-dynamic';

const SILENT_MS = 30_000;

// โหมด GPU: นับจาก nginx_access.log บนเครื่องที่เช่า (ai/serve/telemetry.py) จึงเห็นคำขอของ loadgen ด้วย
async function upstreamStats() {
  const url = process.env.AI_MODE === 'gpu' && process.env.UPSTREAM_STATS_URL;
  if (!url) return pool.query('SELECT upstream, count, last_ok, last_seen FROM upstream_stats ORDER BY upstream');
  const rows = await (await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) })).json();
  return { rows: rows.map((r) => ({ ...r, last_seen: r.last_seen ? new Date(r.last_seen * 1000) : null })) };
}

// คิวที่ค้าง + upstream · down เมื่อคำขอล่าสุดล้มเหลว หรือเงียบเกิน 30 วินาทีขณะที่ตัวอื่นยังตอบ
export const GET = route(async () => {
  await requireRole('admin');
  const [{ rows: [q] }, { rows: ups }, { rows: [st] }] = await Promise.all([
    pool.query(`SELECT count(*) FILTER (WHERE NOT urgent)::int AS pending,
                       count(*) FILTER (WHERE urgent)::int AS urgent_pending
                FROM items WHERE status IN ('QUEUED', 'PROCESSING')`),
    upstreamStats(),
    pool.query('SELECT paused FROM dispatcher_state WHERE id = 1'),
  ]);
  const now = Date.now();
  const fresh = (u) => u.last_ok && u.last_seen && now - new Date(u.last_seen) <= SILENT_MS;
  const anyFresh = ups.some(fresh);
  const upstreams = ups.map((u) => ({
    upstream: u.upstream,
    count: u.count,
    last_ok: u.last_ok,
    last_seen: u.last_seen,
    state: !u.last_ok || (anyFresh && !fresh(u)) ? 'down' : 'up',
  }));
  return json({ pending: q.pending, urgent_pending: q.urgent_pending, paused: !!st?.paused, upstreams });
});

// Dispatcher (DESIGN §6): worker 8 ตัวใน process ของ web หยิบงานจาก Outbox ตาม G4 แล้วลองซ้ำตาม G5
import { pool } from './db.mjs';
import { callAI } from './ai.mjs';
import { computeStatus } from './rules.mjs';

export const WORKERS = 8;
export const MAX_ATTEMPTS = 3;   // G5
export const URGENT_RUN = 4;     // G4: ด่วนติดกันได้ไม่เกิน 4 เมื่อมีปกติรอ
const IDLE_MS = 250;
const BUG = () => process.env.BUG_MODE === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// G5: เปิดระบบใหม่ → คืน PROCESSING ที่ค้างเป็น QUEUED (ไม่ล้าง attempts และ seq)
export async function recover(db = pool) {
  await db.query(
    'INSERT INTO dispatcher_state (id, paused, next_seq, urgent_streak) VALUES (1, false, 0, 0) ON CONFLICT (id) DO NOTHING');
  const r = await db.query("UPDATE items SET status = 'QUEUED' WHERE status = 'PROCESSING'");
  return r.rowCount;
}

const firstQueued = (c, urgent) => c.query(
  "SELECT id, seq FROM items WHERE status = 'QUEUED' AND urgent = $1 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
  [urgent]);

// G4: หยิบ 1 รายการ → {id, name, seq, attempts} | null (หยุดอยู่หรือไม่มีงาน)
export async function claim() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const { rows: [st] } = await c.query(
      'SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1 FOR UPDATE');
    if (!st || st.paused) { await c.query('COMMIT'); return null; }

    const [u] = (await firstQueued(c, true)).rows;
    const [n] = (await firstQueued(c, false)).rows;
    const pickUrgent = !!u && (st.urgent_streak < URGENT_RUN || !n);
    const item = pickUrgent ? u : n;
    if (!item) { await c.query('COMMIT'); return null; }

    // seq = next_seq + 1 ในธุรกรรมเดียวกัน · รายการที่กู้คืนมาแล้วมี seq อยู่ใช้ค่าเดิม
    const seq = item.seq ?? st.next_seq + 1;
    await c.query(
      'UPDATE dispatcher_state SET next_seq = GREATEST(next_seq, $1), urgent_streak = $2 WHERE id = 1',
      [seq, pickUrgent ? st.urgent_streak + 1 : 0]);
    const { rows: [got] } = await c.query(
      "UPDATE items SET status = 'PROCESSING', seq = $2 WHERE id = $1 RETURNING id, name, seq, attempts",
      [item.id, seq]);
    await c.query('COMMIT');
    return got;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

// X-Upstream "a, b, c": ตัวก่อนหน้า = ล้มเหลว · ตัวท้าย = ผู้ตอบจริง (ok ตามผลของคำขอ)
export function parseUpstreams(header) {
  return String(header || '').split(/\s*,\s*|\s+:\s+/).map((s) => s.trim()).filter(Boolean);
}

export async function recordUpstream(header, ok) {
  const addrs = parseUpstreams(header);
  for (const [i, addr] of addrs.entries()) {
    const last = i === addrs.length - 1;
    await pool.query(
      `INSERT INTO upstream_stats (upstream, count, last_ok, last_seen) VALUES ($1, $2, $3, now())
       ON CONFLICT (upstream) DO UPDATE SET count = upstream_stats.count + $2,
         last_ok = EXCLUDED.last_ok, last_seen = now()`,
      [addr, last ? 1 : 0, last ? ok : false]);
  }
}

// G5: worker ถือรายการเดิม ส่งรวมไม่เกิน 3 ครั้ง · บันทึก attempts ก่อนส่งทุกครั้ง · seq ไม่เปลี่ยน
export async function processItem(item) {
  const { rows: [file] } = await pool.query('SELECT mime, data FROM item_files WHERE item_id = $1', [item.id]);
  let lastErr = file ? null : new Error('ไม่พบไฟล์ภาพของรายการ');
  let requestId = null, upstream = null;

  while (file) {
    const { rows: [a] } = await pool.query(
      `UPDATE items SET attempts = attempts + 1
       WHERE id = $1 AND status = 'PROCESSING' AND attempts < $2 RETURNING attempts`,
      [item.id, MAX_ATTEMPTS]);
    if (!a) break; // ครบ 3 ครั้งแล้ว (เช่นกู้คืนมา) หรือรายการถูกลบ/เปลี่ยนไป

    try {
      const res = await callAI({ name: item.name, mime: file.mime, data: file.data, attempt: a.attempts });
      await recordUpstream(res.upstream, true);
      const { status } = computeStatus(res.answer, { bug: BUG() });
      await pool.query(
        `UPDATE items SET status = $2, original_status = $2, raw = $3, answer = $4, request_id = $5,
           upstream = $6, error = NULL, finished_at = now() WHERE id = $1 AND status = 'PROCESSING'`,
        [item.id, status, JSON.stringify(res.raw ?? null), JSON.stringify(res.answer ?? null),
         res.requestId ?? null, res.upstream ?? null]);
      return status;
    } catch (e) {
      lastErr = e;
      requestId = e.requestId ?? requestId;
      upstream = e.upstream ?? upstream;
      await recordUpstream(e.upstream, false);
      await pool.query('UPDATE items SET error = $2, request_id = $3, upstream = $4 WHERE id = $1',
        [item.id, String(e.message).slice(0, 500), requestId, upstream]);
    }
  }

  await pool.query(
    `UPDATE items SET status = 'ERROR', original_status = 'ERROR', error = COALESCE($2, error),
       finished_at = now() WHERE id = $1 AND status = 'PROCESSING'`,
    [item.id, lastErr ? String(lastErr.message).slice(0, 500) : null]);
  return 'ERROR';
}

async function workerLoop(n, state) {
  while (!state.stopped) {
    try {
      const item = await claim();
      if (!item) { await sleep(IDLE_MS); continue; }
      await processItem(item);
    } catch (e) {
      console.error(`[dispatcher#${n}]`, e.message);
      await sleep(2000);
    }
  }
}

// เรียกจาก instrumentation.js (หลัง migrate) · เรียกซ้ำได้ ไม่สร้าง worker ซ้ำ
export async function startDispatcher() {
  if (globalThis.__coolerDispatcher) return globalThis.__coolerDispatcher;
  const state = { stopped: false, workers: [] };
  globalThis.__coolerDispatcher = state;
  for (;;) {
    try { const n = await recover(); if (n) console.log(`[dispatcher] กู้คืน ${n} รายการ PROCESSING → QUEUED`); break; }
    catch (e) { console.error('[dispatcher] recover:', e.message); await sleep(2000); }
  }
  state.workers = Array.from({ length: WORKERS }, (_, i) => workerLoop(i + 1, state));
  console.log(`[dispatcher] เริ่ม worker ${WORKERS} ตัว`);
  return state;
}

export async function stopDispatcher() {
  const s = globalThis.__coolerDispatcher;
  if (!s) return;
  s.stopped = true;
  await Promise.all(s.workers);
  globalThis.__coolerDispatcher = null;
}

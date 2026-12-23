// ฐานข้อมูล (DESIGN §2): pool ของ pg · migrate() สร้างตาราง · seedUsers() บัญชีทดสอบ (DESIGN §7.2)
import pg from 'pg';
import { hashPassword } from './auth.mjs';

const g = globalThis;
export const pool = g.__ccPool ??= new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://coolercheck:coolercheck@localhost:5432/coolercheck',
  max: 20,
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id bigserial PRIMARY KEY,
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('staff', 'reviewer', 'admin')),
  unit text CHECK (unit IN ('U1', 'U2'))
);
CREATE TABLE IF NOT EXISTS batches (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users(id),
  unit text NOT NULL,
  urgent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS items (
  id bigserial PRIMARY KEY,
  batch_id bigint NOT NULL REFERENCES batches(id),
  name text NOT NULL,
  unit text NOT NULL,
  urgent boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'QUEUED',
  original_status text,
  seq int,
  attempts int NOT NULL DEFAULT 0,
  upstream text,
  request_id text,
  raw jsonb,
  answer jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS items_queued ON items (urgent, id) WHERE status = 'QUEUED';
CREATE INDEX IF NOT EXISTS items_unit ON items (unit, id);
CREATE TABLE IF NOT EXISTS item_files (
  item_id bigint PRIMARY KEY REFERENCES items(id),
  mime text NOT NULL,
  data bytea NOT NULL
);
CREATE TABLE IF NOT EXISTS overrides (
  id bigserial PRIMARY KEY,
  item_id bigint NOT NULL REFERENCES items(id),
  from_status text NOT NULL,
  to_status text NOT NULL,
  reason text NOT NULL,
  by_user text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dispatcher_state (
  id int PRIMARY KEY CHECK (id = 1),
  paused boolean NOT NULL DEFAULT false,
  next_seq int NOT NULL DEFAULT 0,
  urgent_streak int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS upstream_stats (
  upstream text PRIMARY KEY,
  count int NOT NULL DEFAULT 0,
  last_ok boolean,
  last_seen timestamptz
);
INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
`;

export async function migrate() {
  await pool.query(SCHEMA);
}

export const USERS = [
  { username: 'staff1', role: 'staff', unit: 'U1' },     // เขตเหนือ
  { username: 'staff2', role: 'staff', unit: 'U2' },     // เขตใต้
  { username: 'reviewer1', role: 'reviewer', unit: null },
  { username: 'admin1', role: 'admin', unit: null },
];

// โหมดจำลองใช้ Hw-test-pass · โหมด GPU ใช้ SEED_PASSWORD (ไม่ตั้งไว้ = ไม่สร้าง/ไม่เปลี่ยนรหัสผ่าน)
export function seedPassword(env = process.env) {
  if ((env.AI_MODE || 'mock') === 'mock') return 'Hw-test-pass';
  return env.SEED_PASSWORD || null;
}

export async function seedUsers() {
  const pw = seedPassword();
  if (!pw) { console.error('[init] AI_MODE=gpu แต่ไม่ได้ตั้ง SEED_PASSWORD จึงไม่สร้างบัญชีทดสอบ'); return; }
  for (const u of USERS) {
    await pool.query(
      `INSERT INTO users (username, password_hash, role, unit) VALUES ($1, $2, $3, $4)
       ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role, unit = EXCLUDED.unit`,
      [u.username, hashPassword(pw), u.role, u.unit]);
  }
}

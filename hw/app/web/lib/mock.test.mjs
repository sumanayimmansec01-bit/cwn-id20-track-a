// node --test web/lib/mock.test.mjs · เปิด mock-ai จริงแล้วเรียกผ่าน callAI → computeStatus ด้วยชื่อไฟล์ค่าขอบ (docs/TEST-DATA.md)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { callAI, toAnswer } from './ai.mjs';
import { computeStatus } from './rules.mjs';

const SERVER = fileURLToPath(new URL('../../mock-ai/server.mjs', import.meta.url));
const PORT = 18000 + (process.pid % 1000);
let proc;

before(async () => {
  proc = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(PORT), MOCK_DELAY_MS: '0' }, stdio: 'ignore' });
  process.env.AI_BASE_URL = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/health`)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('mock-ai ไม่เปิด');
});
after(() => proc?.kill());

const call = (name, attempt = 1, data = Buffer.from('not really a jpeg')) =>
  callAI({ name, mime: 'image/jpeg', data, attempt });

const CASES = [
  ['a7_f6_s6.jpg', 'WARN'], ['a8_f6_s6.jpg', 'OK'], ['a9_f6_s6.jpg', 'OK'],
  ['a3_f3_s3.jpg', 'ALERT'], ['a4_f3_s3.jpg', 'WARN'], ['a5_f3_s3.jpg', 'WARN'],
  ['a12_f12_s0.jpg', 'ALERT'], ['a12_f12_s1.jpg', 'WARN'], ['a12_f12_s2.jpg', 'WARN'],
  ['a12_f12_s3.jpg', 'OK'], ['a12_f12_s4.jpg', 'OK'],
  ['a20_f18_s6.jpg', 'OK'], ['a20_f19_s6.jpg', 'OK'], ['a20_f20_s6.jpg', 'INVALID'],
  ['a0_f0_s0.jpg', 'INVALID'], ['a1_f0_s0.jpg', 'ALERT'], ['a1_f1_s0.jpg', 'ALERT'],
  ['a30_f15_s1.jpg', 'INVALID'], ['cooler.jpg', 'OK'], ['a9_f7_s5_a.jpg', 'OK'],
];

for (const [name, want] of CASES) {
  test(`mock → rules: ${name} → ${want}`, async () => {
    const r = await call(name);
    assert.equal(computeStatus(r.answer, { bug: false }).status, want);
  });
}

test('ชื่อไม่ตรงรูปแบบ = a8_f8_s8 · ไบต์ที่ไม่ใช่ภาพไม่ทำให้ผิดพลาด', async () => {
  assert.deepEqual((await call('cooler.jpg')).answer, { cola: 8, fanta: 8, sprite: 8 });
  assert.deepEqual((await call('xa9_f7_s5.jpg')).answer, { cola: 8, fanta: 8, sprite: 8 });
  assert.deepEqual((await call('ภาพตู้ a9.png', 1, Buffer.alloc(0))).answer, { cola: 8, fanta: 8, sprite: 8 });
});

test('fail2: ครั้งที่ 1–2 ได้ 500 · ครั้งที่ 3 ได้ผล', async () => {
  await assert.rejects(call('a9_f7_s5_fail2.jpg', 1), /HTTP 500/);
  await assert.rejects(call('a9_f7_s5_fail2.jpg', 2), /HTTP 500/);
  assert.deepEqual((await call('a9_f7_s5_fail2.jpg', 3)).answer, { cola: 9, fanta: 7, sprite: 5 });
});

test('poison: 500 ทุกครั้ง', async () => {
  for (const a of [1, 2, 3]) await assert.rejects(call('a9_f7_s5_poison.jpg', a), /HTTP 500/);
});

test('เชื่อมต่อไม่ได้ → throw พร้อม requestId/upstream = null', async () => {
  const saved = process.env.AI_BASE_URL;
  process.env.AI_BASE_URL = 'http://127.0.0.1:1';
  try {
    await assert.rejects(call('a1_f1_s1.jpg'), (e) => e.requestId === null && e.upstream === null);
  } finally { process.env.AI_BASE_URL = saved; }
});

test('toAnswer นับเฉพาะ conf ≥ conf_threshold (เทียบหน่วย 1e-4)', () => {
  const raw = { conf_threshold: 0.25, boxes: [
    { cls: 'coca-cola', conf: 0.25 }, { cls: 'coca-cola', conf: 0.2499 }, { cls: 'fanta', conf: 0.9 },
    { cls: 'sprite', conf: 0.1 }, { cls: 'other', conf: 0.99 },
  ] };
  assert.deepEqual(toAnswer(raw), { cola: 1, fanta: 1, sprite: 0 });
  assert.throws(() => toAnswer({}), /boxes/);
});

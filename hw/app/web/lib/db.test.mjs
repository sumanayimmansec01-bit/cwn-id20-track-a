// node --test web/lib/db.test.mjs · ส่วนที่ไม่ต้องต่อฐานข้อมูล
import test from 'node:test';
import assert from 'node:assert/strict';
import { USERS, seedPassword } from './db.mjs';
import { verifyPassword, hashPassword } from './auth.mjs';

test('บัญชีทดสอบตาม DESIGN 7.2', () => {
  assert.deepEqual(USERS.map((u) => [u.username, u.role, u.unit]), [
    ['staff1', 'staff', 'U1'], ['staff2', 'staff', 'U2'], ['reviewer1', 'reviewer', null], ['admin1', 'admin', null]]);
});

test('รหัสผ่าน: mock = Hw-test-pass · gpu = SEED_PASSWORD', () => {
  assert.equal(seedPassword({ AI_MODE: 'mock', SEED_PASSWORD: 'x' }), 'Hw-test-pass');
  assert.equal(seedPassword({}), 'Hw-test-pass');
  assert.equal(seedPassword({ AI_MODE: 'gpu', SEED_PASSWORD: 'S3cret-pass' }), 'S3cret-pass');
  assert.equal(seedPassword({ AI_MODE: 'gpu' }), null);
  assert.ok(verifyPassword('Hw-test-pass', hashPassword('Hw-test-pass')));
});

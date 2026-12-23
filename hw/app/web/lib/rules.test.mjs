// node --test web/lib/rules.test.mjs · ค่าขอบตาม docs/TEST-DATA.md ทั้ง bug=false และ bug=true
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStatus, validateBatch, retryAfter, okRate, isRed, validReason } from './rules.mjs';

// รูปแบบชื่อไฟล์ของ mock: a<cola>_f<fanta>_s<sprite> · แบบอื่น = a8_f8_s8
function answerOf(name) {
  const m = /^a(\d+)_f(\d+)_s(\d+)/.exec(name);
  return m ? { cola: +m[1], fanta: +m[2], sprite: +m[3] } : { cola: 8, fanta: 8, sprite: 8 };
}

// [ไฟล์, ผล bug=false, ผล bug=true]
const STATUS_CASES = [
  ['a7_f6_s6.jpg', 'WARN', 'WARN'],      // R1 T 19
  ['a8_f6_s6.jpg', 'OK', 'WARN'],        // R1 T 20 · บั๊ก 1
  ['a9_f6_s6.jpg', 'OK', 'OK'],          // R1 T 21
  ['a3_f3_s3.jpg', 'ALERT', 'ALERT'],    // R1 T 9 (N 3)
  ['a4_f3_s3.jpg', 'WARN', 'WARN'],      // R1 T 10
  ['a5_f3_s3.jpg', 'WARN', 'WARN'],      // R1 T 11
  ['a12_f12_s0.jpg', 'ALERT', 'ALERT'],  // R2 N 0
  ['a12_f12_s1.jpg', 'WARN', 'WARN'],    // R2/R3 N 1
  ['a12_f12_s2.jpg', 'WARN', 'WARN'],    // R3 N 2
  ['a12_f12_s3.jpg', 'OK', 'OK'],        // R3 N 3
  ['a12_f12_s4.jpg', 'OK', 'OK'],        // R3 N 4
  ['a20_f18_s6.jpg', 'OK', 'OK'],        // R4 T 44
  ['a20_f19_s6.jpg', 'OK', 'INVALID'],   // R4 T 45 · บั๊ก 2
  ['a20_f20_s6.jpg', 'INVALID', 'INVALID'], // R4 T 46
  ['a0_f0_s0.jpg', 'INVALID', 'INVALID'],   // R4 T 0 · G7 (R2+R4)
  ['a1_f0_s0.jpg', 'ALERT', 'ALERT'],    // R4 T 1 (R1·R2)
  ['a1_f1_s0.jpg', 'ALERT', 'ALERT'],    // R4 T 2 (R1·R2)
  ['a30_f15_s1.jpg', 'INVALID', 'INVALID'], // G7 T 46 · N 1
  ['a9_f7_s5.jpg', 'OK', 'OK'],
  ['cooler.jpg', 'OK', 'OK'],            // ค่าตั้งต้น a8_f8_s8
];

for (const [name, good, bad] of STATUS_CASES) {
  test(`R1–R4/G7 ${name} → ${good} (bug: ${bad})`, () => {
    assert.equal(computeStatus(answerOf(name)).status, good);
    assert.equal(computeStatus(answerOf(name), { bug: false }).status, good);
    assert.equal(computeStatus(answerOf(name), { bug: true }).status, bad);
  });
}

test('reasons ระบุกติกาที่ทำให้ได้สถานะ', () => {
  assert.deepEqual(computeStatus(answerOf('a0_f0_s0')).reasons, ['R4 T=0']);
  assert.deepEqual(computeStatus(answerOf('a1_f0_s0')).reasons, ['R1 T=1 < 10', 'R2 N=0']);
  assert.deepEqual(computeStatus(answerOf('a12_f12_s1')).reasons, ['R3 N=1']);
  assert.ok(computeStatus(answerOf('a30_f15_s1')).reasons[0].startsWith('R4'));
});

test('reasons ตรงกับเส้นที่ใช้จริงทั้ง bug=false และ bug=true', () => {
  const r = (n, bug) => computeStatus(answerOf(n), { bug }).reasons;
  assert.deepEqual(r('a8_f6_s6', false), ['R1 T=20 ≥ 20']);
  assert.deepEqual(r('a8_f6_s6', true), ['R1 10 ≤ T=20 ≤ 20']);   // บั๊ก 1
  assert.deepEqual(r('a7_f6_s6', false), ['R1 10 ≤ T=19 ≤ 19']);
  assert.deepEqual(r('a7_f6_s6', true), ['R1 10 ≤ T=19 ≤ 20']);
  assert.deepEqual(r('a9_f6_s6', true), ['R1 T=21 ≥ 21']);
  assert.deepEqual(r('a20_f19_s6', false), ['R1 T=45 ≥ 20']);
  assert.deepEqual(r('a20_f19_s6', true), ['R4 T=45 > 44']);      // บั๊ก 2
  assert.deepEqual(r('a20_f20_s6', false), ['R4 T=46 > 45']);
  assert.match(validateBatch(files(7), true, { bug: true }), /ไม่เกิน 6/); // บั๊ก 3
  assert.match(validateBatch(files(6), true), /ไม่เกิน 5/);
});

test('answer ผิดรูป → INVALID', () => {
  for (const a of [null, {}, { cola: 1, fanta: 2 }, { cola: 1.5, fanta: 2, sprite: 3 },
    { cola: -1, fanta: 2, sprite: 3 }, { cola: 1000, fanta: 0, sprite: 0 }, { cola: '9', fanta: 7, sprite: 5 }]) {
    assert.equal(computeStatus(a).status, 'INVALID');
  }
});

const files = (n, size = 1000, ext = 'jpg') =>
  Array.from({ length: n }, (_, i) => ({ name: `a9_f7_s5_${i}.${ext}`, size }));

for (const bug of [false, true]) {
  test(`G1 ขนาดชุด 0·1·29·30·31 (bug=${bug})`, () => {
    assert.match(validateBatch([], false, { bug }), /^G1/);
    assert.equal(validateBatch(files(1), false, { bug }), null);
    assert.equal(validateBatch(files(29), false, { bug }), null);
    assert.equal(validateBatch(files(30), false, { bug }), null);
    assert.match(validateBatch(files(31), false, { bug }), /^G1/);
    assert.match(validateBatch(undefined, false, { bug }), /^G1/);
  });

  test(`G2 ขนาดไฟล์และชนิด (bug=${bug})`, () => {
    assert.equal(validateBatch(files(1, 5_242_879), false, { bug }), null);
    assert.equal(validateBatch(files(1, 5_242_880), false, { bug }), null);
    assert.match(validateBatch(files(1, 5_242_881), false, { bug }), /^G2/);
    assert.equal(validateBatch([...files(2, 10, 'png'), ...files(1, 10, 'JPEG')], false, { bug }), null);
    assert.match(validateBatch([...files(3), { name: 'x.gif', size: 10 }], false, { bug }), /^G2/);
    assert.match(validateBatch([...files(3), { name: 'big.jpg', size: 5_242_881 }], false, { bug }), /^G2/);
  });
}

test('G3 ชุดด่วน 4·5·6 · บั๊ก 3 รับ 6', () => {
  assert.equal(validateBatch(files(4), true), null);
  assert.equal(validateBatch(files(5), true), null);
  assert.match(validateBatch(files(6), true), /^G3/);
  assert.equal(validateBatch(files(6), false), null); // ชุดปกติไม่ติด G3
  assert.equal(validateBatch(files(5), true, { bug: true }), null);
  assert.equal(validateBatch(files(6), true, { bug: true }), null); // บั๊ก 3
  assert.match(validateBatch(files(7), true, { bug: true }), /^G3/);
});

test('G6 เพดาน 429 และ Retry-After', () => {
  assert.equal(retryAfter(199, 0), null);
  assert.equal(retryAfter(190, 9), null);   // 199
  assert.equal(retryAfter(190, 10), null);  // 200
  assert.equal(retryAfter(200, 1), 60);     // 201
  assert.equal(retryAfter(200, 8), 60);     // ⌈8/8⌉×60
  assert.equal(retryAfter(200, 9), 120);    // ⌈9/8⌉×60
  assert.equal(retryAfter(200, 30), 240);   // ⌈30/8⌉×60
});

test('G8 เหตุผล 9·10·11 code point รวมไทยที่มีสระ/วรรณยุกต์', () => {
  assert.equal(validReason('123456789'), false);
  assert.equal(validReason('1234567890'), true);
  assert.equal(validReason('12345678901'), true);
  assert.equal(validReason('แก้ไขผลนี'), false);    // 9 code point
  assert.equal(validReason('แก้ไขผลนี้'), true);    // 10
  assert.equal(validReason('แก้ไขผลนี้ค'), true);   // 11
  assert.equal(validReason('   แก้ไขผลนี   '), false); // ตัดช่องว่างหัวท้ายแล้ว 9
  assert.equal(validReason(' 1234 67890 '), true);
  assert.equal(validReason(undefined), false);
});

test('G9 อัตราปกติ ปัดครึ่งขึ้น 1 ตำแหน่ง', () => {
  assert.equal(okRate(1, 2, 0), '33.3');
  assert.equal(okRate(2, 1, 0), '66.7');
  assert.equal(okRate(1, 15, 0), '6.3');    // 6.25
  assert.equal(okRate(0, 0, 0), 'NA');
  assert.equal(okRate(599, 401, 0), '59.9');
  assert.equal(okRate(3, 1, 1), '60.0');
  assert.equal(okRate(601, 0, 399), '60.1');
  assert.equal(okRate(9, 1, 0), '90.0');
  assert.equal(okRate(5, 0, 0), '100.0');
  assert.equal(okRate(0, 3, 4), '0.0');
});

test('G9·G10 ชุด a9_f7_s5 + a3_f3_s3 · เพิ่ม a0_f0_s0 แล้วอัตราไม่เปลี่ยน', () => {
  const count = (names) => {
    const c = { OK: 0, WARN: 0, ALERT: 0, INVALID: 0 };
    for (const n of names) c[computeStatus(answerOf(n)).status]++;
    return okRate(c.OK, c.WARN, c.ALERT);
  };
  const rep = (n, k) => Array(k).fill(n);
  const base = [...rep('a9_f7_s5.jpg', 3), ...rep('a3_f3_s3.jpg', 2)];
  assert.equal(count(base), '60.0');
  assert.equal(count([...base, 'a0_f0_s0.jpg']), '60.0');
  assert.equal(count([...rep('a9_f7_s5.jpg', 599), ...rep('a3_f3_s3.jpg', 401)]), '59.9');
  assert.equal(count([...rep('a9_f7_s5.jpg', 601), ...rep('a3_f3_s3.jpg', 399)]), '60.1');
});

test('G10 สีแดงเมื่อ < 60.0', () => {
  assert.equal(isRed('59.9'), true);
  assert.equal(isRed('60.0'), false);
  assert.equal(isRed('60.1'), false);
  assert.equal(isRed('0.0'), true);
  assert.equal(isRed('100.0'), false);
  assert.equal(isRed('NA'), false);
});

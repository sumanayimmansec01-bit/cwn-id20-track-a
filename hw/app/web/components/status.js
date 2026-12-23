// คำอธิบายสถานะและเหตุผลเป็นภาษาไทย (เหตุผลหลักมาจาก lib/rules.mjs ตัวเดียวกับ server)
import { computeStatus } from '../lib/rules.mjs';
import { pick } from './api';

export const FINAL = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];
export const STATUS_TH = {
  QUEUED: 'รอคิว', PROCESSING: 'กำลังนับ', OK: 'ปกติ', WARN: 'เตือน',
  ALERT: 'ต้องเติมด่วน', INVALID: 'ภาพใช้ไม่ได้', ERROR: 'ผิดพลาด',
};
const RULE_TH = { R1: 'สต็อกรวม', R2: 'ยี่ห้อหมด', R3: 'ยี่ห้อใกล้หมด', R4: 'ภาพใช้ไม่ได้' };

const ruleText = (r) => {
  const code = String(r).slice(0, 2);
  return RULE_TH[code] ? `${code} ${RULE_TH[code]}: ${String(r).slice(3)}` : String(r);
};

// เหตุผลของสถานะที่ระบบคำนวณ (ก่อนผู้ตรวจทานแก้)
export function statusReasons(item) {
  const status = pick(item, 'original_status') || item.status;
  if (status === 'QUEUED') return ['รอ Dispatcher หยิบ'];
  if (status === 'PROCESSING') return [`กำลังส่งให้โมเดล (ครั้งที่ ${item.attempts || 1} จาก 3)`];
  if (status === 'ERROR') return [`ส่งให้โมเดลไม่สำเร็จครบ ${item.attempts ?? 3} ครั้ง${item.error ? `: ${item.error}` : ''}`];
  const given = item.reasons;
  if (Array.isArray(given) && given.length) return given.map(ruleText);
  if (item.answer) return computeStatus(item.answer).reasons.map(ruleText);
  return [];
}

// ผลของโมเดล: จำนวนขวดแยก 3 ยี่ห้อ + T
export function answerText(answer) {
  if (!answer) return '—';
  const { cola, fanta, sprite } = answer;
  const t = [cola, fanta, sprite].every(Number.isInteger) ? cola + fanta + sprite : '?';
  return `โค้ก ${cola} · แฟนต้า ${fanta} · สไปรท์ ${sprite} (รวม ${t})`;
}

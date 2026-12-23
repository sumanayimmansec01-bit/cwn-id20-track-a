// ตัวเรียก AI (DESIGN §5): POST /v1/predict ผ่าน NGINX พร้อม API key · timeout 60 วินาที
// ส่งไบต์ของภาพต้นฉบับตามที่ได้รับ (ไม่ย่อ ไม่ถอดรหัสภาพ) ฝั่ง AI ย่อเป็น imgsz เอง
export const TIMEOUT_MS = 60_000;
const CLASSES = { 'coca-cola': 'cola', fanta: 'fanta', sprite: 'sprite' };

const baseUrl = () => (process.env.AI_BASE_URL || 'http://nginx:8080').replace(/\/+$/, '');

// นับกรอบที่ conf ≥ conf_threshold ต่อคลาส (เทียบเป็นจำนวนเต็มหน่วย 1e-4 เหมือนสคริปต์วัดผล)
export function toAnswer(raw) {
  if (!raw || !Array.isArray(raw.boxes)) throw new Error('คำตอบของ AI ไม่มี boxes');
  const thr = Math.round(Number(raw.conf_threshold) * 10000);
  if (!Number.isFinite(thr)) throw new Error('คำตอบของ AI ไม่มี conf_threshold');
  const answer = { cola: 0, fanta: 0, sprite: 0 };
  for (const b of raw.boxes) {
    const key = CLASSES[b?.cls];
    if (key && Math.round(Number(b.conf) * 10000) >= thr) answer[key] += 1;
  }
  return answer;
}

function fail(message, requestId = null, upstream = null) {
  return Object.assign(new Error(message), { requestId, upstream });
}

// {name, mime, data, attempt} -> {raw, answer, requestId, upstream} · ล้มเหลว throw Error ที่มี requestId/upstream
export async function callAI({ name, mime, data, attempt = 1 }) {
  let res;
  try {
    res = await fetch(`${baseUrl()}/v1/predict`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.AI_API_KEY || ''}`,
        'Content-Type': mime || 'image/jpeg',
        'X-Item-Name': encodeURIComponent(name || ''),
        'X-Attempt': String(attempt),
      },
      body: data,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw fail(`เรียก AI ไม่สำเร็จ: ${e.name === 'TimeoutError' ? 'timeout 60 วินาที' : e.cause?.code || e.message}`);
  }
  const requestId = res.headers.get('x-request-id') || null;
  const upstream = res.headers.get('x-upstream') || null;
  let text;
  try { text = await res.text(); } catch (e) { throw fail(`อ่านคำตอบของ AI ไม่สำเร็จ: ${e.message}`, requestId, upstream); }
  if (!res.ok) throw fail(`AI ตอบ HTTP ${res.status}: ${text.slice(0, 200)}`, requestId, upstream);
  let raw;
  try { raw = JSON.parse(text); } catch { throw fail('คำตอบของ AI ไม่ใช่ JSON', requestId, upstream); }
  try {
    return { raw, answer: toAnswer(raw), requestId, upstream };
  } catch (e) {
    throw fail(e.message, requestId, upstream);
  }
}

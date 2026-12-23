// อ่านข้อความผิดพลาดจากคำตอบของ API ให้ผู้ใช้อ่านได้
export async function errorText(res) {
  let msg = '';
  try {
    const text = await res.text();
    try { const j = JSON.parse(text); msg = j.error || j.message || text; } catch { msg = text; }
  } catch {}
  const wait = res.headers.get('Retry-After');
  if (res.status === 429) msg = `${msg || 'คิวเต็ม'} · ลองใหม่ในอีก ${wait || '?'} วินาที`;
  return msg || `HTTP ${res.status}`;
}

// ดึงค่าจาก snake_case หรือ camelCase
export function pick(o, snake) {
  if (!o) return undefined;
  if (o[snake] !== undefined) return o[snake];
  return o[snake.replace(/_(\w)/g, (_, c) => c.toUpperCase())];
}

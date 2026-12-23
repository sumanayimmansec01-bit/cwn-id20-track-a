'use client';
// ส่งทั้งชุดเป็น multipart: files (หลายไฟล์) + urgent · ให้ API ตัดสิน G1–G3 · G6
import { useState } from 'react';
import Link from 'next/link';
import { errorText } from './api';

export default function SubmitForm() {
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const files = formEl.files.files;
    const body = new FormData();
    for (const f of files) body.append('files', f, f.name);
    body.append('urgent', formEl.urgent.checked ? 'true' : 'false');
    setBusy(true);
    setError('');
    setDone('');
    try {
      const res = await fetch('/api/submit', { method: 'POST', body });
      if (res.status === 401 || res.status === 403) { window.location.href = '/login'; return; }
      if (!res.ok) { setError(`ส่งไม่สำเร็จ ไม่มีรายการใดถูกบันทึก: ${await errorText(res)}`); return; }
      setDone(`ส่งแล้ว ${files.length} รายการ${formEl.urgent.checked ? ' (ด่วน)' : ''}`);
      formEl.reset();
    } catch (err) {
      setError(`เชื่อมต่อไม่ได้: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="stack">
      <label>ภาพ (เลือกได้หลายไฟล์)
        <input name="files" type="file" multiple accept=".jpg,.jpeg,.png,image/jpeg,image/png" data-testid="submit-files" />
      </label>
      <label className="check">
        <input name="urgent" type="checkbox" data-testid="submit-urgent" /> งานด่วน (ทั้งชุด ไม่เกิน 5 ไฟล์)
      </label>
      <button type="submit" className="btn" data-testid="submit-send" disabled={busy}>
        {busy ? 'กำลังส่ง…' : 'ส่งชุดนี้'}
      </button>
      {error && <p className="error" data-testid="submit-error" role="alert">{error}</p>}
      {done && <p className="ok-msg" role="status">{done} · <Link href="/results">ดูผลตรวจ</Link></p>}
    </form>
  );
}

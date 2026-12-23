'use client';
// กล่องแก้ผล (ผู้ตรวจทานเท่านั้น) · server ตรวจเหตุผล ≥ 10 ตัวอักษร (G8) และเก็บสถานะเดิม
import { useState } from 'react';
import { errorText } from './api';
import { STATUS_TH } from './status';

const CHOICES = ['OK', 'WARN', 'ALERT', 'INVALID'];

export default function OverrideDialog({ item, onClose, onSaved }) {
  const [status, setStatus] = useState(CHOICES.includes(item.status) ? item.status : 'OK');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/items/${item.id}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason }),
      });
      if (!res.ok) { setError(`แก้ไม่สำเร็จ: ${await errorText(res)}`); return; }
      onSaved();
    } catch (err) {
      setError(`เชื่อมต่อไม่ได้: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" onClick={onClose}>
      <form className="modal stack" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>แก้ผล: {item.name}</h2>
        <p className="muted small">สถานะตอนนี้ {STATUS_TH[item.status] || item.status} ({item.status}) · ระบบเก็บสถานะเดิมไว้เสมอ</p>
        <label>สถานะใหม่
          <select data-testid="override-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {CHOICES.map((s) => <option key={s} value={s}>{s} · {STATUS_TH[s]}</option>)}
          </select>
        </label>
        <label>เหตุผล (อย่างน้อย 10 ตัวอักษร)
          <textarea data-testid="override-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p className="error" data-testid="override-error" role="alert">{error}</p>}
        <div className="row">
          <button type="submit" className="btn" data-testid="override-submit" disabled={busy}>บันทึก</button>
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
        </div>
      </form>
    </div>
  );
}

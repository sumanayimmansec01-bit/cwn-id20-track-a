'use client';
// ตารางผลทุกรายการ ไม่แบ่งหน้า · โหลดซ้ำทุก 1 วินาที · กล่องแก้ผลแยก state จากตาราง จึงไม่ปิดเมื่อข้อมูลอัปเดต
import { useState } from 'react';
import usePoll from './usePoll';
import OverrideDialog from './OverrideDialog';
import { errorText, pick } from './api';
import { FINAL, STATUS_TH, statusReasons, answerText } from './status';

const bkk = (t) => (t ? new Date(t).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false }) : '');

export default function ResultsTable({ role }) {
  const { data, error, reload } = usePoll('/api/items', 1000);
  const [editing, setEditing] = useState(null); // item ที่เปิดกล่องแก้ผลอยู่
  const [msg, setMsg] = useState('');
  const items = Array.isArray(data) ? data : data?.items || [];

  async function resubmit(item) {
    setMsg('');
    const res = await fetch(`/api/items/${item.id}/resubmit`, { method: 'POST' });
    setMsg(res.ok ? `ส่ง ${item.name} ใหม่แล้ว` : `ส่งใหม่ไม่สำเร็จ: ${await errorText(res)}`);
    reload();
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      {msg && <p className="ok-msg" role="status">{msg}</p>}
      <p className="muted small">{data ? `ทั้งหมด ${items.length} รายการ` : 'กำลังโหลด…'}</p>
      <div className="table-scroll">
        <table className="results">
          <thead>
            <tr>
              <th>#</th><th>ไฟล์</th><th>เขต</th><th>สถานะ</th><th>ผลของโมเดล</th>
              <th>เหตุผล</th><th>ลำดับ/ครั้ง</th><th>upstream · request id</th><th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const original = pick(it, 'original_status') || it.status;
              const overridden = original !== it.status;
              const requestId = pick(it, 'request_id') || '';
              const last = pick(it, 'last_override');
              return (
                <tr
                  key={it.id}
                  data-testid="result-row"
                  data-item={it.name}
                  data-unit={it.unit}
                  data-urgent={String(Boolean(it.urgent))}
                  data-status={it.status}
                  data-original-status={original}
                  data-seq={it.seq ?? ''}
                  data-attempts={it.attempts ?? 0}
                  data-upstream={it.upstream || ''}
                  data-request-id={requestId}
                >
                  <td>{it.id}</td>
                  <td className="name">
                    {it.name}
                    {it.urgent && <span className="tag urgent">ด่วน</span>}
                    <div className="muted small">{bkk(pick(it, 'created_at'))}</div>
                  </td>
                  <td>{it.unit}</td>
                  <td>
                    <span className={`badge s-${it.status}`}>{STATUS_TH[it.status] || it.status}</span>
                    {overridden && (
                      <div className="muted small">เดิม: {STATUS_TH[original] || original} (แก้โดยผู้ตรวจทาน)</div>
                    )}
                  </td>
                  <td>{answerText(it.answer)}</td>
                  <td className="reasons">
                    <ul>{statusReasons(it).map((r) => <li key={r}>{r}</li>)}</ul>
                    {overridden && last && (
                      <div className="small">เหตุผลที่แก้: {last.reason} — {pick(last, 'by_user')} {bkk(last.at)}</div>
                    )}
                  </td>
                  <td className="small">seq {it.seq ?? '-'}<br />ครั้งที่ {it.attempts ?? 0}/3</td>
                  <td className="mono small">{it.upstream || '-'}<br />{requestId || '-'}</td>
                  <td>
                    {role === 'reviewer' && FINAL.includes(it.status) && (
                      <button className="btn small" data-testid="override-open" onClick={() => setEditing(it)}>แก้ผล</button>
                    )}
                    {role === 'staff' && it.status === 'ERROR' && (
                      <button className="btn small" data-testid="resubmit" onClick={() => resubmit(it)}>ส่งใหม่</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing && (
        <OverrideDialog
          key={editing.id}
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      )}
    </>
  );
}

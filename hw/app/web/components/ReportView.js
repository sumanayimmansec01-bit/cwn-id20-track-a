'use client';
// รายงานรายวัน U1 U2 เสมอ · โหลดซ้ำทุก 1 วินาที เพื่อให้เห็นผลของการแก้ผลทันที
import { useState } from 'react';
import usePoll from './usePoll';
import { okRate, isRed } from '../lib/rules.mjs';

const UNITS = [['U1', 'เขตเหนือ'], ['U2', 'เขตใต้']];
const num = (r, ...keys) => Number(keys.map((k) => r?.[k]).find((v) => v !== undefined) ?? 0);

function normalize(unit, r) {
  const n = {
    ok: num(r, 'ok', 'n_ok'), warn: num(r, 'warn', 'n_warn'), alert: num(r, 'alert', 'n_alert'),
    invalid: num(r, 'invalid', 'n_invalid'), error: num(r, 'error', 'n_error'),
  };
  const total = r?.total !== undefined ? Number(r.total) : n.ok + n.warn + n.alert + n.invalid + n.error;
  const rate = r?.ok_rate ?? r?.okRate ?? okRate(n.ok, n.warn, n.alert);
  return { unit, total, ...n, rate: String(rate), red: isRed(rate) };
}

export default function ReportView({ today }) {
  const [date, setDate] = useState(today);
  const { data, error } = usePoll(`/api/report?date=${encodeURIComponent(date)}`, 1000);
  const list = Array.isArray(data) ? data : data?.rows || data?.units || [];
  const rows = UNITS.map(([u, th]) => ({ ...normalize(u, list.find((r) => r.unit === u)), th }));

  return (
    <div className="stack">
      <div className="row">
        <label>วันที่ <input type="date" data-testid="report-date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        <a className="btn" data-testid="report-export-csv" href={`/api/report/csv?date=${encodeURIComponent(date)}`} download>
          ดาวน์โหลด CSV
        </a>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>เขต</th><th>ทั้งหมด</th><th>ปกติ</th><th>เตือน</th><th>ต้องเติมด่วน</th><th>ภาพใช้ไม่ได้</th><th>ผิดพลาด</th><th>อัตราปกติ (%)</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.unit}
                data-testid="report-row"
                data-unit={r.unit}
                data-ok-rate={r.rate}
                data-alert={r.red ? 'red' : 'none'}
                data-total={r.total}
                data-n-ok={r.ok}
                data-n-warn={r.warn}
                data-n-alert={r.alert}
                data-n-invalid={r.invalid}
                data-n-error={r.error}
                className={r.red ? 'red' : ''}
              >
                <td>{r.unit} {r.th}</td><td>{r.total}</td><td>{r.ok}</td><td>{r.warn}</td><td>{r.alert}</td>
                <td>{r.invalid}</td><td>{r.error}</td><td className="rate">{r.rate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

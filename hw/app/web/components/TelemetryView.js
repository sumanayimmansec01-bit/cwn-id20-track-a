'use client';
// คิวที่ค้าง + upstream ทุกตัว · โหลดซ้ำทุก 1 วินาที
import usePoll from './usePoll';
import { pick } from './api';

// ใช้ state จาก API ถ้ามี · ไม่มีจึงคำนวณตาม DESIGN 7.4 จาก last_ok และ last_seen
function stateOf(u, all, now) {
  if (u.state === 'up' || u.state === 'down') return u.state;
  if (pick(u, 'last_ok') === false) return 'down';
  const fresh = (x) => now - new Date(pick(x, 'last_seen') || 0) <= 30000;
  return !fresh(u) && all.some((x) => x !== u && fresh(x)) ? 'down' : 'up';
}

const ago = (t) => (t ? `${Math.max(0, Math.round((Date.now() - new Date(t)) / 1000))} วินาทีก่อน` : '-');

export default function TelemetryView() {
  const { data, error } = usePoll('/api/telemetry', 1000);
  const ups = data?.upstreams || [];
  const pending = data?.pending ?? '…';

  return (
    <div className="stack">
      {error && <p className="error">{error}</p>}
      <div className="tiles">
        <div className="tile">
          <div className="muted small">งานปกติที่รอ (QUEUED + PROCESSING)</div>
          <div className="big" data-testid="telemetry-pending">{pending}</div>
        </div>
        {data?.urgent_pending !== undefined && (
          <div className="tile"><div className="muted small">งานด่วนที่รอ</div><div className="big">{data.urgent_pending}</div></div>
        )}
        {data?.paused !== undefined && (
          <div className="tile"><div className="muted small">Dispatcher</div><div className="big">{data.paused ? 'หยุด' : 'ทำงาน'}</div></div>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead><tr><th>upstream</th><th>สถานะ</th><th>จำนวนคำตอบ</th><th>ตอบล่าสุด</th></tr></thead>
          <tbody>
            {ups.length === 0 && <tr><td colSpan={4} className="muted">ยังไม่มีคำขอไป upstream ตั้งแต่ reset</td></tr>}
            {ups.map((u) => {
              const state = stateOf(u, ups, data?.now ? new Date(data.now).getTime() : Date.now());
              return (
                <tr key={u.upstream} data-testid="upstream-row" data-upstream={u.upstream} data-state={state} data-count={u.count ?? 0}>
                  <td className="mono">{u.upstream}</td>
                  <td><span className={`badge ${state === 'up' ? 's-OK' : 's-ERROR'}`}>{state}</span></td>
                  <td>{u.count ?? 0}</td>
                  <td>{ago(pick(u, 'last_seen'))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

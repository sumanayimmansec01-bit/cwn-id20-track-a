'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = {
  staff: [['/submit', 'ส่งภาพ'], ['/results', 'ผลตรวจ']],
  reviewer: [['/results', 'ผลตรวจ'], ['/report', 'รายงานรายวัน']],
  admin: [['/telemetry', 'สถานะระบบ']],
};
const ROLE_TH = { staff: 'พนักงานขาย', reviewer: 'หัวหน้าเขตขาย', admin: 'ผู้ดูแลระบบ' };

export default function Nav({ user }) {
  const here = usePathname();
  async function logout() {
    await fetch('/api/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/login';
  }
  return (
    <header className="topbar">
      <div className="wrap topbar-in">
        <span className="brand">🧊 CoolerCheck</span>
        {user && (
          <nav>
            {(LINKS[user.role] || []).map(([href, label]) => (
              <Link key={href} href={href} className={here === href ? 'active' : ''}>{label}</Link>
            ))}
          </nav>
        )}
        {user && (
          <span className="who">
            {user.username} · {ROLE_TH[user.role] || user.role}{user.unit ? ` · ${user.unit}` : ''}
            <button className="btn-link" onClick={logout}>ออกจากระบบ</button>
          </span>
        )}
      </div>
    </header>
  );
}

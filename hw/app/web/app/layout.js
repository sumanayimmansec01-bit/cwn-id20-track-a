import './globals.css';
import Nav from '../components/Nav';
import BuildStamp from '../components/BuildStamp';
import { currentUser } from '../components/guard';

export const dynamic = 'force-dynamic'; // อ่าน cookie และเวลาเซิร์ฟเวอร์ทุกคำขอ

export const metadata = {
  title: 'CoolerCheck — นับขวดในตู้แช่',
  description: 'อัปโหลดภาพตู้แช่ให้ระบบนับขวด 3 ยี่ห้อและบอกตู้ที่ต้องเติม',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }) {
  const user = await currentUser();
  return (
    <html lang="th">
      <body>
        <Nav user={user ? { username: user.username, role: user.role, unit: user.unit || null } : null} />
        <main className="wrap">{children}</main>
        <BuildStamp />
      </body>
    </html>
  );
}

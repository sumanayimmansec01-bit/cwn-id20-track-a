import { requirePage } from '../../components/guard';
import TelemetryView from '../../components/TelemetryView';

export default async function TelemetryPage() {
  await requirePage('admin');
  return (
    <section>
      <h1>สถานะระบบ</h1>
      <p className="muted">อัปเดตเองทุก 1 วินาที · upstream เป็น down เมื่อคำขอล่าสุดล้มเหลว หรือไม่ตอบใน 30 วินาทีขณะที่ตัวอื่นตอบ</p>
      <TelemetryView />
    </section>
  );
}

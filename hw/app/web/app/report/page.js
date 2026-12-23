import { requirePage } from '../../components/guard';
import ReportView from '../../components/ReportView';

export default async function ReportPage() {
  await requirePage('reviewer');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }); // YYYY-MM-DD เวลาไทย
  return (
    <section>
      <h1>รายงานรายวันแยกเขต</h1>
      <p className="muted">
        วันตามเวลาไทย · อัตราปกติ = ปกติ ÷ (ปกติ + เตือน + ต้องเติมด่วน) × 100 ใช้สถานะหลังแก้ ไม่นับภาพใช้ไม่ได้และผิดพลาด ·
        ต่ำกว่า 60.0 แสดงสีแดง
      </p>
      <ReportView today={today} />
    </section>
  );
}

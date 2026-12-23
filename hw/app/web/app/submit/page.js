import { requirePage } from '../../components/guard';
import SubmitForm from '../../components/SubmitForm';

export default async function SubmitPage() {
  const user = await requirePage('staff');
  return (
    <section className="card">
      <h1>ส่งภาพตู้แช่</h1>
      <p className="muted">
        หน่วยงาน {user.unit || '-'} · เลือกภาพ JPG หรือ PNG ได้ 1–30 ไฟล์ต่อชุด ไฟล์ละไม่เกิน 5 MB ·
        ชุดด่วน (ร้านแจ้งว่าของหมด) ไม่เกิน 5 ไฟล์ · ถ้ามีไฟล์ผิดเงื่อนไข ระบบปฏิเสธทั้งชุด
      </p>
      <SubmitForm />
    </section>
  );
}

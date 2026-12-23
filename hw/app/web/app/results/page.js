import { requirePage } from '../../components/guard';
import ResultsTable from '../../components/ResultsTable';

export default async function ResultsPage() {
  const user = await requirePage('staff', 'reviewer');
  return (
    <section>
      <h1>ผลตรวจตู้แช่</h1>
      <p className="muted">
        {user.role === 'reviewer' ? 'ทุกเขต' : `เขต ${user.unit || '-'}`} · ใหม่อยู่บน · อัปเดตเองทุก 1 วินาที
      </p>
      <ResultsTable role={user.role} />
    </section>
  );
}

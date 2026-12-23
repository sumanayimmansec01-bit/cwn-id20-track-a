// เรียกครั้งเดียวตอนเปิด server (ก่อนรับคำขอ): สร้างตาราง → บัญชีทดสอบ → Dispatcher
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { migrate, seedUsers } = await import('./lib/db.mjs');
  const { startDispatcher } = await import('./lib/dispatcher.mjs');
  for (let i = 1; ; i++) {
    try { await migrate(); break; } catch (e) {
      if (i >= 30) throw e;
      console.error(`[init] รอฐานข้อมูล (${i}): ${e.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  await seedUsers();
  await startDispatcher();
}

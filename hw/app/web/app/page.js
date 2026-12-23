// หน้าแรก: ส่งไปหน้าหลักของบทบาท หรือ /login
import { redirect } from 'next/navigation';
import { currentUser, HOME } from '../components/guard';

export default async function Home() {
  const user = await currentUser();
  redirect((user && HOME[user.role]) || '/login');
}

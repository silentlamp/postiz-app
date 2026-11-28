import { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'MiraiLabs Studio - Agent',
  description: '',
};

export default async function Page() {
  return redirect('/agents/new');
}

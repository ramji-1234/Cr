import { titleIn } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';
import { hasStarted } from '@/lib/leads';
import Calling from './calling';

export const generateMetadata = titleIn('Call queue');

export default async function Page({ searchParams }) {
  const { view } = await searchParams;
  const user = await currentUser();
  return <Calling view={view === 'due' ? 'due' : 'queue'} begun={!user || await hasStarted(user)} />;
}

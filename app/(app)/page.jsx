import { titleIn } from '@/lib/i18n/server';
import Calling from './calling';

export const generateMetadata = titleIn('Call queue');

export default async function Page({ searchParams }) {
  const { view } = await searchParams;
  return <Calling view={view === 'due' ? 'due' : 'queue'} />;
}

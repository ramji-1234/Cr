import { titleIn } from '@/lib/i18n/server';
import DealPage from './deal-page';

export const generateMetadata = titleIn('Deal');
export default async function Page({ params }) {
  const { id } = await params;
  return <DealPage id={id} />;
}

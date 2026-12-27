import { dictFor, pageLang, titleIn } from '@/lib/i18n/server';
import Verify from './verify';

export const dynamic = 'force-dynamic';
export const generateMetadata = titleIn('Verify email', { robots: { index: false } });

export default async function Page({ searchParams }) {
  const { token } = await searchParams;
  const lang = await pageLang();
  return <Verify token={typeof token === 'string' ? token : ''} dict={dictFor(lang)} />;
}

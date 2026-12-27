import { redirect } from 'next/navigation';
import { signedIn, titleIn } from '@/lib/i18n/server';
import { isAbroad } from '@/lib/countries';
import EmiPage from './emi-page';

export const generateMetadata = titleIn('EMI calculator');
// The calculator is about Indian home loans, so companies elsewhere don't have it.
export default async function Page() {
  if (isAbroad((await signedIn())?.country)) redirect('/');
  return <EmiPage />;
}

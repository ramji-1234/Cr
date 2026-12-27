import { titleIn } from '@/lib/i18n/server';
import EmiPage from './emi-page';

export const generateMetadata = titleIn('EMI calculator');
export default function Page() { return <EmiPage />; }

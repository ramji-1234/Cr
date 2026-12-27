import { titleIn } from '@/lib/i18n/server';
import Reports from './reports-page';

export const generateMetadata = titleIn('Reports');
export default function Page() { return <Reports />; }

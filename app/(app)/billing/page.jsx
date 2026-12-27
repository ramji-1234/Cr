import { titleIn } from '@/lib/i18n/server';
import Billing from './billing';

export const generateMetadata = titleIn('Plan & billing');
export default function Page() { return <Billing />; }

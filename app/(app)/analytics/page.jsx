import { titleIn } from '@/lib/i18n/server';
import Analytics from './analytics';

export const generateMetadata = titleIn('Analytics');

export default function Page() { return <Analytics />; }

import { titleIn } from '@/lib/i18n/server';
import Tasks from './tasks';

export const generateMetadata = titleIn('Tasks');
export default function Page() { return <Tasks />; }

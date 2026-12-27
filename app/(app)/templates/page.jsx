import { titleIn } from '@/lib/i18n/server';
import Templates from './templates';

export const generateMetadata = titleIn('Templates');
export default function Page() { return <Templates />; }

import { titleIn } from '@/lib/i18n/server';
import Settings from './settings';

export const generateMetadata = titleIn('Settings');
export default function Page() { return <Settings />; }

import { titleIn } from '@/lib/i18n/server';
import Deals from './deals';

export const generateMetadata = titleIn('Deals');
export default function Page() { return <Deals />; }

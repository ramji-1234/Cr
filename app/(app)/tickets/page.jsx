import { titleIn } from '@/lib/i18n/server';
import Tickets from './tickets';

export const generateMetadata = titleIn('Support');
export default function Page() { return <Tickets />; }

import { titleIn } from '@/lib/i18n/server';
import Leads from './leads';

export const generateMetadata = titleIn('All leads');
export default function Page() { return <Leads />; }

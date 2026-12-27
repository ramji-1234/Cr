import { titleIn } from '@/lib/i18n/server';
import Importer from './importer';

export const generateMetadata = titleIn('Import leads');
export default function Page() { return <Importer />; }

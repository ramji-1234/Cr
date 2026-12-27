import { titleIn } from '@/lib/i18n/server';
import Brochures from './brochures';

export const generateMetadata = titleIn('Catalog');
export default function Page() { return <Brochures />; }

import { titleIn } from '@/lib/i18n/server';
import Inventory, { RealEstateOnly } from './inventory';

export const generateMetadata = titleIn('Inventory');
export default function Page() { return <RealEstateOnly><Inventory /></RealEstateOnly>; }

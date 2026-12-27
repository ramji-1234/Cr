import { titleIn } from '@/lib/i18n/server';
import Partners from './partners';
import { RealEstateOnly } from '../inventory/inventory';

export const generateMetadata = titleIn('Channel partners');
export default function Page() { return <RealEstateOnly><Partners /></RealEstateOnly>; }

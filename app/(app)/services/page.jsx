import { titleIn } from '@/lib/i18n/server';
import Services from './services';

export const generateMetadata = titleIn('Expert services');
export default function Page() { return <Services />; }

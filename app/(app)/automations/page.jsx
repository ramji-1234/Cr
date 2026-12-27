import { titleIn } from '@/lib/i18n/server';
import Automations from './automations';

export const generateMetadata = titleIn('Automations');
export default function Page() { return <Automations />; }

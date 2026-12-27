import { titleIn } from '@/lib/i18n/server';
import Visits from './visits';

// The meetings calendar: site visits in real estate, appointments for clinics, demos for software…
export const generateMetadata = titleIn('Calendar');
export default function Page() { return <Visits />; }

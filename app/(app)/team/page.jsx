import { titleIn } from '@/lib/i18n/server';
import Team from './team';

export const generateMetadata = titleIn('Team');
export default function Page() { return <Team />; }

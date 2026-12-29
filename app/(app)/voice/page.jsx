import { titleIn } from '@/lib/i18n/server';
import VoicePage from '../voice-notes';

export const generateMetadata = titleIn('Voice notes');

export default function Page() { return <VoicePage />; }

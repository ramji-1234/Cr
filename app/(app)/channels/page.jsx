import { titleIn } from '@/lib/i18n/server';
import ChannelsPage from './channels-page';

export const generateMetadata = titleIn('WhatsApp, email & SMS');
export default function Page() { return <ChannelsPage />; }

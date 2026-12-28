import './globals.css';
import './soft.css';
import { LookKeeper } from './components/look-switch';
import { LOOK_SCRIPT } from '@/lib/look';

export const metadata = {
  title: 'TAG CRM · Calling workspace', description: 'TAG CRM by Taskaura Global: AI calling CRM for sales teams.',
  appleWebApp: { capable: true, title: 'TAG CRM', statusBarStyle: 'default' },
};
export const viewport = { themeColor: '#ffffff' };
export default function Layout({ children }) {
  // suppressHydrationWarning: the script may have added data-look before React arrives
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} /></head>
      <body>{children}<LookKeeper /></body>
    </html>
  );
}

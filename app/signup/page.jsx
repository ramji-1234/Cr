import { titleIn } from '@/lib/i18n/server';
import { authPages } from '../auth-pages';

export const dynamic = 'force-dynamic';
export const viewport = { maximumScale: 1, userScalable: false }; // the screen stays still, like an app (soft.css: touch-action)
export const generateMetadata = titleIn('Create account');

export default async function Signup({ searchParams }) {
  return authPages('signup', await searchParams);
}

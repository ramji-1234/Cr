import { titleIn } from '@/lib/i18n/server';
import { authPages } from '../auth-pages';

export const dynamic = 'force-dynamic';
export const generateMetadata = titleIn('Sign in');

export default async function Login({ searchParams }) {
  return authPages('login', await searchParams);
}

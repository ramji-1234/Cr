import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { noteActive } from '@/lib/activity';
import { currentNotice } from '@/lib/notice';
import Shell from '../components/shell';
import { dictFor, pageLang, signedIn } from '@/lib/i18n/server';

export const dynamic = 'force-dynamic';
export const viewport = { maximumScale: 1, userScalable: false }; // the screen stays still, like an app (soft.css: touch-action)

export default async function AppLayout({ children }) {
  const user = await signedIn();
  if (!user) redirect('/login');
  noteActive(user);
  const [lang, notice] = await Promise.all([pageLang(user), currentNotice()]);
  return <Suspense><Shell user={user} lang={lang} dict={dictFor(lang, user.country)} notice={notice}>{children}</Shell></Suspense>;
}

import { titleIn } from '@/lib/i18n/server';
import { Suspense } from 'react';
import Accounts from './accounts';

export const generateMetadata = titleIn('Accounts');
export default function Page() { return <Suspense><Accounts /></Suspense>; }

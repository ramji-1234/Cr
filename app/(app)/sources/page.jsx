import { titleIn } from '@/lib/i18n/server';
import { Suspense } from 'react';
import Sources from './sources';

export const generateMetadata = titleIn('Lead sources');
export default function Page() { return <Suspense><Sources /></Suspense>; }

import Company from './company';
import { titled } from '../../title';

export const generateMetadata = titled('Company');
export default async function Page({ params, searchParams }) { const { do: start } = await searchParams; return <Company id={(await params).id} start={['payment', 'edit'].find(x => x === start) ?? null} />; }

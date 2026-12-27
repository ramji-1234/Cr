import { titleIn } from '@/lib/i18n/server';
import BookingForm from './booking-form';
import { RealEstateOnly } from '../inventory';

export const generateMetadata = titleIn('Book a unit');
export default function Page() { return <RealEstateOnly><BookingForm /></RealEstateOnly>; }

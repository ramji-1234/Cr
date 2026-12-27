'use client';
import { useT } from '@/app/components/ui';
import GuestLang from './guest-lang';

// The bar above a printable page: back, and print / save as PDF. Hidden when printing.
// other: on a customer's page, the language its small link switches to.
export default function PrintBar({ back, other, children }) {
  const t = useT();
  return (
    <div className="print-bar">
      {back && <a className="btn btn-sm" href={back}>{t('← Back')}</a>}
      <span className="grow">{children}</span>
      <GuestLang to={other} />
      <button className="btn btn-primary btn-sm" onClick={() => window.print()}>{t('Print / Save as PDF')}</button>
    </div>
  );
}

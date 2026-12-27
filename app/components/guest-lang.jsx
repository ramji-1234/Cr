'use client';
import { LANG_COOKIE, langInfo } from '@/lib/i18n/languages';

// The small language link on the pages a customer opens (portal, brochure, form, quotation). to: the language it switches
// to, null when the page is only in English. The choice is remembered in the browser, so their next page is right too.
export default function GuestLang({ to }) {
  if (!to) return null;
  function go() {
    document.cookie = `${LANG_COOKIE}=${to}; path=/; max-age=31536000; samesite=lax`;
    const url = new URL(window.location.href);
    url.searchParams.set('lang', to);
    window.location.replace(url);
  }
  return <button type="button" className="link-btn" lang={to} onClick={go}>{langInfo(to).native}</button>;
}

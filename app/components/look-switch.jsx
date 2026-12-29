'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { DAY_ONLY, LOOK_KEY } from '@/lib/look';

// The white look (silk by day) and the black look (silk by night). White unless the person chose black, or came
// from the marketing website in its black look; the choice is kept on this device. <html data-look="night"> turns every colour in app/soft.css to its night value. The small script in
// app/layout.jsx sets it before the first paint, so a page never opens white and then turns black.
// Pages that customers see stay white (DAY_ONLY).

const CHANGED = 'tag:look';
const isNight = () => document.documentElement.dataset.look === 'night';

function paint(night) {
  if (night) document.documentElement.dataset.look = 'night'; else delete document.documentElement.dataset.look;
  // The bar of the phone or browser around the page
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#0c0a09' : '#ffffff');
  window.dispatchEvent(new Event(CHANGED));
}

function choose(night) {
  try { localStorage.setItem(LOOK_KEY, night ? 'night' : 'day'); } catch { /* private window: lasts until reload */ }
  // One look fades into the other. Older browsers change at once.
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => paint(night)); else paint(night);
}

const subscribe = changed => { window.addEventListener(CHANGED, changed); return () => window.removeEventListener(CHANGED, changed); };

export default function LookSwitch({ label = 'Night look' }) {
  const night = useSyncExternalStore(subscribe, isNight, () => false);
  return (
    <button type="button" className="look-switch" role="switch" aria-checked={night} aria-label={label} title={label} onClick={() => choose(!night)}>
      <svg className="look-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5 7 7M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5" /></svg>
      <svg className="look-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.8 14.4A8.2 8.2 0 0 1 9.6 4.2a8.2 8.2 0 1 0 10.2 10.2Z" /></svg>
    </button>
  );
}

// In the root layout: colours the bar around the page, and follows a change made in another tab.
export function LookKeeper() {
  useEffect(() => {
    paint(isNight());
    const other = e => { if (e.key === LOOK_KEY && !DAY_ONLY.test(window.location.pathname)) paint(e.newValue === 'night'); };
    window.addEventListener('storage', other);
    // iPhone browsers that zoom with two fingers in spite of the page's settings: the CRM's own screens stay still.
    const still = e => { if (document.querySelector('.shell, .auth-page')) e.preventDefault(); };
    document.addEventListener('gesturestart', still, { passive: false });
    return () => { window.removeEventListener('storage', other); document.removeEventListener('gesturestart', still); };
  }, []);
  return null;
}

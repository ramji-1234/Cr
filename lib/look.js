// The white and the black look (app/components/look-switch.jsx, app/soft.css).
export const LOOK_KEY = 'tag.look';
// Pages made for customers, and printing: always white, also when the person who made them prefers black.
export const DAY_ONLY = /^\/(p|picks|portal|f|d|verify|print)(\/|$)/;
// The look a link asks for: the marketing website adds ?look=night or ?look=day to its links to /login and /signup.
export const lookAsked = v => (v === 'night' || v === 'day' ? v : null);
// Runs in <head>, before anything is drawn. A look in the address is kept from then on, so the CRM goes on in the look of
// the website. Only when the link was just opened: after a reload, a change made with the switch stays.
export const LOOK_SCRIPT = `(function(){var v=null;if(${DAY_ONLY}.test(location.pathname))return;try{v=localStorage.getItem('${LOOK_KEY}')}catch(e){}try{var q=new URLSearchParams(location.search).get('look'),n=performance.getEntriesByType('navigation')[0];if((q==='night'||q==='day')&&(!n||n.type==='navigate')){v=q;localStorage.setItem('${LOOK_KEY}',q)}}catch(e){}if(v==='night')document.documentElement.setAttribute('data-look','night')})()`;

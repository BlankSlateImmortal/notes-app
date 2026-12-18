// myWings → My Bill: copies of UNF's billing site (its own look, no myWings side menu), at 1920 px wide, fit to the window's width.
//   #/v/mywings/bill          Overview (where the My Bill tile lands)
//   #/v/mywings/bill/account  My Account (My Account in the side menu)
// Made from the user's screenshots (mockup: ~/grades/mywings-mockup/bill-*.html). Display only: nothing here takes or keeps
// payment or bank details. The name, balance and UNF logo come from the private file (js/mywings.js: account, bill.total, img.unf_logo).
import { esc } from '../ui.js';

const I = {
  account: '<svg viewBox="0 0 34 34"><circle cx="17" cy="17" r="15.5"/><circle cx="17" cy="13" r="5.5"/><path d="M7 27.5c2-5 6-7.5 10-7.5s8 2.5 10 7.5"/></svg>',
  overview: '<svg viewBox="0 0 34 34"><path d="M3 17L17 4l14 13"/><path d="M7 13.5V31h20V13.5"/><path d="M13.5 31v-9h7v9"/><path d="M24 7.5V4h3v6.5"/></svg>',
  pay: '<svg viewBox="0 0 34 34"><rect x="11" y="3" width="12" height="8" rx="1"/><path d="M14 6h6"/><path d="M5 13h24l2 8H3z"/><rect x="3" y="21" width="28" height="8" rx="1"/><path d="M8 16h3M14 16h3M20 16h3M7 25h20"/><path d="M3 31h28"/></svg>',
  trans: '<svg viewBox="0 0 34 34"><path d="M6 3h22v27l-3.6-2.4L20.7 30 17 27.6 13.3 30l-3.7-2.4L6 30z"/><path d="M13 9.5c-.7-1-1.8-1.4-3-1.2-1.6.3-2 2.1-.6 2.8l2.4 1c1.5.7 1.1 2.6-.6 2.8-1.3.2-2.4-.3-3-1.2M10.6 7v1.3M10.6 15.4v1.3"/><path d="M17 10h7M17 14h7M10 20h14M10 24h14"/></svg>',
  help: '<svg viewBox="0 0 34 34"><path d="M17 31.5c8 0 14.5-6.5 14.5-14.5S25 2.5 17 2.5 2.5 9 2.5 17c0 2.8.8 5.4 2.2 7.6L3 31l6.6-1.5c2.2 1.3 4.7 2 7.4 2z"/><path d="M13 13c0-2.4 1.8-4 4-4s4 1.5 4 3.6c0 3-4 3.2-4 6.4"/><circle cx="17" cy="23.5" r=".6" fill="currentColor"/></svg>',
  out: '<svg viewBox="0 0 34 34"><path d="M24.5 9.5A13 13 0 1 0 24.5 24.5"/><path d="M13 17h19M27 12l5 5-5 5"/></svg>',
  bell: '<svg viewBox="0 0 30 34"><path d="M15 4c-5 0-8.5 3.8-8.5 8.8v7L3 25.5h24l-3.5-5.7v-7C23.5 7.8 20 4 15 4z"/><path d="M15 1.5V4M11.5 28.5a3.5 3.5 0 0 0 7 0"/></svg>',
  bang: '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="10"/><path d="M11 5.5v7.5"/><circle cx="11" cy="16.2" r=".7" fill="#333"/></svg>',
  x: '<button type="button" class="mb-x" id="mb-x" aria-label="Close notifications"><svg viewBox="0 0 26 26"><path d="M2 2l22 22M24 2L2 24"/></svg></button>',
  // default profile picture: plain head + shoulders, no face
  person: '<svg viewBox="0 0 128 128" aria-hidden="true"><rect width="128" height="128" fill="#c7ccd1"/><circle cx="64" cy="50" r="24" fill="#f4f5f6"/><ellipse cx="64" cy="122" rx="44" ry="40" fill="#f4f5f6"/></svg>',
  pen: '<svg class="mb-pen" viewBox="0 0 26 26"><path d="M4 18L17.5 4.5a2.5 2.5 0 0 1 3.5 0l.5.5a2.5 2.5 0 0 1 0 3.5L8 22l-5.5 1.5z"/><path d="M15.5 6.5l4 4M4 18l4 4"/></svg>',
  plus: '<svg viewBox="0 0 22 22"><circle cx="11" cy="11" r="10"/><path d="M11 6v10M6 11h10"/></svg>',
  bags: '<img class="mb-bags" src="./assets/moneybags.webp" alt="" width="110" height="110">',
};

// UNF's own notice text, as in the reference; the private file can replace it (account.notice)
const NOTICE = 'The payment deadline for Spring 2027 is 5 pm on January 13, 2027 if the balance amount is positive.';
const END = 60; // room under the content for the app's bottom bar

// first letter of the first and last names: "Ozzie Osprey" → "OO"
const initials = (name) => {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '').slice(0, 1)).toUpperCase();
};

/** Draw the page into root. Returns fit(), to call on resize. */
export function renderBill(root, { d, page }) {
  const acct = page === 'account';
  const name = d?.account?.name || '';
  const notice = d?.account?.notice || NOTICE;
  const total = d?.bill?.total || '';
  const logo = d?.img?.unf_logo ? `<img src="${d.img.unf_logo}" alt="University of North Florida">` : '<span class="mb-logotx">University of North Florida</span>';
  const nav = [['account', 'My Account', '#/v/mywings/bill/account', acct], ['overview', 'Overview', '#/v/mywings/bill', !acct],
    ['pay', 'Make a Payment'], ['trans', 'Transactions'], ['help', 'Help'], ['out', 'Sign Out', '#/v/mywings']];
  const row = (inner, cls = '') => `<div class="mb-row${cls}">${inner}</div>`;
  const add = (label) => `<span class="mb-add">${I.plus}<span class="mb-link">${label}</span></span>`;

  const overview = `<div class="mb-ov">
    <div class="mb-top">Overview</div>
    <div class="mb-band"><div class="mb-opic">${I.person}</div><span class="mb-bell" aria-label="Notifications">${I.bell}</span><div class="mb-org">University of North Florida</div></div>
    <section class="mb-sum"><h2>Summary</h2>
      <div class="mb-sumrow">${total ? `Current account balance: <b>${esc(total)}</b>` : 'Your account does not currently have any outstanding charges.'}</div></section>
    <section class="mb-low"><hr><div class="mb-panel"><div class="mb-card">${I.bags}
      <h3>Do you want<br>help paying?</h3><p>Do you know someone that would like to help you pay? Invite them to have access to your account!</p>
      <button type="button" disabled>Send a payer invitation</button></div></div></section>
    <aside class="mb-note" aria-label="Notifications"><div class="mb-nh">${I.bell}Notifications</div>${I.x}
      <div class="mb-nb">${I.bang}<div><span class="mb-link">View Bill by Term <span class="nw">(For Students Only)</span></span><span class="mb-link">View Account by Term <span class="nw">(For Students Only)</span></span>
      <p class="mb-ntext">${esc(notice)}</p></div></div></aside>
  </div>`;

  const account = `<div class="mb-ac"><div class="mb-band2"></div><div class="mb-col" id="mb-col">
    <div class="mb-apic">${esc(initials(name))}</div><div class="mb-name">${esc(name)}</div><div class="mb-aorg">University of North Florida</div>
    <h2 class="first">Basic information</h2><div class="mb-box">${row(`<span class="k">Name</span><span class="v">${esc(name)}</span>`)}</div>
    <h2>Payment methods</h2><div class="mb-box">${row(`<span class="grow v">Not set</span>${I.pen}`)}${row(add('Add payment method'))}</div>
    <h2>Payers</h2><p>Do you know someone that would like to help you pay? Invite them to have access to your account!</p>
    <div class="mb-box">${row(add('Send a payer invitation'))}</div>
    <h2>Direct deposit refunds</h2><p>Receive refunds and disbursements faster with direct deposit.</p>
    <div class="mb-box">${row(`<b>eRefund</b><span class="v">Not set</span>${I.pen}`, ' tall')}</div>
    <h2>SMS notifications</h2><div class="mb-box">${row('<span class="mb-link">Sign up</span>')}</div>
    <h2>Privacy &amp; terms</h2><div class="mb-box">${row('<span class="grow">Use of personal information</span><span class="mb-link">View</span>')}</div>
  </div></div>`;

  root.innerHTML = `<div class="mw mb is-scroll" id="mw">
    <div class="mb-stage" id="mb-stage">${acct ? account : overview}</div>
    <div class="mw-sizer" id="mw-sizer"></div>
    <nav class="mb-side" id="mb-side" aria-label="Billing menu"><a class="mb-logo" href="#/v/mywings">${logo}</a>
      <div class="mb-nav">${nav.map(([k, l, href, on]) => (href ? `<a href="${href}"${on ? ' class="on" aria-current="page"' : ''}>${I[k]}${l}</a>` : `<span>${I[k]}${l}</span>`)).join('')}</div></nav>
    ${acct ? `<span class="mb-ask" id="mb-ask">${I.help}</span>` : ''}
  </div>`;

  const stage = root.querySelector('#mb-stage');
  const sizer = root.querySelector('#mw-sizer');
  const side = root.querySelector('#mb-side');
  const ask = root.querySelector('#mb-ask');
  const fit = () => {
    const s = (root.querySelector('#mw')?.clientWidth || window.innerWidth || 1920) / 1920;
    stage.style.transform = `scale(${s})`;
    const h = Math.max(1038, stage.firstElementChild.offsetHeight + END);
    stage.style.height = `${h}px`;
    sizer.style.height = `${Math.ceil(h * s)}px`;
    // the side menu stays put while the page scrolls, like the real site
    side.style.transform = `scale(${s})`;
    side.style.height = `${Math.ceil((window.innerHeight || 1038) / s)}px`;
    if (ask) { ask.style.transform = `scale(${s})`; ask.style.bottom = `${END + 56}px`; } // above the app's stopwatch button
  };
  // X closes the notifications panel (until the page is opened again); the bell on the black bar stays
  root.querySelector('#mb-x')?.addEventListener('click', () => { root.querySelector('.mb-note')?.remove(); fit(); });
  fit();
  return fit;
}
